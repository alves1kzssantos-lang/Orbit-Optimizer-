package com.orbit.optimizer

import android.app.Notification
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.drawable.Icon
import android.net.TrafficStats
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import org.json.JSONObject
import java.util.Calendar

/**
 * Monitor fora do app: serviço em primeiro plano que lê o aparelho a cada
 * segundo, desenha o painel flutuante (MonitorOverlay), mede FPS quando o
 * usuário libera a captura de tela (FpsMeter), registra sessões de jogo,
 * calor por app, histórico e dispara os alertas ligados.
 */
class MonitorService : Service(), MonitorOverlay.Listener {

    companion object {
        const val ACT_START = "com.orbit.optimizer.mon.START"
        const val ACT_RELOAD = "com.orbit.optimizer.mon.RELOAD"
        const val ACT_FPS = "com.orbit.optimizer.mon.FPS"
        const val ACT_FPS_OFF = "com.orbit.optimizer.mon.FPS_OFF"

        @Volatile var running = false
            private set
        @Volatile var fpsOn = false
            private set
        @Volatile var snapshot: String = "{}"
            private set
        @Volatile var lastError: String? = null

        fun start(ctx: Context, action: String = ACT_START, extra: ((Intent) -> Unit)? = null): Boolean {
            val i = Intent(ctx, MonitorService::class.java).setAction(action)
            extra?.invoke(i)
            return try {
                if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i) else ctx.startService(i)
                true
            } catch (e: Exception) {
                lastError = e.javaClass.simpleName + (e.message?.let { ": $it" } ?: "")
                false
            }
        }

        fun stop(ctx: Context) {
            try { ctx.stopService(Intent(ctx, MonitorService::class.java)) } catch (_: Exception) {}
        }

        fun reload(ctx: Context) { if (running) start(ctx, ACT_RELOAD) }

        /** Resultado do pedido de captura de tela (vem da ProjectionActivity). */
        fun startFps(ctx: Context, code: Int, data: Intent) =
            start(ctx, ACT_FPS) { it.putExtra("code", code).putExtra("data", data) }

        fun stopFps(ctx: Context) { if (running) start(ctx, ACT_FPS_OFF) }

        /** Configuração com os valores padrão preenchidos. */
        fun config(ctx: Context): JSONObject {
            val c = OrbitPrefs.obj(ctx, "mon.cfg")
            for (k in MonitorOverlay.KEYS) if (!c.has(k)) c.put(k, MonitorOverlay.defaultOn(k))
            val defs = mapOf<String, Any>(
                "overlay" to true, "size" to 1, "alpha" to 0.95, "onlyGames" to false, "lock" to false,
                "cross" to false, "crossStyle" to 0, "crossColor" to "#39e46b", "crossSize" to 28,
                "crossX" to 0, "crossY" to 0, "keepOn" to false, "autoBoost" to false, "expanded" to false
            )
            for ((k, v) in defs) if (!c.has(k)) c.put(k, v)
            return c
        }
    }

    private lateinit var worker: HandlerThread
    private lateinit var h: Handler
    private val main = Handler(Looper.getMainLooper())
    private var overlay: MonitorOverlay? = null
    private var fps: FpsMeter? = null
    @Volatile private var cfg = JSONObject()
    @Volatile private var alive = false
    @Volatile private var ping: Int? = null
    private var pingThread: Thread? = null

    private var tickN = 0L
    private var lastRx = -1L
    private var lastTx = -1L
    private var lastNetT = 0L
    private var down = 0L
    private var up = 0L
    private var cpuT: Float? = null
    private var lastFps: Float? = null

    @Volatile private var fg: String? = null
    private var fgLabel: String? = null
    @Volatile private var fgGame = false
    private var fgQueriedAt = 0L
    private var games: Set<String> = emptySet()
    private var gamesAt = 0L
    private var usageOk = false

    private var ramHigh = 0
    private var heatGameAlerted = false
    private var session: Session? = null
    private val heat = HashMap<String, DoubleArray>() // pacote -> [soma °C, amostras, máx]
    private var lastHistory = 0L
    private var lastHeatSample = 0L
    private var lastHeatFlush = 0L
    private var lastNotif = 0L
    private var lastWidget = 0L

    private class Session(val pkg: String, val label: String, val start: Long, val batStart: Int) {
        val fps = ArrayList<Float>()
        var drops = 0
        var inDrop = false
        var tempMax = 0f
        var ramMax = 0
        var lastSeen = start
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        Notifier.ensure(this)
        goForeground(false)
        running = true
        alive = true
        worker = HandlerThread("orbit-monitor").also { it.start() }
        h = Handler(worker.looper)
        cfg = config(this)
        applyOverlay()
        startPing()
        h.post(tick)
        Notifier.boostCard(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACT_RELOAD -> { cfg = config(this); applyOverlay() }
            ACT_FPS -> {
                val code = intent.getIntExtra("code", 0)
                val data = dataIntent(intent)
                if (data != null) startFpsMeter(code, data)
            }
            ACT_FPS_OFF -> stopFpsMeter()
        }
        return START_STICKY
    }

    @Suppress("DEPRECATION")
    private fun dataIntent(i: Intent): Intent? =
        if (Build.VERSION.SDK_INT >= 33) i.getParcelableExtra("data", Intent::class.java) else i.getParcelableExtra("data")

    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        main.postDelayed({ overlay?.reclamp() }, 300)
    }

    override fun onDestroy() {
        alive = false
        running = false
        fpsOn = false
        h.removeCallbacksAndMessages(null)
        try { fps?.release() } catch (_: Exception) {}
        fps = null
        session?.let { finishSession(it) }
        session = null
        flushHeat()
        overlay?.hide()
        overlay = null
        pingThread?.interrupt()
        worker.quitSafely()
        snapshot = "{}"
        Notifier.boostCard(this)
        super.onDestroy()
    }

    // ---------------- primeiro plano ----------------

    private fun goForeground(projection: Boolean) {
        val n = buildNotification(null)
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                var type = ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                if (projection) type = type or ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
                startForeground(Notifier.ID_MONITOR, n, type)
            } else {
                // Android 7–13: usa os tipos declarados no manifesto
                startForeground(Notifier.ID_MONITOR, n)
            }
        } catch (e: Exception) {
            lastError = "foreground: " + e.javaClass.simpleName + (e.message?.let { ": $it" } ?: "")
        }
    }

    private fun buildNotification(text: String?): Notification {
        val b = Notifier.builder(this, Notifier.CH_MONITOR)
            .setContentTitle("Orbit Monitor ligado")
            .setContentText(text ?: "Painel flutuante com FPS, RAM, CPU e temperatura")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setContentIntent(Notifier.openApp(this, "monitor", 501))
            .addAction(Notification.Action.Builder(Icon.createWithResource(this, R.drawable.ic_tile_boost), "Boost", Notifier.boostIntent(this, 503)).build())
            .addAction(Notification.Action.Builder(Icon.createWithResource(this, R.drawable.ic_stat_orbit), "Desligar", Notifier.action(this, ActionReceiver.MON_STOP, 502)).build())
        if (Build.VERSION.SDK_INT >= 31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE)
        return b.build()
    }

    // ---------------- painel ----------------

    private fun applyOverlay() {
        if (!Sys.hasOverlay(this) || !cfg.optBoolean("overlay", true)) {
            overlay?.hide()
            overlay = null
            return
        }
        val o = overlay ?: MonitorOverlay(this, this).also { overlay = it }
        if (o.expanded != cfg.optBoolean("expanded")) o.setExpanded(cfg.optBoolean("expanded"))
        o.show(cfg)
        o.setFps(fps?.running == true)
        updateVisibility()
    }

    private fun updateVisibility() {
        val o = overlay ?: return
        val want = !cfg.optBoolean("onlyGames") || !usageOk || fgGame
        o.setVisible(want)
    }

    private fun saveCfg() { OrbitPrefs.setObj(this, "mon.cfg", cfg) }

    override fun onBoost() {
        h.post {
            if (Booster.limited) {
                main.post { overlay?.flash("Android 14+: Boost profundo só pelo Assistente (tela Boost)") }
                return@post
            }
            val r = Booster.run(this, except = setOfNotNull(fg), withOwnCache = true)
            main.post { overlay?.flash("+" + Sys.fmt(r.optLong("freed")) + " de RAM livre") }
        }
    }

    override fun onToggleFps() {
        if (fps?.running == true) { stopFpsMeter(); return }
        try {
            startActivity(Intent(this, ProjectionActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: Exception) {
            overlay?.flash("Abra o Orbit para ligar o FPS")
        }
    }

    override fun onToggleCross() {
        cfg.put("cross", !cfg.optBoolean("cross"))
        saveCfg()
        overlay?.setCross(cfg)
    }

    override fun onOpenApp() {
        try {
            startActivity(Intent(this, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                .putExtra("page", "monitor"))
        } catch (_: Exception) {}
    }

    override fun onClose() { stopSelf() }

    override fun onMoved(x: Int, y: Int) { cfg.put("x", x).put("y", y); saveCfg() }

    override fun onExpanded(open: Boolean) { cfg.put("expanded", open); saveCfg() }

    // ---------------- FPS ----------------

    private fun startFpsMeter(code: Int, data: Intent) {
        goForeground(true)
        h.post {
            val meter = fps ?: FpsMeter(this) { main.post { onFpsStopped() } }.also { fps = it }
            val ok = try { meter.start(code, data) } catch (e: Exception) {
                lastError = "fps: " + e.javaClass.simpleName + (e.message?.let { ": $it" } ?: "")
                false
            }
            fpsOn = ok
            main.post {
                if (!ok) goForeground(false)
                overlay?.setFps(ok)
                overlay?.flash(if (ok) "FPS ligado" else "Não foi possível medir o FPS")
            }
        }
    }

    private fun stopFpsMeter() {
        h.post { fps?.stop(false); main.post { onFpsStopped() } }
    }

    private fun onFpsStopped() {
        fpsOn = false
        lastFps = null
        if (alive) goForeground(false)
        overlay?.setFps(false)
    }

    // ---------------- ping ----------------

    private fun startPing() {
        pingThread = Thread({
            while (alive) {
                ping = if (cfg.optBoolean("ping", true) || session != null) Sys.tcpPing() else null
                try { Thread.sleep(3000) } catch (_: InterruptedException) { break }
            }
        }, "orbit-ping").also { it.isDaemon = true; it.start() }
    }

    // ---------------- leitura a cada segundo ----------------

    private val tick = object : Runnable {
        override fun run() {
            if (!alive) return
            try { sample() } catch (e: Exception) { lastError = "tick: " + e.javaClass.simpleName }
            h.postDelayed(this, 1000)
        }
    }

    private fun sample() {
        tickN++
        val now = SystemClock.elapsedRealtime()
        val wall = System.currentTimeMillis()
        val m = Sys.mem(this)
        val b = Sys.bat(this)
        val c = Sys.cpu()
        if (tickN % 3 == 1L) cpuT = Sys.cpuTempC()

        val rx = TrafficStats.getTotalRxBytes()
        val tx = TrafficStats.getTotalTxBytes()
        if (rx >= 0 && tx >= 0) {
            if (lastRx >= 0 && rx >= lastRx && tx >= lastTx && now > lastNetT) {
                down = (rx - lastRx) * 1000 / (now - lastNetT)
                up = (tx - lastTx) * 1000 / (now - lastNetT)
            }
            lastRx = rx; lastTx = tx; lastNetT = now
        }

        val meter = fps
        if (meter != null && meter.running) meter.take()?.let { lastFps = it } else lastFps = null

        if (tickN % 15 == 1L) usageOk = Sys.hasUsage(this)
        if (usageOk && tickN % 2 == 0L) updateForeground(wall)
        val screenOn = Sys.interactive(this)

        val snap = JSONObject()
        snap.put("t", wall)
        lastFps?.let { snap.put("fps", it.toDouble()) }
        Sys.refreshHz(this)?.let { snap.put("hz", it.toDouble()) }
        snap.put("ram", m.usedPct).put("ramUsed", m.used).put("ramTotal", m.total)
        c.topMhz?.let { snap.put("cpuMhz", it) }
        c.loadPct?.let { snap.put("cpuLoad", it) }
        cpuT?.let { snap.put("cpuT", it.toDouble()) }
        b.tempC?.let { snap.put("batT", it.toDouble()) }
        snap.put("bat", b.level).put("charging", b.charging)
        b.powerW?.let { snap.put("powerW", it.toDouble()) }
        ping?.let { snap.put("ping", it) }
        snap.put("down", down).put("up", up)
        Sys.thermalStatus(this)?.let { snap.put("thermal", it) }
        fg?.let { snap.put("fg", it); snap.put("fgLabel", fgLabel ?: it) }
        snap.put("game", fgGame).put("usage", usageOk).put("fpsOn", fpsOn)
        snap.put("overlay", overlay?.shown == true)

        trackSession(wall, m, b, screenOn)
        session?.let { s ->
            val so = JSONObject().put("label", s.label).put("dur", s.lastSeen - s.start).put("drops", s.drops)
            if (s.fps.isNotEmpty()) so.put("fpsAvg", s.fps.average())
            snap.put("session", so)
        }
        snapshot = snap.toString()
        main.post { overlay?.update(snap) }

        alerts(m, b, wall)
        heatByApp(b, wall)

        if (wall - lastHistory > 5 * 60_000L) { lastHistory = wall; History.add(this) }
        if (wall - lastWidget > 60_000L) { lastWidget = wall; RamWidget.updateAll(this) }
        if (wall - lastNotif > 10_000L) {
            lastNotif = wall
            val parts = ArrayList<String>()
            lastFps?.let { parts.add(String.format(java.util.Locale.US, "%.0f FPS", it)) }
            parts.add("RAM ${m.usedPct}%")
            (cpuT ?: b.tempC)?.let { parts.add(Sys.fmtC(it) + " °C") }
            parts.add("Bateria ${b.level}%")
            try {
                (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
                    .notify(Notifier.ID_MONITOR, buildNotification(parts.joinToString(" · ")))
            } catch (_: Exception) {}
        }
    }

    private fun updateForeground(wall: Long) {
        if (wall - gamesAt > 5 * 60_000L || gamesAt == 0L) { games = Sys.gamePackages(this); gamesAt = wall }
        val look = if (fgQueriedAt == 0L) 10 * 60_000L else (wall - fgQueriedAt + 3000L)
        val p = Sys.foreground(this, look)
        fgQueriedAt = wall
        if (p != null && p != fg) {
            val wasGame = fgGame
            fg = p
            fgLabel = Sys.label(this, p)
            fgGame = p in games
            main.post { updateVisibility() }
            if (fgGame && !wasGame && cfg.optBoolean("autoBoost") && !Booster.limited) {
                val game = p
                h.post {
                    val n = Booster.kill(this, false, setOf(game, packageName))
                    main.post { overlay?.flash("Boost automático: $n apps em 2º plano encerrados") }
                }
            }
        }
    }

    // ---------------- sessões de jogo ----------------

    private fun trackSession(wall: Long, m: Sys.Mem, b: Sys.Bat, screenOn: Boolean) {
        val cur = session
        val pkg = fg
        if (fgGame && screenOn && pkg != null) {
            val s = if (cur == null || cur.pkg != pkg) {
                cur?.let { finishSession(it) }
                Session(pkg, fgLabel ?: pkg, wall, b.level).also { session = it }
            } else cur
            s.lastSeen = wall
            lastFps?.let { f ->
                s.fps.add(f)
                if (s.fps.size >= 10) {
                    val recent = s.fps.takeLast(30).sorted()
                    val med = recent[recent.size / 2]
                    if (med >= 20f && f < med * 0.6f) { if (!s.inDrop) { s.drops++; s.inDrop = true } } else s.inDrop = false
                }
            }
            (cpuT ?: b.tempC)?.let { if (it > s.tempMax) s.tempMax = it }
            if (m.usedPct > s.ramMax) s.ramMax = m.usedPct
        } else if (cur != null && wall - cur.lastSeen > 8000L) {
            finishSession(cur)
            session = null
        }
    }

    private fun finishSession(s: Session) {
        val dur = s.lastSeen - s.start
        if (dur < 60_000L) return
        val o = JSONObject()
            .put("pkg", s.pkg).put("label", s.label)
            .put("start", s.start).put("end", s.lastSeen).put("dur", dur)
            .put("drops", s.drops).put("ramMax", s.ramMax)
            .put("batStart", s.batStart).put("batEnd", Sys.bat(this).level)
        if (s.tempMax > 0f) o.put("tempMax", s.tempMax.toDouble())
        if (s.fps.isNotEmpty()) {
            val sorted = s.fps.sorted()
            o.put("fpsAvg", s.fps.average())
            o.put("fpsMax", sorted.last().toDouble())
            o.put("fpsLow", sorted[(sorted.size / 100).coerceAtMost(sorted.size - 1)].toDouble())
            o.put("fpsSamples", sorted.size)
        }
        OrbitPrefs.push(this, "sessions", o, 40)
    }

    // ---------------- calor por app ----------------

    private fun heatByApp(b: Sys.Bat, wall: Long) {
        val pkg = fg ?: return
        val t = b.tempC ?: return
        if (wall - lastHeatSample >= 60_000L) {
            lastHeatSample = wall
            val a = heat.getOrPut(pkg) { DoubleArray(3) }
            a[0] += t; a[1] += 1.0; if (t > a[2]) a[2] = t.toDouble()
        }
        if (wall - lastHeatFlush > 5 * 60_000L) flushHeat()
    }

    private fun flushHeat() {
        lastHeatFlush = System.currentTimeMillis()
        if (heat.isEmpty()) return
        val o = OrbitPrefs.obj(this, "appheat")
        for ((pkg, a) in heat) {
            val e = o.optJSONObject(pkg) ?: JSONObject().put("label", Sys.label(this, pkg)).put("s", 0.0).put("n", 0).put("max", 0.0)
            e.put("s", e.optDouble("s") + a[0])
            e.put("n", e.optInt("n") + a[1].toInt())
            e.put("max", maxOf(e.optDouble("max"), a[2]))
            o.put(pkg, e)
        }
        heat.clear()
        OrbitPrefs.setObj(this, "appheat", o)
    }

    // ---------------- alertas ----------------

    private fun alerts(m: Sys.Mem, b: Sys.Bat, wall: Long) {
        val p = OrbitPrefs.sp(this)
        if (p.getBoolean("alert.ram", false)) {
            if (m.usedPct >= 90) ramHigh++ else ramHigh = 0
            if (ramHigh >= 20 && wall - p.getLong("al.ram", 0) > 10 * 60_000L) {
                p.edit().putLong("al.ram", wall).apply()
                Notifier.post(this, Notifier.ID_ALERT_RAM, Notifier.CH_ALERT, "RAM quase cheia (${m.usedPct}%)",
                    "Há 20 s acima de 90%. Feche o que não está usando ou use o Boost.", "boost")
            }
        }
        val t = b.tempC
        if (t != null) {
            if (p.getBoolean("alert.heat", false) && t >= 42f && wall - p.getLong("al.heat", 0) > 15 * 60_000L) {
                p.edit().putLong("al.heat", wall).apply()
                Notifier.post(this, Notifier.ID_ALERT_HEAT, Notifier.CH_ALERT, "Aparelho quente: ${Sys.fmtC(t)} °C",
                    "Bateria acima de 42 °C. Tire da tomada se estiver carregando, feche jogos pesados e deixe esfriar.", "perf")
            }
            if (p.getBoolean("alert.gameheat", false) && fgGame && t >= 40f && !heatGameAlerted) {
                heatGameAlerted = true
                main.post { overlay?.flash("Calor: ${Sys.fmtC(t)} °C — baixe os gráficos ou pause", 0xFFFF8C8C.toInt()) }
                Notifier.post(this, Notifier.ID_ALERT_GAMEHEAT, Notifier.CH_ALERT, "Jogo esquentando: ${Sys.fmtC(t)} °C",
                    "Bateria passou de 40 °C durante o jogo. Gráficos mais baixos e FPS travado em 60 reduzem o calor.", "monitor")
            }
        }
        if (!fgGame) heatGameAlerted = false
        Automations.batteryAlerts(this, b, wall)
    }
}

/** Hora local (0–23), usada pelo alerta de carga noturna. */
internal fun hourNow(): Int = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
