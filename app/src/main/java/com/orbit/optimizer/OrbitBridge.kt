package com.orbit.optimizer

import android.app.Activity
import android.app.ActivityManager
import android.app.KeyguardManager
import android.app.admin.DevicePolicyManager
import android.content.ActivityNotFoundException
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ApplicationInfo
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.hardware.Sensor
import android.hardware.SensorManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.hardware.display.DisplayManager
import android.media.MediaDrm
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.TrafficStats
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.os.PowerManager
import android.os.StatFs
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.provider.Settings
import android.view.Display
import android.view.WindowManager
import android.webkit.JavascriptInterface
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.UUID

/**
 * Ponte entre a interface (assets/js) e o Android.
 * Exposta no JavaScript como `window.OrbitNative`.
 *
 * Regras:
 * - Todo método devolve JSON em texto (ou Boolean) e nunca deixa exceção escapar,
 *   porque uma exceção aqui derruba a chamada inteira no WebView.
 * - Só lê o que um app comum pode ler sem root. Se o aparelho bloquear um dado,
 *   o campo vem como null e a interface mostra "—".
 */
class OrbitBridge(private val activity: Activity, private val web: android.webkit.WebView) {

    private val license = LicenseStore(activity.applicationContext)

    private val ctx: Context get() = activity.applicationContext
    private val pm: PackageManager get() = ctx.packageManager

    // ---------- utilidades ----------

    private inline fun json(block: JSONObject.() -> Unit): String =
        try { JSONObject().apply(block).toString() }
        catch (e: Exception) { JSONObject().put("error", e.javaClass.simpleName).toString() }

    private fun readSys(path: String): String? =
        try { File(path).takeIf { it.canRead() }?.readText()?.trim()?.takeIf { it.isNotEmpty() } }
        catch (_: Exception) { null }

    private fun JSONObject.putFinite(key: String, v: Float) {
        if (v.isFinite()) put(key, v.toDouble()) else put(key, JSONObject.NULL)
    }

    private fun ui(block: () -> Unit) = activity.runOnUiThread {
        try { block() } catch (_: Exception) {}
    }

    /** Apps com ícone na tela inicial (visíveis graças ao <queries> do manifesto). */
    @Suppress("DEPRECATION")
    private fun launchablePackages(): List<ApplicationInfo> {
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        return pm.queryIntentActivities(intent, 0)
            .map { it.activityInfo.applicationInfo }
            .distinctBy { it.packageName }
            .filter { it.packageName != ctx.packageName }
    }

    @Suppress("DEPRECATION")
    private fun pkgInfo(pkg: String, flags: Int): PackageInfo? =
        try { pm.getPackageInfo(pkg, flags) } catch (_: Exception) { null }

    // ---------- leitura ----------

    @JavascriptInterface
    fun isNative(): Boolean = true

    @JavascriptInterface
    fun memory(): String = json {
        val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val mi = ActivityManager.MemoryInfo()
        am.getMemoryInfo(mi)
        put("total", mi.totalMem)
        put("avail", mi.availMem)
        put("threshold", mi.threshold)
        put("low", mi.lowMemory)
    }

    /** /proc/meminfo costuma ser legível por apps; se não for, vem vazio. */
    @JavascriptInterface
    fun memInfo(): String = json {
        val wanted = setOf("MemTotal", "MemFree", "MemAvailable", "Cached", "Buffers", "SwapTotal", "SwapFree", "Active", "Inactive")
        readSys("/proc/meminfo")?.lineSequence()?.forEach { line ->
            val k = line.substringBefore(':')
            if (k in wanted) line.substringAfter(':').trim().split(' ').firstOrNull()?.toLongOrNull()?.let { put(k, it * 1024) }
        }
        readSys("/sys/block/zram0/disksize")?.toLongOrNull()?.let { put("zramSize", it) }
    }

    @JavascriptInterface
    fun cpu(): String = json {
        val n = Runtime.getRuntime().availableProcessors()
        put("cores", n)
        val cores = JSONArray()
        for (i in 0 until n) {
            val base = "/sys/devices/system/cpu/cpu$i/cpufreq"
            cores.put(JSONObject().apply {
                put("cur", readSys("$base/scaling_cur_freq")?.toLongOrNull() ?: JSONObject.NULL)
                put("min", readSys("$base/cpuinfo_min_freq")?.toLongOrNull() ?: JSONObject.NULL)
                put("max", readSys("$base/cpuinfo_max_freq")?.toLongOrNull() ?: JSONObject.NULL)
                put("gov", readSys("$base/scaling_governor") ?: JSONObject.NULL)
            })
        }
        put("perCore", cores)
        put("abi", Build.SUPPORTED_ABIS.joinToString(", "))
        put("hardware", Build.HARDWARE)
        if (Build.VERSION.SDK_INT >= 31) put("soc", "${Build.SOC_MANUFACTURER} ${Build.SOC_MODEL}")
    }

    @JavascriptInterface
    fun battery(): String = json {
        val i = ctx.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val bm = ctx.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
        if (i != null) {
            val level = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val scale = i.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
            if (level >= 0 && scale > 0) put("level", level * 100 / scale)
            put("tempC", i.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) / 10.0)
            put("voltageMv", i.getIntExtra(BatteryManager.EXTRA_VOLTAGE, 0))
            put("health", i.getIntExtra(BatteryManager.EXTRA_HEALTH, 0))
            put("status", i.getIntExtra(BatteryManager.EXTRA_STATUS, 0))
            put("plugged", i.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0))
            put("tech", i.getStringExtra(BatteryManager.EXTRA_TECHNOLOGY) ?: "")
        }
        val cur = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CURRENT_NOW)
        if (cur != Int.MIN_VALUE && cur != 0) put("currentUa", cur)
        val cc = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER)
        if (cc != Int.MIN_VALUE && cc > 0) put("chargeCounterUah", cc)
        if (Build.VERSION.SDK_INT >= 28) {
            val t = bm.computeChargeTimeRemaining()
            if (t > 0) put("chargeTimeMs", t)
        }
    }

    @JavascriptInterface
    fun storage(): String = json {
        val s = StatFs(Environment.getDataDirectory().path)
        put("total", s.totalBytes)
        put("free", s.availableBytes)
    }

    @JavascriptInterface
    fun thermal(): String = json {
        val pw = ctx.getSystemService(Context.POWER_SERVICE) as PowerManager
        if (Build.VERSION.SDK_INT >= 29) put("status", pw.currentThermalStatus)
        if (Build.VERSION.SDK_INT >= 30) putFinite("headroom10s", pw.getThermalHeadroom(10))
        val i = ctx.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        if (i != null) put("batteryC", i.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) / 10.0)
        put("powerSave", pw.isPowerSaveMode)
    }

    /** Zonas térmicas do kernel. Muitos aparelhos bloqueiam; aí a lista vem vazia. */
    @JavascriptInterface
    fun thermalZones(): String = json {
        val arr = JSONArray()
        for (z in 0 until 64) {
            val type = readSys("/sys/class/thermal/thermal_zone$z/type") ?: continue
            val raw = readSys("/sys/class/thermal/thermal_zone$z/temp")?.toLongOrNull() ?: continue
            val c = if (raw > 1000) raw / 1000.0 else raw.toDouble()
            if (c in -40.0..150.0) arr.put(JSONObject().put("type", type).put("c", c))
        }
        put("zones", arr)
    }

    @JavascriptInterface
    fun network(): String = json {
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val net = cm.activeNetwork
        val caps = net?.let { cm.getNetworkCapabilities(it) }
        put("type", when {
            caps == null -> "none"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "cell"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ethernet"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN) -> "vpn"
            else -> "other"
        })
        if (caps != null) {
            put("downKbps", caps.linkDownstreamBandwidthKbps)
            put("upKbps", caps.linkUpstreamBandwidthKbps)
            put("metered", !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED))
            if (Build.VERSION.SDK_INT >= 29) {
                val ss = caps.signalStrength
                if (ss != Int.MIN_VALUE) put("signalDbm", ss)
            }
        }
        val lp = net?.let { cm.getLinkProperties(it) }
        if (lp != null) {
            put("addresses", JSONArray(lp.linkAddresses.map { it.address.hostAddress ?: "" }))
            put("dns", JSONArray(lp.dnsServers.map { it.hostAddress ?: "" }))
            if (Build.VERSION.SDK_INT >= 28) put("privateDns", lp.isPrivateDnsActive)
        }
        val rx = TrafficStats.getTotalRxBytes(); val tx = TrafficStats.getTotalTxBytes()
        if (rx != TrafficStats.UNSUPPORTED.toLong()) put("rxBytes", rx)
        if (tx != TrafficStats.UNSUPPORTED.toLong()) put("txBytes", tx)
        put("t", SystemClock.elapsedRealtime())
    }

    @JavascriptInterface
    fun display(): String = json {
        val dm = ctx.getSystemService(Context.DISPLAY_SERVICE) as DisplayManager
        val d = dm.getDisplay(Display.DEFAULT_DISPLAY)
        val m = activity.resources.displayMetrics
        put("refreshHz", d.refreshRate.toDouble())
        put("modes", JSONArray(d.supportedModes.map { it.refreshRate.toDouble() }.distinct().sorted()))
        val mode = d.mode
        put("width", mode.physicalWidth)
        put("height", mode.physicalHeight)
        put("dpi", m.densityDpi)
        put("density", m.density.toDouble())
        put("fontScale", activity.resources.configuration.fontScale.toDouble())
        put("animScale", Settings.Global.getFloat(ctx.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f).toDouble())
    }

    @JavascriptInterface
    fun device(): String = json {
        put("manufacturer", Build.MANUFACTURER)
        put("model", Build.MODEL)
        put("device", Build.DEVICE)
        put("android", Build.VERSION.RELEASE)
        put("sdk", Build.VERSION.SDK_INT)
        put("build", Build.DISPLAY)
        put("kernel", System.getProperty("os.version") ?: "")
        put("abi", Build.SUPPORTED_ABIS.joinToString(", "))
        put("hardware", Build.HARDWARE)
        if (Build.VERSION.SDK_INT >= 31) put("soc", "${Build.SOC_MANUFACTURER} ${Build.SOC_MODEL}")
        put("uptimeMs", SystemClock.elapsedRealtime())
        val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        put("glEs", am.deviceConfigurationInfo.glEsVersion)
        put("vulkan", pm.hasSystemFeature(PackageManager.FEATURE_VULKAN_HARDWARE_VERSION))
        put("lowRam", am.isLowRamDevice)
        put("memClassMb", am.memoryClass)
    }

    @JavascriptInterface
    fun security(): String = json {
        val cr = ctx.contentResolver
        put("patch", Build.VERSION.SECURITY_PATCH)
        val km = ctx.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
        put("lockScreen", km.isDeviceSecure)
        put("adb", Settings.Global.getInt(cr, Settings.Global.ADB_ENABLED, 0) == 1)
        put("devOptions", Settings.Global.getInt(cr, Settings.Global.DEVELOPMENT_SETTINGS_ENABLED, 0) == 1)
        val suPaths = listOf("/system/bin/su", "/system/xbin/su", "/sbin/su", "/su/bin/su", "/system/app/Superuser.apk", "/data/adb/magisk")
        put("rootSigns", JSONArray(suPaths.filter { File(it).exists() }))
        put("testKeys", Build.TAGS?.contains("test-keys") == true)
        val acc = Settings.Secure.getString(cr, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: ""
        put("accessibility", JSONArray(acc.split(':').filter { it.isNotBlank() }.map { it.substringBefore('/') }))
        val dpm = ctx.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
        put("admins", JSONArray(dpm.activeAdmins?.map { it.packageName } ?: emptyList<String>()))
    }

    /**
     * Apps instalados (com ícone). Tamanho = tamanho do APK base, que é o que
     * dá pra medir sem permissão especial (dados/cache do app exigem Acesso de uso).
     */
    @JavascriptInterface
    fun apps(): String = json {
        val arr = JSONArray()
        for (ai in launchablePackages()) {
            val pi = pkgInfo(ai.packageName, 0) ?: continue
            arr.put(JSONObject().apply {
                put("pkg", ai.packageName)
                put("label", ai.loadLabel(pm).toString())
                put("apk", try { File(ai.sourceDir).length() } catch (_: Exception) { 0L })
                put("installed", pi.firstInstallTime)
                put("updated", pi.lastUpdateTime)
                put("system", (ai.flags and ApplicationInfo.FLAG_SYSTEM) != 0)
                if (Build.VERSION.SDK_INT >= 26) put("game", ai.category == ApplicationInfo.CATEGORY_GAME)
            })
        }
        put("apps", arr)
    }

    /** Quem tem câmera/microfone/localização concedidos e quem pede sobreposição, instalação e início no boot. */
    @JavascriptInterface
    fun permissions(): String = json {
        val groups = mapOf(
            "camera" to listOf("android.permission.CAMERA"),
            "mic" to listOf("android.permission.RECORD_AUDIO"),
            "location" to listOf("android.permission.ACCESS_FINE_LOCATION", "android.permission.ACCESS_COARSE_LOCATION", "android.permission.ACCESS_BACKGROUND_LOCATION"),
            "overlay" to listOf("android.permission.SYSTEM_ALERT_WINDOW"),
            "installer" to listOf("android.permission.REQUEST_INSTALL_PACKAGES"),
            "boot" to listOf("android.permission.RECEIVE_BOOT_COMPLETED")
        )
        // permissões "especiais" não aparecem como concedidas no PackageInfo: listamos quem pede
        val requestOnly = setOf("overlay", "installer", "boot")
        val out = groups.keys.associateWith { JSONArray() }
        val perApp = JSONArray()
        for (ai in launchablePackages()) {
            val pi = pkgInfo(ai.packageName, PackageManager.GET_PERMISSIONS) ?: continue
            val req = pi.requestedPermissions ?: continue
            val flags = pi.requestedPermissionsFlags
            val granted = HashSet<String>(); val asked = HashSet<String>()
            req.forEachIndexed { idx, p ->
                asked.add(p)
                if (flags != null && idx < flags.size && (flags[idx] and PackageInfo.REQUESTED_PERMISSION_GRANTED) != 0) granted.add(p)
            }
            val label = ai.loadLabel(pm).toString()
            for ((g, perms) in groups) {
                val hit = if (g in requestOnly) perms.any { it in asked } else perms.any { it in granted }
                if (hit) out[g]?.put(JSONObject().put("pkg", ai.packageName).put("label", label))
            }
            perApp.put(JSONObject().put("pkg", ai.packageName).put("label", label).put("granted", granted.size).put("requested", asked.size))
        }
        for ((g, a) in out) put(g, a)
        put("perApp", perApp)
    }

    @JavascriptInterface
    fun sensors(): String = json {
        val sm = ctx.getSystemService(Context.SENSOR_SERVICE) as SensorManager
        put("sensors", JSONArray(sm.getSensorList(Sensor.TYPE_ALL).map {
            JSONObject().put("name", it.name).put("vendor", it.vendor).put("type", it.type)
        }))
    }

    @JavascriptInterface
    fun cameras(): String = json {
        val cm = ctx.getSystemService(Context.CAMERA_SERVICE) as CameraManager
        val arr = JSONArray()
        for (id in cm.cameraIdList) {
            val ch = cm.getCameraCharacteristics(id)
            val facing = when (ch.get(CameraCharacteristics.LENS_FACING)) {
                CameraCharacteristics.LENS_FACING_FRONT -> "frontal"
                CameraCharacteristics.LENS_FACING_BACK -> "traseira"
                else -> "externa"
            }
            val px = ch.get(CameraCharacteristics.SENSOR_INFO_PIXEL_ARRAY_SIZE)
            arr.put(JSONObject().apply {
                put("id", id); put("facing", facing)
                put("mp", if (px != null) px.width.toLong() * px.height / 1_000_000.0 else JSONObject.NULL)
                put("flash", ch.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true)
            })
        }
        put("cameras", arr)
    }

    @Suppress("DEPRECATION")
    @JavascriptInterface
    fun widevine(): String = json {
        val drm = MediaDrm(UUID.fromString("edef8ba9-79d6-4ace-a3c8-27dcd51d21ed"))
        try {
            put("level", drm.getPropertyString("securityLevel"))
            put("version", drm.getPropertyString(MediaDrm.PROPERTY_VERSION))
        } finally {
            if (Build.VERSION.SDK_INT >= 28) drm.close() else drm.release()
        }
    }

    // ---------- ações ----------

    /**
     * Encerra processos em segundo plano dos apps com ícone (não mexe no app em uso
     * nem em serviços de sistema). Devolve a RAM livre antes; a interface relê depois
     * de alguns segundos pra mostrar a diferença medida.
     */
    @JavascriptInterface
    fun boost(): String = json {
        val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val before = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }.availMem
        var n = 0
        for (ai in launchablePackages()) {
            try { am.killBackgroundProcesses(ai.packageName); n++ } catch (_: Exception) {}
        }
        put("availBefore", before)
        put("requested", n)
    }

    private fun sizeOf(f: File): Long =
        if (f.isDirectory) (f.listFiles()?.sumOf { sizeOf(it) } ?: 0L) else f.length()

    /**
     * Apaga o cache do próprio Orbit (cache de outros apps exige root).
     * A pasta "WebView" fica de fora: o navegador interno está usando ela agora.
     */
    @JavascriptInterface
    fun clearOwnCache(): String = json {
        var freed = 0L
        listOfNotNull(ctx.cacheDir, ctx.externalCacheDir).forEach { dir ->
            dir.listFiles()?.filter { it.name != "WebView" }?.forEach { f ->
                val s = sizeOf(f)
                if (f.deleteRecursively()) freed += s
            }
        }
        put("freed", freed)
    }

    private val settingsMap = mapOf(
        "settings" to "android.settings.SETTINGS",
        "apps" to "android.settings.MANAGE_APPLICATIONS_SETTINGS",
        "battery" to "android.settings.BATTERY_SAVER_SETTINGS",
        "batteryUsage" to "android.intent.action.POWER_USAGE_SUMMARY",
        "batteryOpt" to "android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS",
        "display" to "android.settings.DISPLAY_SETTINGS",
        "dev" to "android.settings.APPLICATION_DEVELOPMENT_SETTINGS",
        "storage" to "android.settings.INTERNAL_STORAGE_SETTINGS",
        "wifi" to "android.settings.WIFI_SETTINGS",
        "wireless" to "android.settings.WIRELESS_SETTINGS",
        "airplane" to "android.settings.AIRPLANE_MODE_SETTINGS",
        "dataUsage" to "android.settings.DATA_USAGE_SETTINGS",
        "dnd" to "android.settings.ZEN_MODE_SETTINGS",
        "sync" to "android.settings.SYNC_SETTINGS",
        "security" to "android.settings.SECURITY_SETTINGS",
        "accessibility" to "android.settings.ACCESSIBILITY_SETTINGS",
        "location" to "android.settings.LOCATION_SOURCE_SETTINGS",
        "about" to "android.settings.DEVICE_INFO_SETTINGS",
        "sysupdate" to "android.settings.SYSTEM_UPDATE_SETTINGS",
        "usage" to "android.settings.USAGE_ACCESS_SETTINGS",
        "storageManager" to "android.os.storage.action.MANAGE_STORAGE",
        "notifications" to "android.settings.NOTIFICATION_SETTINGS"
    )

    /** Abre uma tela do sistema pela chave (lista fechada acima). Cai em Configurações se a tela não existir no aparelho. */
    @JavascriptInterface
    fun openSettings(key: String): Boolean {
        val action = settingsMap[key] ?: return false
        ui {
            try { activity.startActivity(Intent(action)) }
            catch (_: ActivityNotFoundException) { activity.startActivity(Intent("android.settings.SETTINGS")) }
        }
        return true
    }

    @JavascriptInterface
    fun openApp(pkg: String) = ui {
        activity.startActivity(Intent("android.settings.APPLICATION_DETAILS_SETTINGS", Uri.parse("package:$pkg")))
    }

    /** Pede ao sistema a desinstalação; o Android sempre mostra a confirmação ao usuário. */
    @JavascriptInterface
    fun uninstall(pkg: String) = ui {
        activity.startActivity(Intent(Intent.ACTION_DELETE, Uri.parse("package:$pkg")))
    }

    @JavascriptInterface
    fun torch(on: Boolean): Boolean = try {
        val cm = ctx.getSystemService(Context.CAMERA_SERVICE) as CameraManager
        val id = cm.cameraIdList.firstOrNull { cm.getCameraCharacteristics(it).get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true }
        if (id != null) { cm.setTorchMode(id, on); true } else false
    } catch (_: Exception) { false }

    @Suppress("DEPRECATION")
    @JavascriptInterface
    fun vibrate(ms: Int) {
        try {
            val v = ctx.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
            val dur = ms.coerceIn(10, 2000).toLong()
            if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(dur, VibrationEffect.DEFAULT_AMPLITUDE))
            else v.vibrate(dur)
        } catch (_: Exception) {}
    }

    @JavascriptInterface
    fun keepScreenOn(on: Boolean) = ui {
        if (on) activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    @JavascriptInterface
    fun clearClipboard() = ui {
        val cb = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        if (Build.VERSION.SDK_INT >= 28) cb.clearPrimaryClip()
        else cb.setPrimaryClip(android.content.ClipData.newPlainText("", ""))
    }

    @JavascriptInterface
    fun share(text: String) = ui {
        val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text.take(100_000))
        activity.startActivity(Intent.createChooser(send, "Compartilhar"))
    }

    // ---------- configurações do sistema (Game Boost) ----------
    // Só chaves públicas de Settings.System, que um app pode alterar com a
    // permissão "Modificar configurações do sistema" dada pelo usuário.

    private val sysKeys = setOf(
        Settings.System.SCREEN_BRIGHTNESS_MODE,
        Settings.System.SCREEN_BRIGHTNESS,
        Settings.System.SCREEN_OFF_TIMEOUT,
        Settings.System.SOUND_EFFECTS_ENABLED,
        Settings.System.HAPTIC_FEEDBACK_ENABLED,
        Settings.System.ACCELEROMETER_ROTATION
    )

    @JavascriptInterface
    fun canWriteSettings(): Boolean = Settings.System.canWrite(ctx)

    @JavascriptInterface
    fun requestWriteSettings() = ui {
        activity.startActivity(Intent("android.settings.action.MANAGE_WRITE_SETTINGS", Uri.parse("package:${ctx.packageName}")))
    }

    /** Valor atual de uma configuração da lista; null se não existir no aparelho. */
    @JavascriptInterface
    fun getSys(key: String): String = json {
        if (key !in sysKeys) throw IllegalArgumentException(key)
        put("key", key)
        put("value", try { Settings.System.getInt(ctx.contentResolver, key) } catch (_: Settings.SettingNotFoundException) { JSONObject.NULL })
    }

    @JavascriptInterface
    fun putSys(key: String, value: Int): Boolean =
        try {
            key in sysKeys && Settings.System.canWrite(ctx) && Settings.System.putInt(ctx.contentResolver, key, value)
        } catch (_: Exception) { false }

    // ---------- Não perturbe ----------

    private val nm: android.app.NotificationManager
        get() = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as android.app.NotificationManager

    @JavascriptInterface
    fun dndAccess(): Boolean = nm.isNotificationPolicyAccessGranted

    @JavascriptInterface
    fun requestDndAccess() = ui {
        activity.startActivity(Intent("android.settings.NOTIFICATION_POLICY_ACCESS_SETTINGS"))
    }

    /** 1 = tudo, 2 = prioridade, 3 = nada, 4 = só alarmes. 0 = desconhecido. */
    @JavascriptInterface
    fun getDnd(): Int = try { nm.currentInterruptionFilter } catch (_: Exception) { 0 }

    @JavascriptInterface
    fun setDnd(filter: Int): Boolean =
        try {
            if (filter in 1..4 && nm.isNotificationPolicyAccessGranted) { nm.setInterruptionFilter(filter); true } else false
        } catch (_: Exception) { false }

    // ---------- rede ----------

    /** Painel rápido de internet (Android 10+); antes disso, configurações de rede. */
    @JavascriptInterface
    fun openInternetPanel() = ui {
        val action = if (Build.VERSION.SDK_INT >= 29) "android.settings.panel.action.INTERNET_CONNECTIVITY" else "android.settings.WIRELESS_SETTINGS"
        activity.startActivity(Intent(action))
    }

    // ---------- guia em PDF ----------

    /**
     * Copia um PDF de assets/docs para a pasta Downloads do aparelho.
     * Android 10+: MediaStore (sem permissão). Android 7–9: usa a permissão de
     * armazenamento já pedida na abertura do app.
     */
    @JavascriptInterface
    fun savePdf(name: String): String = json {
        if (!name.matches(Regex("[a-z0-9-]+\\.pdf"))) throw IllegalArgumentException(name)
        val bytes = activity.assets.open("docs/$name").use { it.readBytes() }
        if (Build.VERSION.SDK_INT >= 29) {
            val values = android.content.ContentValues().apply {
                put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, name)
                put(android.provider.MediaStore.MediaColumns.MIME_TYPE, "application/pdf")
                put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
            }
            val uri = ctx.contentResolver.insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: throw IllegalStateException("insert")
            ctx.contentResolver.openOutputStream(uri)?.use { it.write(bytes) } ?: throw IllegalStateException("stream")
        } else {
            @Suppress("DEPRECATION")
            val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
            dir.mkdirs()
            File(dir, name).writeBytes(bytes)
        }
        put("saved", "Download/$name")
    }

    // ---------- plano / keys ----------

    /** Plano ativo: {plan, permanent, daysLeft, id, key, master, warning?} */
    @JavascriptInterface
    fun license(): String = try { license.current().toString() } catch (_: Exception) { "{\"plan\":\"free\"}" }

    /** Ativa uma key (XXXX-XXXX-XXXX-XXXX) ou a chave mestre. {ok, reason?} + plano. */
    @JavascriptInterface
    fun activateKey(input: String): String =
        try { license.activate(input).toString() }
        catch (_: Exception) { JSONObject().put("ok", false).put("reason", "fail").toString() }

    @JavascriptInterface
    fun removeKey() { license.remove() }

    // ---------- rede (aba Rede) ----------

    /** Wi-Fi atual: sinal, velocidade do link e faixa (2,4 / 5 / 6 GHz). */
    @Suppress("DEPRECATION")
    @JavascriptInterface
    fun wifi(): String = json {
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val caps = cm.activeNetwork?.let { cm.getNetworkCapabilities(it) }
        val onWifi = caps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
        put("connected", onWifi)
        if (onWifi) {
            val wm = ctx.getSystemService(Context.WIFI_SERVICE) as android.net.wifi.WifiManager
            val info = wm.connectionInfo
            if (info != null && info.rssi > -127) {
                put("rssi", info.rssi)
                put("level", android.net.wifi.WifiManager.calculateSignalLevel(info.rssi, 5))
            }
            if (info != null && info.linkSpeed > 0) put("linkMbps", info.linkSpeed)
            if (info != null && info.frequency > 0) put("freqMhz", info.frequency)
            if (info != null && Build.VERSION.SDK_INT >= 29) {
                if (info.txLinkSpeedMbps > 0) put("txMbps", info.txLinkSpeedMbps)
                if (info.rxLinkSpeedMbps > 0) put("rxMbps", info.rxLinkSpeedMbps)
            }
        }
    }

    /**
     * Pede ao Android para testar a conexão de novo. Usado só quando a medição
     * encontrou falhas: o sistema revalida a rede e troca de rede se ela não funcionar.
     */
    @JavascriptInterface
    fun revalidateNetwork(): Boolean = try {
        val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val n = cm.activeNetwork
        if (n != null) { cm.reportNetworkConnectivity(n, false); true } else false
    } catch (_: Exception) { false }

    /** Limpa o cache de rede do navegador interno (conexões e respostas guardadas). */
    @JavascriptInterface
    fun clearWebCache() = ui { web.clearCache(true) }

    @JavascriptInterface
    fun copyText(text: String) = ui {
        val cb = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        cb.setPrimaryClip(android.content.ClipData.newPlainText("Orbit", text.take(10_000)))
    }
}
