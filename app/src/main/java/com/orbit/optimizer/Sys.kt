package com.orbit.optimizer

import android.app.ActivityManager
import android.app.AppOpsManager
import android.app.NotificationManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.hardware.display.DisplayManager
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.os.PowerManager
import android.os.Process
import android.os.StatFs
import android.provider.Settings
import android.view.Display
import java.io.File
import java.net.InetSocketAddress
import java.net.Socket
import java.util.Locale

/**
 * Leituras do aparelho usadas pelo monitor, pelos jobs, pelo widget, pelo bloco
 * de configurações rápidas e pela ponte. Se o aparelho bloqueia um dado, o valor
 * vem null — nunca é estimado nem inventado.
 */
object Sys {

    fun readSys(path: String): String? = try {
        File(path).takeIf { it.canRead() }?.readText()?.trim()?.takeIf { it.isNotEmpty() }
    } catch (_: Exception) { null }

    // ---------------- memória ----------------

    class Mem(val total: Long, val avail: Long, val threshold: Long, val low: Boolean) {
        val used: Long get() = total - avail
        val usedPct: Int get() = if (total > 0) ((used * 100) / total).toInt() else 0
    }

    fun mem(ctx: Context): Mem {
        val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val mi = ActivityManager.MemoryInfo()
        am.getMemoryInfo(mi)
        return Mem(mi.totalMem, mi.availMem, mi.threshold, mi.lowMemory)
    }

    // ---------------- bateria ----------------

    class Bat(
        val level: Int, val tempC: Float?, val status: Int, val plugged: Int,
        val voltageMv: Int, val currentMa: Int?, val cycles: Int?
    ) {
        val charging: Boolean
            get() = plugged != 0 && (status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL)

        /** Potência em watts (tensão × corrente), quando o aparelho informa os dois. */
        val powerW: Float?
            get() = if (currentMa != null && voltageMv > 0) Math.abs(currentMa) * voltageMv / 1_000_000f else null
    }

    fun bat(ctx: Context): Bat {
        val i = ctx.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = if (i == null) -1 else {
            val l = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val s = i.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
            if (l >= 0 && s > 0) l * 100 / s else -1
        }
        val t = i?.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Int.MIN_VALUE) ?: Int.MIN_VALUE
        val v = i?.getIntExtra(BatteryManager.EXTRA_VOLTAGE, 0) ?: 0
        val mv = if (v in 1..99) v * 1000 else v // alguns aparelhos informam em volts
        val bm = ctx.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
        val raw = try { bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CURRENT_NOW) } catch (_: Exception) { Int.MIN_VALUE }
        // A documentação diz microampères; alguns fabricantes informam miliampères.
        val ma = when {
            raw == Int.MIN_VALUE || raw == 0 -> null
            Math.abs(raw) >= 10_000 -> raw / 1000
            else -> raw
        }
        // Android 14+: número de ciclos de carga (android.os.extra.CYCLE_COUNT)
        val cycles = i?.getIntExtra("android.os.extra.CYCLE_COUNT", -1)?.takeIf { it >= 0 }
        return Bat(
            level,
            if (t == Int.MIN_VALUE) null else t / 10f,
            i?.getIntExtra(BatteryManager.EXTRA_STATUS, BatteryManager.BATTERY_STATUS_UNKNOWN) ?: BatteryManager.BATTERY_STATUS_UNKNOWN,
            i?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0,
            mv, ma, cycles
        )
    }

    // ---------------- CPU ----------------

    class Cpu(val cores: Int, val curKhz: LongArray, val maxKhz: LongArray) {
        /** Clock do núcleo mais rápido agora, em MHz. */
        val topMhz: Int? get() = curKhz.filter { it > 0 }.maxOrNull()?.let { (it / 1000).toInt() }

        /** Carga estimada pelo clock: média de (clock atual ÷ clock máximo). */
        val loadPct: Int?
            get() {
                var s = 0.0; var n = 0
                for (k in curKhz.indices) if (curKhz[k] > 0 && maxKhz[k] > 0) { s += curKhz[k].toDouble() / maxKhz[k]; n++ }
                return if (n > 0) (s / n * 100).toInt().coerceIn(0, 100) else null
            }
    }

    @Volatile private var maxKhzCache: LongArray? = null

    fun cpu(): Cpu {
        val n = Runtime.getRuntime().availableProcessors()
        val max = maxKhzCache?.takeIf { it.size == n }
            ?: LongArray(n) { readSys("/sys/devices/system/cpu/cpu$it/cpufreq/cpuinfo_max_freq")?.toLongOrNull() ?: 0L }
                .also { arr -> if (arr.any { it > 0 }) maxKhzCache = arr }
        val cur = LongArray(n) { readSys("/sys/devices/system/cpu/cpu$it/cpufreq/scaling_cur_freq")?.toLongOrNull() ?: 0L }
        return Cpu(n, cur, max)
    }

    // ---------------- temperatura ----------------

    private val CPU_ZONE = Regex("cpu|soc|tsens|mtktscpu|cpuss|apc|cluster|gold|silver|prime|little|big", RegexOption.IGNORE_CASE)
    private val NOT_CPU = Regex("bat|skin|usb|chg|charg|modem|wlan|wifi|xo|quiet|case|flash|camera|lcd|display|pa[_-]|gpu", RegexOption.IGNORE_CASE)
    @Volatile private var cpuZones: List<Int>? = null

    /** Maior temperatura entre as zonas térmicas de CPU que o aparelho deixa ler. null se bloqueado. */
    fun cpuTempC(): Float? {
        val zones = cpuZones ?: (0 until 96).filter { z ->
            val type = readSys("/sys/class/thermal/thermal_zone$z/type") ?: return@filter false
            CPU_ZONE.containsMatchIn(type) && !NOT_CPU.containsMatchIn(type)
        }.also { cpuZones = it }
        var best: Float? = null
        for (z in zones) {
            val raw = readSys("/sys/class/thermal/thermal_zone$z/temp")?.toLongOrNull() ?: continue
            val c = when { raw > 1000 -> raw / 1000f; raw > 200 -> raw / 10f; else -> raw.toFloat() }
            if (c in 15f..125f && (best == null || c > best)) best = c
        }
        return best
    }

    fun thermalStatus(ctx: Context): Int? =
        if (Build.VERSION.SDK_INT >= 29) (ctx.getSystemService(Context.POWER_SERVICE) as PowerManager).currentThermalStatus else null

    // ---------------- tela, armazenamento, rede ----------------

    fun refreshHz(ctx: Context): Float? = try {
        val dm = ctx.getSystemService(Context.DISPLAY_SERVICE) as DisplayManager
        dm.getDisplay(Display.DEFAULT_DISPLAY)?.refreshRate
    } catch (_: Exception) { null }

    /** [livre, total] da partição de dados (onde ficam apps e arquivos). */
    fun storage(): LongArray {
        val s = StatFs(Environment.getDataDirectory().path)
        return longArrayOf(s.availableBytes, s.totalBytes)
    }

    /** Tempo para abrir uma conexão TCP (ms). Chamar fora da thread principal. */
    fun tcpPing(host: String = "1.1.1.1", port: Int = 443, timeoutMs: Int = 1500): Int? = try {
        Socket().use { s ->
            val t0 = System.nanoTime()
            s.connect(InetSocketAddress(host, port), timeoutMs)
            ((System.nanoTime() - t0) / 1_000_000).toInt()
        }
    } catch (_: Exception) { null }

    fun interactive(ctx: Context): Boolean =
        (ctx.getSystemService(Context.POWER_SERVICE) as PowerManager).isInteractive

    // ---------------- apps ----------------

    @Suppress("DEPRECATION")
    fun launchable(ctx: Context): List<ApplicationInfo> {
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        return ctx.packageManager.queryIntentActivities(intent, 0)
            .map { it.activityInfo.applicationInfo }
            .distinctBy { it.packageName }
            .filter { it.packageName != ctx.packageName }
    }

    @Suppress("DEPRECATION")
    fun installed(ctx: Context): List<ApplicationInfo> = try {
        ctx.packageManager.getInstalledApplications(0).filter { it.packageName != ctx.packageName }
    } catch (_: Exception) { emptyList() }

    @Suppress("DEPRECATION")
    fun isGame(ai: ApplicationInfo): Boolean =
        (Build.VERSION.SDK_INT >= 26 && ai.category == ApplicationInfo.CATEGORY_GAME) ||
            (ai.flags and ApplicationInfo.FLAG_IS_GAME) != 0

    fun isSystem(ai: ApplicationInfo): Boolean =
        (ai.flags and ApplicationInfo.FLAG_SYSTEM) != 0 && (ai.flags and ApplicationInfo.FLAG_UPDATED_SYSTEM_APP) == 0

    @Suppress("DEPRECATION")
    fun label(ctx: Context, pkg: String): String = try {
        val pm = ctx.packageManager
        pm.getApplicationInfo(pkg, 0).loadLabel(pm).toString()
    } catch (_: Exception) { pkg }

    /** Jogos: marcados pelo desenvolvedor + os que o usuário adicionou − os que ele tirou. */
    fun gamePackages(ctx: Context): Set<String> {
        val extra = OrbitPrefs.set(ctx, "games.extra")
        val hidden = OrbitPrefs.set(ctx, "games.hidden")
        val out = HashSet<String>()
        for (ai in launchable(ctx)) if (isGame(ai)) out.add(ai.packageName)
        out.addAll(extra)
        out.removeAll(hidden)
        return out
    }

    /** App em primeiro plano pelo histórico de uso (exige "Acesso ao uso"). */
    @Suppress("DEPRECATION")
    fun foreground(ctx: Context, lookbackMs: Long): String? = try {
        val usm = ctx.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        val now = System.currentTimeMillis()
        val ev = usm.queryEvents(now - lookbackMs, now)
        val e = UsageEvents.Event()
        var last: String? = null
        while (ev.hasNextEvent()) {
            ev.getNextEvent(e)
            if (e.eventType == UsageEvents.Event.MOVE_TO_FOREGROUND) last = e.packageName
        }
        last
    } catch (_: Exception) { null }

    /** Tela inicial padrão (nunca deve ser fechada). */
    @Suppress("DEPRECATION")
    fun launcherPkg(ctx: Context): String? = try {
        ctx.packageManager.resolveActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), 0)?.activityInfo?.packageName
    } catch (_: Exception) { null }

    /** Teclado padrão (nunca deve ser fechado). */
    fun keyboardPkg(ctx: Context): String? = try {
        Settings.Secure.getString(ctx.contentResolver, Settings.Secure.DEFAULT_INPUT_METHOD)
            ?.let { ComponentName.unflattenFromString(it)?.packageName }
    } catch (_: Exception) { null }

    // ---------------- permissões ----------------

    @Suppress("DEPRECATION")
    fun hasUsage(ctx: Context): Boolean = try {
        val ops = ctx.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        val mode = if (Build.VERSION.SDK_INT >= 29)
            ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
        else ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
        if (mode == AppOpsManager.MODE_DEFAULT)
            ctx.checkCallingOrSelfPermission("android.permission.PACKAGE_USAGE_STATS") == PackageManager.PERMISSION_GRANTED
        else mode == AppOpsManager.MODE_ALLOWED
    } catch (_: Exception) { false }

    fun hasOverlay(ctx: Context): Boolean = Settings.canDrawOverlays(ctx)

    /** Android 11+: "Acesso a todos os arquivos". Android 7–10: permissão de armazenamento. */
    fun hasAllFiles(ctx: Context): Boolean =
        if (Build.VERSION.SDK_INT >= 30) Environment.isExternalStorageManager()
        else ctx.checkSelfPermission("android.permission.WRITE_EXTERNAL_STORAGE") == PackageManager.PERMISSION_GRANTED

    fun canNotify(ctx: Context): Boolean = try {
        (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).areNotificationsEnabled()
    } catch (_: Exception) { false }

    fun hasMic(ctx: Context): Boolean =
        ctx.checkSelfPermission("android.permission.RECORD_AUDIO") == PackageManager.PERMISSION_GRANTED

    fun listenerOn(ctx: Context): Boolean {
        val me = ComponentName(ctx, NotifCounterService::class.java)
        if (Build.VERSION.SDK_INT >= 27) return try {
            (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).isNotificationListenerAccessGranted(me)
        } catch (_: Exception) { false }
        return enabledIn(ctx, "enabled_notification_listeners", me)
    }

    fun assistOn(ctx: Context): Boolean =
        enabledIn(ctx, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES, ComponentName(ctx, AssistService::class.java))

    private fun enabledIn(ctx: Context, key: String, me: ComponentName): Boolean = try {
        val s = Settings.Secure.getString(ctx.contentResolver, key) ?: ""
        s.split(':').any { ComponentName.unflattenFromString(it) == me }
    } catch (_: Exception) { false }

    // ---------------- arquivos ----------------

    fun dirSize(f: File, depth: Int = 0): Long = try {
        if (f.isDirectory) { if (depth > 40) 0L else f.listFiles()?.sumOf { dirSize(it, depth + 1) } ?: 0L } else f.length()
    } catch (_: Exception) { 0L }

    /** Apaga o cache do próprio Orbit. A pasta do navegador interno fica (ele está usando). */
    fun clearOwnCache(ctx: Context): Long {
        var freed = 0L
        listOfNotNull(ctx.cacheDir, ctx.externalCacheDir).forEach { dir ->
            dir.listFiles()?.filter { it.name != "WebView" }?.forEach { f ->
                val s = dirSize(f)
                if (f.deleteRecursively()) freed += s
            }
        }
        return freed
    }

    /** Bytes no padrão da interface (base 1024, vírgula decimal). */
    fun fmt(b: Long): String {
        val u = arrayOf("B", "KB", "MB", "GB", "TB")
        var v = Math.abs(b.toDouble()); var i = 0
        while (v >= 1024 && i < u.size - 1) { v /= 1024; i++ }
        val txt = if (v < 10 && i > 1) String.format(Locale.US, "%.1f", v) else String.format(Locale.US, "%.0f", v)
        return (if (b < 0) "-" else "") + txt.replace('.', ',') + " " + u[i]
    }

    fun fmtC(c: Float): String = String.format(Locale.US, "%.1f", c).replace('.', ',')
}
