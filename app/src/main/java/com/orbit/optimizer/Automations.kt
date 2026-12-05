package com.orbit.optimizer

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.os.Build
import android.os.PersistableBundle
import android.os.SystemClock
import org.json.JSONArray
import org.json.JSONObject

/**
 * Rotinas automáticas (JobScheduler). Cada uma é ligada na tela Automação e
 * continua agendada depois de reiniciar (setPersisted). O Android decide o
 * minuto exato da execução para poupar bateria.
 */
object Automations {
    private const val MIN = 60_000L
    private const val HOUR = 60 * MIN
    private const val DAY = 24 * HOUR
    private const val BOOT_JOB = 4109

    class Def(val key: String, val id: Int, val period: Long, val charging: Boolean = false, val notLow: Boolean = false)

    val DEFS = listOf(
        Def("clean", 4101, DAY, notLow = true),
        Def("charge", 4102, HOUR, charging = true),
        Def("space", 4103, 6 * HOUR),
        Def("weekly", 4104, 7 * DAY),
        Def("reboot", 4105, DAY),
        Def("ram", 4106, 2 * HOUR),
        Def("sampler", 4107, 15 * MIN),
        Def("alerts", 4108, 15 * MIN)
    )

    /** O que a tela Automação liga e desliga (chave de preferência → padrão). */
    val TOGGLES = linkedMapOf(
        "job.clean" to false, "job.charge" to false, "job.space" to false, "job.weekly" to false,
        "job.reboot" to false, "job.ram" to false, "job.sampler" to true,
        "alert.ram" to false, "alert.heat" to false, "alert.charge80" to false, "alert.night" to false, "alert.gameheat" to false,
        "boot.routine" to false, "boot.update" to false, "boot.monitor" to false, "notif.boost" to false
    )

    fun isOn(ctx: Context, key: String): Boolean = OrbitPrefs.bool(ctx, key, TOGGLES[key] ?: false)

    private fun wanted(ctx: Context, key: String): Boolean = when (key) {
        "alerts" -> isOn(ctx, "alert.heat") || isOn(ctx, "alert.charge80") || isOn(ctx, "alert.night")
        else -> isOn(ctx, "job.$key")
    }

    fun set(ctx: Context, key: String, on: Boolean) {
        if (key !in TOGGLES) return
        OrbitPrefs.setBool(ctx, key, on)
        sync(ctx)
        if (key == "notif.boost") Notifier.boostCard(ctx)
    }

    /** Agenda o que está ligado e cancela o que está desligado. */
    fun sync(ctx: Context) {
        val js = ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
        for (d in DEFS) {
            val want = wanted(ctx, d.key)
            val pending = try { js.getPendingJob(d.id) } catch (_: Exception) { null }
            if (!want) { if (pending != null) js.cancel(d.id); continue }
            if (pending != null && pending.intervalMillis == d.period) continue
            val b = JobInfo.Builder(d.id, ComponentName(ctx, OrbitJobService::class.java))
                .setPersisted(true)
                .setPeriodic(d.period, maxOf(5 * MIN, d.period / 4))
            if (d.charging) b.setRequiresCharging(true)
            if (d.notLow && Build.VERSION.SDK_INT >= 26) b.setRequiresBatteryNotLow(true)
            try { js.schedule(b.build()) } catch (_: Exception) {}
        }
    }

    /** Rotina ao ligar: roda ~30 s depois do boot, quando o aparelho já assentou. */
    fun scheduleBoot(ctx: Context, updated: Boolean) {
        val js = ctx.getSystemService(Context.JOB_SCHEDULER_SERVICE) as JobScheduler
        val extras = PersistableBundle()
        extras.putInt("updated", if (updated) 1 else 0)
        val b = JobInfo.Builder(BOOT_JOB, ComponentName(ctx, OrbitJobService::class.java))
            .setMinimumLatency(30_000L)
            .setOverrideDeadline(3 * MIN)
            .setExtras(extras)
        try { js.schedule(b.build()) } catch (_: Exception) {}
    }

    fun keyFor(id: Int): String? = if (id == BOOT_JOB) "boot" else DEFS.firstOrNull { it.id == id }?.key

    /** Estado de tudo para a tela Automação. */
    fun list(ctx: Context): JSONObject {
        val p = OrbitPrefs.sp(ctx)
        val items = JSONObject()
        for (k in TOGGLES.keys) {
            val short = k.substringAfter('.')
            items.put(k, JSONObject()
                .put("on", isOn(ctx, k))
                .put("last", p.getLong("last.$short", 0L))
                .put("res", p.getString("res.$short", "") ?: ""))
        }
        return JSONObject().put("items", items).put("limited", Booster.limited)
    }

    /** Executa a rotina agora (também usada pelo botão "rodar agora"). Devolve o resultado em texto. */
    fun run(ctx: Context, key: String, extras: PersistableBundle? = null): String {
        val res = try {
            when (key) {
                "clean" -> {
                    val junk = StorageCleaner.quickClean(ctx)
                    val own = Sys.clearOwnCache(ctx)
                    val t = junk + own
                    if (t > 512 * 1024) Notifier.post(ctx, Notifier.ID_CLEAN, Notifier.CH_ROUTINE,
                        "Limpeza automática: " + Sys.fmt(t), "Logs, temporários, miniaturas e pastas vazias apagados.", "clean")
                    Sys.fmt(t) + " apagados" + if (!Sys.hasAllFiles(ctx)) " (só o cache do Orbit: falta o acesso aos arquivos)" else ""
                }
                "charge" -> {
                    val r = Booster.run(ctx, withOwnCache = true)
                    if (r.optBoolean("limited")) "cache do Orbit: " + Sys.fmt(r.optLong("ownCache")) + " (Android 14+ não deixa fechar outros apps)"
                    else Booster.summary(r)
                }
                "space" -> {
                    val s = Sys.storage()
                    val pct = if (s[1] > 0) s[0] * 100 / s[1] else 100L
                    if (pct < 10 || s[0] < 1536L * 1024 * 1024) {
                        Notifier.post(ctx, Notifier.ID_SPACE, Notifier.CH_ROUTINE, "Pouco espaço: " + Sys.fmt(s[0]) + " livres",
                            "Toque para abrir a Limpeza do Orbit e liberar espaço.", "clean", "scan")
                        "aviso enviado (" + Sys.fmt(s[0]) + " livres)"
                    } else "ok: " + Sys.fmt(s[0]) + " livres ($pct%)"
                }
                "weekly" -> weekly(ctx)
                "reboot" -> {
                    val up = SystemClock.elapsedRealtime()
                    val days = up / DAY
                    if (days >= 7) {
                        Notifier.post(ctx, Notifier.ID_REBOOT, Notifier.CH_ROUTINE, "Ligado há $days dias",
                            "Reiniciar o celular fecha o que ficou preso na memória e costuma deixar tudo mais leve.")
                        "lembrete enviado ($days dias ligado)"
                    } else "ok: ligado há " + (up / HOUR) + " h"
                }
                "ram" -> {
                    val r = Booster.run(ctx)
                    if (r.optBoolean("limited")) "Android 14+: o sistema não deixa fechar apps em segundo plano" else Booster.summary(r)
                }
                "sampler" -> { History.add(ctx); "amostra salva" }
                "alerts" -> { batteryAlerts(ctx, Sys.bat(ctx), System.currentTimeMillis(), withHeat = true); "conferido" }
                "boot" -> bootRoutine(ctx, extras?.getInt("updated", 0) == 1)
                else -> "?"
            }
        } catch (e: Exception) { "erro: " + e.javaClass.simpleName }
        OrbitPrefs.ran(ctx, key, res)
        return res
    }

    private fun weekly(ctx: Context): String {
        val now = System.currentTimeMillis()
        val since = now - 7 * DAY
        var cleaned = 0L
        var nClean = 0
        val hist = OrbitPrefs.arr(ctx, "clean.hist")
        for (i in 0 until hist.length()) {
            val o = hist.optJSONObject(i) ?: continue
            if (o.optLong("at") >= since) { cleaned += o.optLong("bytes"); nClean++ }
        }
        var maxT = 0.0; var sumT = 0.0; var nT = 0
        val s = History.read(ctx, since)
        for (i in 0 until s.length()) {
            val a = s.optJSONArray(i) ?: continue
            val t = a.optDouble(2)
            if (!t.isNaN()) { sumT += t; nT++; if (t > maxT) maxT = t }
        }
        var games = 0; var playMs = 0L
        val sess = OrbitPrefs.arr(ctx, "sessions")
        for (i in 0 until sess.length()) {
            val o = sess.optJSONObject(i) ?: continue
            if (o.optLong("start") >= since) { games++; playMs += o.optLong("dur") }
        }
        val st = Sys.storage()
        val lines = ArrayList<String>()
        lines.add("Livre agora: " + Sys.fmt(st[0]))
        lines.add("Limpezas: $nClean · " + Sys.fmt(cleaned) + " apagados")
        if (nT > 0) lines.add("Bateria: média " + Sys.fmtC((sumT / nT).toFloat()) + " °C · máxima " + Sys.fmtC(maxT.toFloat()) + " °C")
        if (games > 0) lines.add("Jogos: $games sessões · " + (playMs / MIN) + " min")
        val txt = lines.joinToString("\n")
        Notifier.post(ctx, Notifier.ID_WEEKLY, Notifier.CH_ROUTINE, "Relatório semanal do Orbit", txt, "monitor")
        return txt.replace("\n", " · ")
    }

    private fun bootRoutine(ctx: Context, updated: Boolean): String {
        val r = Booster.run(ctx, withOwnCache = true)
        val junk = StorageCleaner.quickClean(ctx)
        val m = Sys.mem(ctx)
        val s = Sys.storage()
        val title = if (updated) "Sistema atualizado: o Orbit fez a limpeza" else "Orbit pronto"
        val txt = "RAM livre " + Sys.fmt(m.avail) + " · armazenamento livre " + Sys.fmt(s[0]) +
            (if (junk > 0) " · " + Sys.fmt(junk) + " de lixo apagados" else "") +
            (if (r.optBoolean("limited")) "" else " · " + r.optInt("apps") + " apps verificados")
        Notifier.post(ctx, Notifier.ID_BOOT, Notifier.CH_ROUTINE, title, txt, "home")
        return txt
    }

    /** Alertas de bateria (o monitor chama a cada segundo; sem monitor, o job a cada 15 min). */
    fun batteryAlerts(ctx: Context, b: Sys.Bat, wall: Long, withHeat: Boolean = false) {
        val p = OrbitPrefs.sp(ctx)
        if (withHeat) {
            val t = b.tempC
            if (t != null && isOn(ctx, "alert.heat") && t >= 42f && wall - p.getLong("al.heat", 0L) > 15 * MIN) {
                p.edit().putLong("al.heat", wall).apply()
                Notifier.post(ctx, Notifier.ID_ALERT_HEAT, Notifier.CH_ALERT, "Aparelho quente: " + Sys.fmtC(t) + " °C",
                    "Bateria acima de 42 °C. Tire da tomada se estiver carregando e feche jogos pesados.", "perf")
            }
        }
        if (!b.charging) {
            if (p.getBoolean("al.chg.on", false)) p.edit().putBoolean("al.chg.on", false).putBoolean("al.chg80", false).apply()
            return
        }
        if (!p.getBoolean("al.chg.on", false)) p.edit().putBoolean("al.chg.on", true).apply()
        if (isOn(ctx, "alert.charge80") && b.level >= 80 && !p.getBoolean("al.chg80", false)) {
            p.edit().putBoolean("al.chg80", true).apply()
            Notifier.post(ctx, Notifier.ID_ALERT_CHARGE, Notifier.CH_ALERT, "Bateria em ${b.level}%",
                "Pode tirar da tomada: manter a carga entre 20% e 80% desgasta menos a bateria.")
        }
        val h = hourNow()
        if (isOn(ctx, "alert.night") && (h >= 22 || h < 6) && b.level >= 80 && wall - p.getLong("al.night", 0L) > 8 * HOUR) {
            p.edit().putLong("al.night", wall).apply()
            Notifier.post(ctx, Notifier.ID_ALERT_NIGHT, Notifier.CH_ALERT, "Carga noturna: ${b.level}%",
                "Carregar a noite toda deixa a bateria em 100% por horas. Se der, tire da tomada agora.")
        }
    }

    fun history(ctx: Context): JSONArray = OrbitPrefs.arr(ctx, "clean.hist")
}

/** Executa as rotinas agendadas fora da thread principal. */
class OrbitJobService : JobService() {
    override fun onStartJob(params: JobParameters): Boolean {
        val key = Automations.keyFor(params.jobId) ?: return false
        val app = applicationContext
        val extras = params.extras
        Thread({
            try { Automations.run(app, key, extras) } catch (_: Exception) {}
            finally { jobFinished(params, false) }
        }, "orbit-job-$key").start()
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean = false
}

/** JSON auxiliar usado pela ponte para mostrar o último resultado de uma rotina. */
internal fun lastRun(ctx: Context, key: String): JSONObject =
    JSONObject().put("last", OrbitPrefs.long(ctx, "last.$key")).put("res", OrbitPrefs.str(ctx, "res.$key") ?: "")
