package com.orbit.optimizer

import android.app.Activity
import android.app.ActivityManager
import android.app.StatusBarManager
import android.app.usage.StorageStatsManager
import android.app.usage.UsageStatsManager
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.Icon
import android.media.AudioManager
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.os.PowerManager
import android.os.Process
import android.os.storage.StorageManager
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.webkit.JavascriptInterface
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.Calendar

/**
 * Ponte da versão 4 (window.OrbitPro): limpeza, monitor flutuante, automações,
 * Assistente, jogos, ferramentas e permissões. Fica separada da OrbitBridge
 * (leituras da versão 3) para cada arquivo cuidar de uma coisa.
 * Todo método devolve JSON/booleano e nunca deixa exceção escapar.
 */
class ProBridge(private val activity: Activity) {

    companion object {
        const val REQ_CLEAR_CACHE = 3101
        const val REQ_CAMERA = 3102
        const val REQ_PERMS = 3103
        private const val DAY = 86_400_000L

        @Volatile var sysCache: JSONObject = JSONObject().put("state", "idle")
        @Volatile var camera: JSONObject = JSONObject().put("state", "idle")
        @Volatile var launchPage: String? = null
        @Volatile var launchRun: String? = null
        @Volatile private var tileAnswer: Int = -1

        /** Resultados de telas do sistema (chamado pela MainActivity). */
        @Suppress("DEPRECATION")
        fun onResult(req: Int, code: Int, data: Intent?): Boolean {
            when (req) {
                REQ_CLEAR_CACHE -> {
                    val before = sysCache.optLong("before")
                    Thread({
                        try { Thread.sleep(1500) } catch (_: InterruptedException) {}
                        val after = Sys.storage()[0]
                        sysCache = JSONObject().put("state", "done").put("accepted", code == Activity.RESULT_OK)
                            .put("before", before).put("after", after).put("measured", maxOf(0L, after - before))
                    }, "orbit-syscache").start()
                    return true
                }
                REQ_CAMERA -> {
                    val bmp = try {
                        if (Build.VERSION.SDK_INT >= 33) data?.extras?.getParcelable("data", Bitmap::class.java)
                        else data?.extras?.get("data") as? Bitmap
                    } catch (_: Exception) { null }
                    camera = if (code == Activity.RESULT_OK && bmp != null) {
                        val out = ByteArrayOutputStream()
                        bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
                        JSONObject().put("state", "done").put("ok", true).put("w", bmp.width).put("h", bmp.height)
                            .put("img", "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP))
                    } else JSONObject().put("state", "done").put("ok", false)
                    return true
                }
            }
            return false
        }
    }

    private val ctx: Context get() = activity.applicationContext
    private val pm: PackageManager get() = ctx.packageManager
    private val icons = HashMap<String, String>()

    private inline fun json(block: JSONObject.() -> Unit): String =
        try { JSONObject().apply(block).toString() }
        catch (e: Exception) { JSONObject().put("error", e.javaClass.simpleName).toString() }

    private inline fun safe(block: () -> Any): String =
        try { block().toString() } catch (e: Exception) { JSONObject().put("error", e.javaClass.simpleName).toString() }

    private fun ui(block: () -> Unit) = activity.runOnUiThread { try { block() } catch (_: Exception) {} }

    private fun launch(i: Intent): Boolean = try { activity.startActivity(i); true } catch (_: Exception) { false }

    // ================= permissões =================

    @JavascriptInterface
    fun perms(): String = json {
        put("api", Build.VERSION.SDK_INT)
        put("overlay", Sys.hasOverlay(ctx))
        put("usage", Sys.hasUsage(ctx))
        put("files", Sys.hasAllFiles(ctx))
        put("notif", Sys.canNotify(ctx))
        put("listener", Sys.listenerOn(ctx))
        put("assist", Sys.assistOn(ctx))
        put("assistConnected", AssistService.connected())
        put("mic", Sys.hasMic(ctx))
        put("write", Settings.System.canWrite(ctx))
        put("battOpt", (ctx.getSystemService(Context.POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(ctx.packageName))
        put("limited", Booster.limited)
    }

    @JavascriptInterface
    fun requestPerm(name: String): Boolean {
        ui {
            val me = Uri.parse("package:" + ctx.packageName)
            when (name) {
                "overlay" -> launch(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, me))
                "usage" -> launch(Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS))
                "files" -> if (Build.VERSION.SDK_INT >= 30) {
                    if (!launch(Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, me)))
                        launch(Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION))
                } else activity.requestPermissions(arrayOf("android.permission.READ_EXTERNAL_STORAGE", "android.permission.WRITE_EXTERNAL_STORAGE"), REQ_PERMS)
                "notif" -> if (Build.VERSION.SDK_INT >= 33 && ctx.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED)
                    activity.requestPermissions(arrayOf("android.permission.POST_NOTIFICATIONS"), REQ_PERMS)
                else launch(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName))
                "listener" -> launch(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
                "assist" -> launch(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
                "mic" -> activity.requestPermissions(arrayOf("android.permission.RECORD_AUDIO"), REQ_PERMS)
                "battOpt" -> if (!launch(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, me)))
                    launch(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
                "appInfo" -> launch(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, me))
                else -> {}
            }
        }
        return true
    }

    // ================= monitor flutuante =================

    @JavascriptInterface
    fun monitorStart(): Boolean = MonitorService.start(ctx)

    @JavascriptInterface
    fun monitorStop() { MonitorService.stop(ctx) }

    @JavascriptInterface
    fun monitorState(): String = json {
        put("running", MonitorService.running)
        put("fpsOn", MonitorService.fpsOn)
        put("snap", try { JSONObject(MonitorService.snapshot) } catch (_: Exception) { JSONObject() })
        MonitorService.lastError?.let { put("error", it) }
    }

    @JavascriptInterface
    fun monitorConfig(): String = safe { MonitorService.config(ctx) }

    @JavascriptInterface
    fun setMonitorConfig(json: String): Boolean = try {
        val c = MonitorService.config(ctx)
        val n = JSONObject(json)
        for (k in n.keys()) c.put(k, n.get(k))
        OrbitPrefs.setObj(ctx, "mon.cfg", c)
        MonitorService.reload(ctx)
        true
    } catch (_: Exception) { false }

    /** Pede a captura de tela (o Android confirma) e liga o contador de FPS. */
    @JavascriptInterface
    fun fpsStart() = ui { launch(Intent(activity, ProjectionActivity::class.java)) }

    @JavascriptInterface
    fun fpsStop() { MonitorService.stopFps(ctx) }

    // ================= limpeza =================

    @JavascriptInterface
    fun cleanScan(): Boolean = StorageCleaner.start(ctx)

    @JavascriptInterface
    fun cleanCancel() { StorageCleaner.cancel() }

    @JavascriptInterface
    fun cleanStatus(): String = safe { StorageCleaner.status() }

    @JavascriptInterface
    fun cleanResults(): String = safe { StorageCleaner.results() }

    @JavascriptInterface
    fun cleanRun(sel: String): Boolean = StorageCleaner.clean(ctx, sel)

    @JavascriptInterface
    fun cleanHistory(): String = safe { StorageCleaner.history(ctx) }

    /** Espaço livre/total, quanto os apps ocupam (com Acesso ao uso) e o que o sistema pode liberar. */
    @JavascriptInterface
    fun storageInfo(): String = json {
        val s = Sys.storage()
        put("free", s[0]); put("total", s[1])
        put("api", Build.VERSION.SDK_INT)
        put("sysCache", Build.VERSION.SDK_INT >= 30)
        if (Build.VERSION.SDK_INT >= 26) {
            if (Sys.hasUsage(ctx)) try {
                val ssm = ctx.getSystemService(StorageStatsManager::class.java)
                val st = ssm.queryStatsForUser(StorageManager.UUID_DEFAULT, Process.myUserHandle())
                put("appBytes", st.appBytes); put("dataBytes", st.dataBytes); put("cacheBytes", st.cacheBytes)
            } catch (_: Exception) {}
            try {
                val sm = ctx.getSystemService(StorageManager::class.java)
                val uuid = sm.getUuidForPath(ctx.filesDir)
                put("reclaimable", maxOf(0L, sm.getAllocatableBytes(uuid) - ctx.filesDir.usableSpace))
            } catch (_: Exception) {}
        }
    }

    /** Android 11+: tela do sistema que limpa o cache externo de todos os apps. */
    @JavascriptInterface
    fun sysCacheClear(): Boolean {
        if (Build.VERSION.SDK_INT < 30 || !Environment.isExternalStorageManager()) return false
        sysCache = JSONObject().put("state", "run").put("before", Sys.storage()[0])
        ui {
            try { activity.startActivityForResult(Intent(StorageManager.ACTION_CLEAR_APP_CACHE), REQ_CLEAR_CACHE) }
            catch (e: Exception) { sysCache = JSONObject().put("state", "error").put("error", e.javaClass.simpleName) }
        }
        return true
    }

    @JavascriptInterface
    fun sysCacheStatus(): String = sysCache.toString()

    @JavascriptInterface
    fun openStorageManager() = ui { if (!launch(Intent(StorageManager.ACTION_MANAGE_STORAGE))) launch(Intent(Settings.ACTION_INTERNAL_STORAGE_SETTINGS)) }

    // ================= automações, atalhos, widget =================

    @JavascriptInterface
    fun autoList(): String = safe { Automations.list(ctx) }

    @JavascriptInterface
    fun autoSet(key: String, on: Boolean): Boolean { Automations.set(ctx, key, on); return true }

    @JavascriptInterface
    fun autoRun(key: String): Boolean = Tasks.start(ctx, "auto", key)

    @JavascriptInterface
    fun addTile(): String = json {
        if (Build.VERSION.SDK_INT >= 33) {
            ui {
                val sbm = ctx.getSystemService(StatusBarManager::class.java)
                sbm.requestAddTileService(
                    ComponentName(ctx, BoostTileService::class.java), "Orbit Boost",
                    Icon.createWithResource(ctx, R.drawable.ic_tile_boost), ctx.mainExecutor
                ) { r -> tileAnswer = r }
            }
            put("asked", true)
        } else put("asked", false)
        put("answer", tileAnswer)
    }

    @JavascriptInterface
    fun pinWidget(): Boolean = try {
        if (Build.VERSION.SDK_INT < 26) false else {
            val mgr = AppWidgetManager.getInstance(ctx)
            mgr.isRequestPinAppWidgetSupported && mgr.requestPinAppWidget(ComponentName(ctx, RamWidget::class.java), null, null)
        }
    } catch (_: Exception) { false }

    @JavascriptInterface
    fun pinShortcut(id: String): Boolean = try {
        if (Build.VERSION.SDK_INT < 26) false else {
            val sm = ctx.getSystemService(ShortcutManager::class.java)
            val def = when (id) {
                "boost" -> arrayOf("Boost", "boost", "boost")
                "clean" -> arrayOf("Limpeza", "clean", "scan")
                "monitor" -> arrayOf("Monitor", "monitor", "")
                else -> arrayOf("Jogos", "game", "")
            }
            val icon = when (id) { "boost" -> R.drawable.ic_sc_boost; "clean" -> R.drawable.ic_sc_clean; "monitor" -> R.drawable.ic_sc_monitor; else -> R.drawable.ic_sc_game }
            val intent = Intent(ctx, MainActivity::class.java).setAction(Intent.ACTION_VIEW).putExtra("page", def[1])
            if (def[2].isNotEmpty()) intent.putExtra("run", def[2])
            val info = ShortcutInfo.Builder(ctx, "pin_$id").setShortLabel(def[0]).setLongLabel("Orbit · " + def[0])
                .setIcon(Icon.createWithResource(ctx, icon)).setIntent(intent).build()
            sm.isRequestPinShortcutSupported && sm.requestPinShortcut(info, null)
        }
    } catch (_: Exception) { false }

    // ================= histórico, sessões, calor =================

    @JavascriptInterface
    fun history(hours: Int): String =
        safe { History.read(ctx, System.currentTimeMillis() - hours.coerceIn(1, 24 * 7) * 3_600_000L) }

    @JavascriptInterface
    fun sessions(): String = safe { OrbitPrefs.arr(ctx, "sessions") }

    @JavascriptInterface
    fun clearSessions() { OrbitPrefs.setStr(ctx, "sessions", null); OrbitPrefs.setStr(ctx, "appheat", null) }

    @JavascriptInterface
    fun appHeat(): String = safe { OrbitPrefs.obj(ctx, "appheat") }

    @JavascriptInterface
    fun benchHistory(kind: String): String = safe { OrbitPrefs.arr(ctx, "bench." + kind.filter { it.isLetter() }) }

    // ================= uso dos apps =================

    @JavascriptInterface
    fun usageToday(): String = json {
        val ok = Sys.hasUsage(ctx)
        put("usage", ok)
        if (!ok) return@json
        val usm = ctx.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        val cal = Calendar.getInstance()
        cal.set(Calendar.HOUR_OF_DAY, 0); cal.set(Calendar.MINUTE, 0); cal.set(Calendar.SECOND, 0); cal.set(Calendar.MILLISECOND, 0)
        val now = System.currentTimeMillis()
        val stats = usm.queryAndAggregateUsageStats(cal.timeInMillis, now)
        val arr = JSONArray()
        stats.values.filter { it.totalTimeInForeground > 60_000L && it.packageName != ctx.packageName }
            .sortedByDescending { it.totalTimeInForeground }.take(30)
            .forEach { arr.put(JSONObject().put("pkg", it.packageName).put("label", Sys.label(ctx, it.packageName)).put("ms", it.totalTimeInForeground).put("last", it.lastTimeUsed)) }
        put("apps", arr)
    }

    @Suppress("DEPRECATION")
    @JavascriptInterface
    fun unusedApps(days: Int): String = json {
        val ok = Sys.hasUsage(ctx)
        put("usage", ok)
        if (!ok) return@json
        val now = System.currentTimeMillis()
        val limit = now - days.coerceIn(7, 365) * DAY
        val usm = ctx.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        val stats = usm.queryAndAggregateUsageStats(now - 365L * DAY, now)
        val arr = JSONArray()
        for (ai in Sys.launchable(ctx)) {
            if (Sys.isSystem(ai)) continue
            val pi = try { pm.getPackageInfo(ai.packageName, 0) } catch (_: Exception) { null } ?: continue
            if (pi.firstInstallTime > limit) continue
            val last = stats[ai.packageName]?.lastTimeUsed ?: 0L
            if (last > limit) continue
            arr.put(JSONObject().put("pkg", ai.packageName).put("label", ai.loadLabel(pm).toString())
                .put("last", last).put("apk", try { File(ai.sourceDir).length() } catch (_: Exception) { 0L }))
        }
        put("apps", arr)
    }

    // ================= jogos =================

    @JavascriptInterface
    fun games(): String = json {
        val extra = OrbitPrefs.set(ctx, "games.extra")
        val hidden = OrbitPrefs.set(ctx, "games.hidden")
        val lastUsed = HashMap<String, Long>()
        if (Sys.hasUsage(ctx)) try {
            val usm = ctx.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
            val now = System.currentTimeMillis()
            for ((p, st) in usm.queryAndAggregateUsageStats(now - 30 * DAY, now)) lastUsed[p] = st.lastTimeUsed
        } catch (_: Exception) {}
        val arr = JSONArray()
        for (ai in Sys.launchable(ctx)) {
            val p = ai.packageName
            val isGame = Sys.isGame(ai)
            arr.put(JSONObject().put("pkg", p).put("label", ai.loadLabel(pm).toString())
                .put("game", isGame).put("list", (isGame || p in extra) && p !in hidden)
                .put("last", lastUsed[p] ?: 0L).put("profile", OrbitPrefs.obj(ctx, "gp.$p")))
        }
        put("apps", arr)
        put("usage", Sys.hasUsage(ctx))
    }

    /** Ícone do app em PNG (data URL) — 96 px. */
    @JavascriptInterface
    fun icon(pkg: String): String {
        icons[pkg]?.let { return it }
        return try {
            val d = pm.getApplicationIcon(pkg)
            val b = Bitmap.createBitmap(96, 96, Bitmap.Config.ARGB_8888)
            val c = Canvas(b)
            d.setBounds(0, 0, 96, 96)
            d.draw(c)
            val out = ByteArrayOutputStream()
            b.compress(Bitmap.CompressFormat.PNG, 100, out)
            val s = "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
            icons[pkg] = s
            s
        } catch (_: Exception) { "" }
    }

    @JavascriptInterface
    fun gameSet(pkg: String, on: Boolean) {
        val extra = OrbitPrefs.set(ctx, "games.extra")
        val hidden = OrbitPrefs.set(ctx, "games.hidden")
        if (on) { hidden.remove(pkg); extra.add(pkg) } else { extra.remove(pkg); hidden.add(pkg) }
        OrbitPrefs.putSet(ctx, "games.extra", extra)
        OrbitPrefs.putSet(ctx, "games.hidden", hidden)
    }

    @JavascriptInterface
    fun setGameProfile(pkg: String, json: String): Boolean = try {
        OrbitPrefs.setObj(ctx, "gp.$pkg", JSONObject(json)); true
    } catch (_: Exception) { false }

    /**
     * Prepara e abre o jogo com o perfil salvo: boost, Não perturbe, brilho,
     * monitor/mira e tela ligada. Cada passo diz se funcionou.
     */
    @JavascriptInterface
    fun launchGame(pkg: String): String = json {
        val prof = OrbitPrefs.obj(ctx, "gp.$pkg")
        val steps = JSONArray()
        fun step(name: String, ok: Boolean, note: String = "") { steps.put(JSONObject().put("name", name).put("ok", ok).put("note", note)) }
        if (prof.optBoolean("boost", true)) {
            if (Booster.limited) step("Boost", false, "Android 14+: use o Boost profundo antes de jogar")
            else step("Boost", true, Booster.kill(ctx, false, setOf(pkg, ctx.packageName)).toString() + " apps em 2º plano encerrados")
        }
        if (prof.optBoolean("dnd", false)) {
            val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as android.app.NotificationManager
            if (nm.isNotificationPolicyAccessGranted) { nm.setInterruptionFilter(android.app.NotificationManager.INTERRUPTION_FILTER_PRIORITY); step("Não perturbe", true) }
            else step("Não perturbe", false, "libere o acesso ao Não perturbe")
        }
        val bright = prof.optInt("bright", -1)
        if (bright >= 0) {
            if (Settings.System.canWrite(ctx)) {
                Settings.System.putInt(ctx.contentResolver, Settings.System.SCREEN_BRIGHTNESS_MODE, Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL)
                Settings.System.putInt(ctx.contentResolver, Settings.System.SCREEN_BRIGHTNESS, bright.coerceIn(10, 255))
                step("Brilho", true, (bright * 100 / 255).toString() + "%")
            } else step("Brilho", false, "libere \"Modificar configurações do sistema\"")
        }
        if (prof.optBoolean("monitor", false) || prof.optBoolean("cross", false) || prof.optBoolean("keepOn", false)) {
            if (Sys.hasOverlay(ctx)) {
                val c = MonitorService.config(ctx)
                if (prof.has("cross")) c.put("cross", prof.optBoolean("cross"))
                if (prof.has("keepOn")) c.put("keepOn", prof.optBoolean("keepOn"))
                OrbitPrefs.setObj(ctx, "mon.cfg", c)
                if (MonitorService.running) MonitorService.reload(ctx) else MonitorService.start(ctx)
                step("Monitor", true)
            } else step("Monitor", false, "libere \"Sobrepor a outros apps\"")
        }
        val li = pm.getLaunchIntentForPackage(pkg)
        if (li == null) { put("launched", false) } else {
            li.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            ui { launch(li) }
            put("launched", true)
        }
        put("steps", steps)
        OrbitPrefs.setLong(ctx, "game.lastLaunch", System.currentTimeMillis())
    }

    // ================= notificações =================

    @JavascriptInterface
    fun notifCounts(): String = safe { NotifCounterService.counts(ctx) }

    @JavascriptInterface
    fun clearNotifs(): Boolean = NotifCounterService.clearAll()

    // ================= ferramentas (tarefas longas) =================

    @JavascriptInterface
    fun taskStart(name: String, arg: String): Boolean = Tasks.start(ctx, name, arg)

    @JavascriptInterface
    fun taskStatus(name: String): String = safe { Tasks.status(name) }

    @JavascriptInterface
    fun taskCancel(name: String) { Tasks.cancel(name) }

    // ================= Assistente (Boost profundo e cache de cada app) =================

    @JavascriptInterface
    fun assistList(mode: String): String = safe { AssistService.candidates(ctx, mode) }

    @JavascriptInterface
    fun assistRun(mode: String, pkgsJson: String): Boolean = try {
        val a = JSONArray(pkgsJson)
        AssistService.start(mode, (0 until a.length()).map { a.optString(it) }.filter { it.isNotEmpty() })
    } catch (_: Exception) { false }

    @JavascriptInterface
    fun assistStatus(): String = safe { AssistService.status() }

    @JavascriptInterface
    fun assistCancel() { AssistService.cancel() }

    // ================= boost =================

    @JavascriptInterface
    fun boostInfo(): String = json {
        put("limited", Booster.limited)
        put("assist", Sys.assistOn(ctx))
        put("connected", AssistService.connected())
        put("last", OrbitPrefs.str(ctx, "boost.last")?.let { try { JSONObject(it) } catch (_: Exception) { null } } ?: JSONObject.NULL)
    }

    /** Hibernar: encerra quem não foi usado há 3+ dias (Android ≤ 13). */
    @JavascriptInterface
    fun hibernate(): String = json {
        put("limited", Booster.limited)
        if (Booster.limited || !Sys.hasUsage(ctx)) { put("apps", 0); put("usage", Sys.hasUsage(ctx)); return@json }
        val usm = ctx.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        val now = System.currentTimeMillis()
        val stats = usm.queryAndAggregateUsageStats(now - 30 * DAY, now)
        val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        var n = 0
        for (ai in Sys.installed(ctx)) {
            val last = stats[ai.packageName]?.lastTimeUsed ?: 0L
            if (last > now - 3 * DAY) continue
            try { am.killBackgroundProcesses(ai.packageName); n++ } catch (_: Exception) {}
        }
        put("apps", n)
        put("usage", true)
    }

    @JavascriptInterface
    fun openUnusedApps() = ui {
        if (Build.VERSION.SDK_INT < 31 || !launch(Intent("android.intent.action.MANAGE_UNUSED_APPS")))
            launch(Intent(Settings.ACTION_MANAGE_APPLICATIONS_SETTINGS))
    }

    // ================= aparelho =================

    @JavascriptInterface
    fun cpuClusters(): String = json {
        val arr = JSONArray()
        for (p in 0 until 16) {
            val base = "/sys/devices/system/cpu/cpufreq/policy$p"
            val cpus = Sys.readSys("$base/related_cpus") ?: continue
            arr.put(JSONObject().put("policy", p).put("cpus", cpus)
                .put("max", Sys.readSys("$base/cpuinfo_max_freq")?.toLongOrNull() ?: JSONObject.NULL)
                .put("min", Sys.readSys("$base/cpuinfo_min_freq")?.toLongOrNull() ?: JSONObject.NULL)
                .put("cur", Sys.readSys("$base/scaling_cur_freq")?.toLongOrNull() ?: JSONObject.NULL)
                .put("gov", Sys.readSys("$base/scaling_governor") ?: JSONObject.NULL))
        }
        if (arr.length() == 0) {
            // sem "policy": agrupa os núcleos pelo clock máximo
            val c = Sys.cpu()
            val groups = LinkedHashMap<Long, MutableList<Int>>()
            for (i in 0 until c.cores) groups.getOrPut(c.maxKhz[i]) { ArrayList() }.add(i)
            for ((max, list) in groups) if (max > 0) arr.put(JSONObject().put("cpus", list.joinToString(" ")).put("max", max))
        }
        put("clusters", arr)
        put("cores", Runtime.getRuntime().availableProcessors())
    }

    @JavascriptInterface
    fun lowMem(): String = json {
        val m = Sys.mem(ctx)
        val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        put("total", m.total); put("avail", m.avail); put("threshold", m.threshold); put("low", m.low)
        put("lowRamDevice", am.isLowRamDevice)
        put("memoryClass", am.memoryClass)
        put("largeMemoryClass", am.largeMemoryClass)
    }

    @Suppress("DEPRECATION")
    @JavascriptInterface
    fun audioDevices(): String = json {
        val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        fun list(flag: Int): JSONArray {
            val a = JSONArray()
            for (d in am.getDevices(flag)) a.put(JSONObject().put("type", d.type).put("name", d.productName?.toString() ?: ""))
            return a
        }
        put("outputs", list(AudioManager.GET_DEVICES_OUTPUTS))
        put("inputs", list(AudioManager.GET_DEVICES_INPUTS))
        put("wired", am.isWiredHeadsetOn)
        put("bluetooth", am.isBluetoothA2dpOn)
        put("volume", am.getStreamVolume(AudioManager.STREAM_MUSIC))
        put("volumeMax", am.getStreamMaxVolume(AudioManager.STREAM_MUSIC))
    }

    @JavascriptInterface
    fun batteryExtra(): String = json {
        val b = Sys.bat(ctx)
        put("level", b.level); put("charging", b.charging); put("voltageMv", b.voltageMv)
        b.tempC?.let { put("tempC", it.toDouble()) }
        b.currentMa?.let { put("currentMa", it) }
        b.powerW?.let { put("powerW", it.toDouble()) }
        b.cycles?.let { put("cycles", it) }
        val bm = ctx.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
        val cc = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER)
        if (cc > 0) put("chargeCounterUah", cc)
        if (Build.VERSION.SDK_INT >= 28) { val t = bm.computeChargeTimeRemaining(); if (t > 0) put("chargeTimeMs", t) }
    }

    /** Teste de câmera: abre o app de câmera e devolve a miniatura (não precisa de permissão de câmera). */
    @JavascriptInterface
    fun cameraCapture(front: Boolean): Boolean {
        camera = JSONObject().put("state", "run")
        ui {
            val i = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
            if (front) {
                i.putExtra("android.intent.extras.CAMERA_FACING", 1)
                i.putExtra("android.intent.extras.LENS_FACING_FRONT", 1)
                i.putExtra("android.intent.extra.USE_FRONT_CAMERA", true)
            }
            try { activity.startActivityForResult(i, REQ_CAMERA) }
            catch (_: Exception) { camera = JSONObject().put("state", "error").put("error", "Nenhum app de câmera encontrado") }
        }
        return true
    }

    @JavascriptInterface
    fun cameraResult(): String = camera.toString()

    /** Tela pedida por atalho/notificação ao abrir o app (lida uma vez). */
    @JavascriptInterface
    fun takeLaunch(): String {
        val o = JSONObject().put("page", launchPage ?: JSONObject.NULL).put("run", launchRun ?: JSONObject.NULL)
        launchPage = null
        launchRun = null
        return o.toString()
    }

    @JavascriptInterface
    fun openUri(uri: String) = ui { launch(Intent(Intent.ACTION_VIEW, Uri.parse(uri)).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)) }
}
