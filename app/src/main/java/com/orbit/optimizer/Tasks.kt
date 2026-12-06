package com.orbit.optimizer

import android.content.ContentValues
import android.content.Context
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.pdf.PdfDocument
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.SystemClock
import android.os.storage.StorageManager
import android.provider.MediaStore
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.OutputStream
import java.io.RandomAccessFile
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.Random
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import java.util.zip.ZipEntry
import java.util.zip.ZipFile
import java.util.zip.ZipOutputStream
import kotlin.math.abs
import kotlin.math.log10
import kotlin.math.sqrt

/**
 * Ferramentas que demoram (rodam numa thread e a tela acompanha o progresso):
 * estresse da CPU, teste de armazenamento, rastreadores, backup de APK,
 * teste de microfone, relatório térmico em PDF e limpeza de cache pelo sistema.
 */
object Tasks {

    class Task(val name: String) {
        @Volatile var state = "run"
        @Volatile var progress = 0.0
        @Volatile var phase = ""
        @Volatile var cancel = false
        @Volatile var result: JSONObject? = null
        val data = JSONObject()
        val started: Long = SystemClock.elapsedRealtime()
        @Volatile var ended = 0L
    }

    private val map = ConcurrentHashMap<String, Task>()

    fun start(ctx: Context, name: String, arg: String): Boolean {
        if (map[name]?.state == "run") return false
        val app = ctx.applicationContext
        val t = Task(name)
        map[name] = t
        Thread({
            try {
                t.result = when (name) {
                    "stress" -> stress(app, t, arg.toIntOrNull()?.coerceIn(10, 600) ?: 300)
                    "storage" -> storageBench(app, t)
                    "trackers" -> trackers(app, t)
                    "backup" -> apkBackup(app, t, arg)
                    "mic" -> mic(app, t)
                    "pdf" -> thermalPdf(app, t)
                    "alloc" -> allocClear(app, t)
                    "auto" -> JSONObject().put("text", Automations.run(app, arg))
                    "boost" -> Booster.run(app, all = arg == "all", withOwnCache = arg == "all")
                    else -> throw IllegalArgumentException(name)
                }
                t.state = if (t.cancel) "cancel" else "done"
            } catch (e: Throwable) {
                t.result = JSONObject().put("error", e.message ?: e.javaClass.simpleName)
                t.state = "error"
            } finally {
                t.ended = SystemClock.elapsedRealtime()
            }
        }, "orbit-task-$name").start()
        return true
    }

    fun status(name: String): JSONObject {
        val t = map[name] ?: return JSONObject().put("state", "idle")
        val data = synchronized(t) { JSONObject(t.data.toString()) }
        return JSONObject().put("state", t.state).put("progress", t.progress).put("phase", t.phase)
            .put("data", data).put("result", t.result ?: JSONObject.NULL)
            .put("ms", (if (t.ended > 0) t.ended else SystemClock.elapsedRealtime()) - t.started)
    }

    fun cancel(name: String) { map[name]?.cancel = true }

    private const val MB = 1024L * 1024L

    // ---------------- estresse da CPU ----------------

    private fun stress(ctx: Context, t: Task, seconds: Int): JSONObject {
        val n = Runtime.getRuntime().availableProcessors()
        val counters = Array(n) { AtomicLong(0) }
        val go = AtomicBoolean(true)
        val threads = (0 until n).map { k ->
            Thread({
                var x = 1_234_567L + k
                while (go.get()) {
                    for (i in 0 until 100_000) { x = x * 6364136223846793005L + 1442695040888963407L; x = x xor (x ushr 29) }
                    counters[k].incrementAndGet()
                }
                if (x == 42L) counters[k].addAndGet(0)
            }, "orbit-stress-$k").also { it.start() }
        }
        val series = JSONArray()
        var prev = 0L
        var maxOps = 0.0
        val firstTemp = Sys.bat(ctx).tempC
        t.phase = "carga em $n núcleos"
        try {
            for (sec in 1..seconds) {
                if (t.cancel) break
                Thread.sleep(1000)
                val total = counters.sumOf { it.get() }
                val ops = (total - prev) * 0.1 // milhões de iterações por segundo
                prev = total
                if (ops > maxOps) maxOps = ops
                val c = Sys.cpu()
                val b = Sys.bat(ctx)
                val row = JSONArray().put(sec).put(ops).put(c.topMhz ?: JSONObject.NULL)
                    .put(b.tempC?.toDouble() ?: JSONObject.NULL).put(Sys.cpuTempC()?.toDouble() ?: JSONObject.NULL)
                synchronized(t) { series.put(row); t.data.put("series", series) }
                t.progress = sec.toDouble() / seconds
            }
        } finally {
            go.set(false)
            threads.forEach { try { it.join(800) } catch (_: Exception) {} }
        }
        val vals = ArrayList<Double>()
        for (i in 0 until series.length()) vals.add(series.optJSONArray(i)?.optDouble(1) ?: 0.0)
        val tail = vals.takeLast(maxOf(1, vals.size / 5))
        val stab = if (maxOps > 0) tail.average() / maxOps * 100 else 0.0
        val lastTemp = Sys.bat(ctx).tempC
        val r = JSONObject().put("threads", n).put("seconds", vals.size).put("maxOps", maxOps)
            .put("endOps", tail.average()).put("stability", stab)
        if (firstTemp != null && lastTemp != null) r.put("tempStart", firstTemp.toDouble()).put("tempEnd", lastTemp.toDouble())
        OrbitPrefs.push(ctx, "bench.stress", JSONObject(r.toString()).put("at", System.currentTimeMillis()), 20)
        return r
    }

    // ---------------- armazenamento ----------------

    private fun storageBench(ctx: Context, t: Task): JSONObject {
        val dir = ctx.cacheDir
        val f = File(dir, "orbit-bench.bin")
        val size = 256L * MB
        if (dir.usableSpace < size + 400 * MB) throw IllegalStateException("Pouco espaço livre: o teste precisa de ~700 MB livres")
        val buf = ByteArray((4 * MB).toInt())
        Random(1).nextBytes(buf)
        try {
            t.phase = "escrita sequencial"
            var t0 = System.nanoTime()
            FileOutputStream(f).use { out ->
                var w = 0L
                while (w < size && !t.cancel) { out.write(buf); w += buf.size; t.progress = 0.35 * w / size }
                out.fd.sync()
            }
            val writeMBs = (size / MB) / ((System.nanoTime() - t0) / 1e9)
            if (t.cancel) return JSONObject()

            t.phase = "leitura sequencial"
            t0 = System.nanoTime()
            var read = 0L
            FileInputStream(f).use { inp ->
                while (!t.cancel) { val n = inp.read(buf); if (n <= 0) break; read += n; t.progress = 0.35 + 0.3 * read / size }
            }
            val readMBs = (read / MB) / ((System.nanoTime() - t0) / 1e9)

            t.phase = "escrita aleatória 4 KB"
            val rnd = Random(7)
            val blocks = (size / 4096).toInt()
            val block = ByteArray(4096)
            var ops = 0
            t0 = System.nanoTime()
            RandomAccessFile(f, "rwd").use { raf ->
                while (ops < 300 && !t.cancel) { raf.seek(rnd.nextInt(blocks) * 4096L); raf.write(block); ops++; t.progress = 0.65 + 0.15 * ops / 300 }
            }
            val rndWrite = ops / ((System.nanoTime() - t0) / 1e9)

            t.phase = "leitura aleatória 4 KB"
            ops = 0
            t0 = System.nanoTime()
            RandomAccessFile(f, "r").use { raf ->
                while (ops < 3000 && !t.cancel) { raf.seek(rnd.nextInt(blocks) * 4096L); raf.readFully(block); ops++; t.progress = 0.8 + 0.2 * ops / 3000 }
            }
            val rndRead = ops / ((System.nanoTime() - t0) / 1e9)
            val r = JSONObject().put("seqWrite", writeMBs).put("seqRead", readMBs).put("rndWriteIops", rndWrite).put("rndReadIops", rndRead).put("sizeMB", size / MB)
            OrbitPrefs.push(ctx, "bench.storage", JSONObject(r.toString()).put("at", System.currentTimeMillis()), 20)
            return r
        } finally {
            f.delete()
        }
    }

    // ---------------- rastreadores ----------------

    private val TRACKERS = listOf(
        "Lcom/google/firebase/analytics/" to "Firebase Analytics", "Lcom/google/android/gms/measurement/" to "Firebase Analytics",
        "Lcom/google/android/gms/analytics/" to "Google Analytics", "Lcom/google/android/gms/ads/" to "Google AdMob",
        "Lcom/google/firebase/crashlytics/" to "Firebase Crashlytics", "Lcom/crashlytics/" to "Crashlytics",
        "Lcom/facebook/appevents/" to "Facebook Analytics", "Lcom/facebook/ads/" to "Facebook Ads",
        "Lcom/appsflyer/" to "AppsFlyer", "Lcom/adjust/sdk/" to "Adjust", "Lio/branch/" to "Branch",
        "Lcom/unity3d/ads/" to "Unity Ads", "Lcom/unity3d/services/" to "Unity Ads", "Lcom/applovin/" to "AppLovin",
        "Lcom/ironsource/" to "ironSource", "Lcom/vungle/" to "Vungle", "Lcom/chartboost/" to "Chartboost",
        "Lcom/inmobi/" to "InMobi", "Lcom/mbridge/msdk/" to "Mintegral", "Lcom/bytedance/sdk/openadsdk/" to "Pangle",
        "Lcom/tapjoy/" to "Tapjoy", "Lcom/adcolony/" to "AdColony", "Lcom/amplitude/" to "Amplitude",
        "Lcom/mixpanel/" to "Mixpanel", "Lcom/segment/analytics/" to "Segment", "Lcom/onesignal/" to "OneSignal",
        "Lcom/braze/" to "Braze", "Lcom/appboy/" to "Braze", "Lcom/clevertap/" to "CleverTap",
        "Lcom/kochava/" to "Kochava", "Lcom/singular/sdk/" to "Singular", "Lcom/mopub/" to "MoPub",
        "Lcom/flurry/" to "Flurry", "Lcom/yandex/metrica/" to "AppMetrica", "Lcom/huawei/hms/ads/" to "Huawei Ads",
        "Lio/sentry/" to "Sentry", "Lcom/bugsnag/" to "Bugsnag", "Lcom/newrelic/" to "New Relic",
        "Lcom/microsoft/appcenter/" to "App Center", "Lcom/smartlook/" to "Smartlook", "Lcom/uxcam/" to "UXCam",
        "Lcom/instabug/" to "Instabug", "Lcom/criteo/" to "Criteo", "Lcom/startapp/" to "Start.io",
        "Lcom/fyber/" to "Fyber", "Lcom/moloco/sdk/" to "Moloco", "Lcom/tenjin/" to "Tenjin", "Lcom/batch/android/" to "Batch"
    )

    private fun trackers(ctx: Context, t: Task): JSONObject {
        val pm = ctx.packageManager
        val apps = Sys.launchable(ctx).filter { !Sys.isSystem(it) }
        val prefixes = TRACKERS.map { it.first.toByteArray() }
        val out = JSONArray()
        val byName = HashMap<String, Int>()
        for ((i, ai) in apps.withIndex()) {
            if (t.cancel) break
            val label = ai.loadLabel(pm).toString()
            t.phase = label
            t.progress = i.toDouble() / maxOf(1, apps.size)
            val found = BooleanArray(prefixes.size)
            try {
                ZipFile(ai.sourceDir).use { zf ->
                    val en = zf.entries()
                    while (en.hasMoreElements() && !t.cancel) {
                        val e = en.nextElement()
                        if (!e.name.matches(Regex("classes\\d*\\.dex")) || e.size > 96 * MB) continue
                        val bytes = zf.getInputStream(e).use { it.readBytes() }
                        scanDex(bytes, prefixes, found)
                    }
                }
            } catch (_: Exception) {}
            val names = TRACKERS.indices.filter { found[it] }.map { TRACKERS[it].second }.distinct()
            names.forEach { byName[it] = (byName[it] ?: 0) + 1 }
            if (names.isNotEmpty()) out.put(JSONObject().put("pkg", ai.packageName).put("label", label).put("trackers", JSONArray(names)))
            synchronized(t) { t.data.put("done", i + 1).put("total", apps.size).put("withTrackers", out.length()) }
        }
        val top = JSONArray()
        for ((name, n) in byName.entries.sortedByDescending { it.value }) top.put(JSONObject().put("name", name).put("apps", n))
        return JSONObject().put("scanned", apps.size).put("apps", out).put("top", top)
    }

    private fun u32(b: ByteArray, o: Int): Int =
        (b[o].toInt() and 0xff) or ((b[o + 1].toInt() and 0xff) shl 8) or ((b[o + 2].toInt() and 0xff) shl 16) or ((b[o + 3].toInt() and 0xff) shl 24)

    /** Lê a tabela de tipos do .dex e marca os prefixos de classe encontrados. */
    private fun scanDex(b: ByteArray, prefixes: List<ByteArray>, found: BooleanArray) {
        if (b.size < 0x70 || b[0] != 'd'.code.toByte() || b[1] != 'e'.code.toByte() || b[2] != 'x'.code.toByte()) return
        val strSize = u32(b, 0x38)
        val strOff = u32(b, 0x3C)
        val typeSize = u32(b, 0x40)
        val typeOff = u32(b, 0x44)
        if (strOff <= 0 || typeOff <= 0 || typeSize <= 0) return
        for (i in 0 until typeSize) {
            val to = typeOff + i * 4
            if (to < 0 || to + 4 > b.size) break
            val si = u32(b, to)
            if (si < 0 || si >= strSize) continue
            val so = strOff + si * 4
            if (so < 0 || so + 4 > b.size) continue
            var p = u32(b, so)
            if (p <= 0 || p >= b.size) continue
            var k = 0
            while (p < b.size && (b[p].toInt() and 0x80) != 0 && k < 5) { p++; k++ }
            p++
            if (p >= b.size || b[p] != 'L'.code.toByte()) continue
            for (j in prefixes.indices) {
                if (found[j]) continue
                val pre = prefixes[j]
                if (p + pre.size > b.size) continue
                var match = true
                for (q in pre.indices) if (b[p + q] != pre[q]) { match = false; break }
                if (match) found[j] = true
            }
        }
    }

    // ---------------- backup de APK ----------------

    @Suppress("DEPRECATION")
    private fun apkBackup(ctx: Context, t: Task, pkg: String): JSONObject {
        val pm = ctx.packageManager
        val ai = pm.getApplicationInfo(pkg, 0)
        val pi = pm.getPackageInfo(pkg, 0)
        val label = ai.loadLabel(pm).toString().replace(Regex("[^\\p{L}\\p{N} ._-]"), "").trim().ifEmpty { pkg }
        val ver = (pi.versionName ?: "").replace(Regex("[^\\p{L}\\p{N} ._-]"), "")
        val splits = ai.splitSourceDirs?.toList() ?: emptyList()
        val files = listOf(ai.sourceDir) + splits
        val total = files.sumOf { File(it).length() }
        val name = (label + (if (ver.isNotEmpty()) " $ver" else "")) + if (splits.isEmpty()) ".apk" else ".apks"
        var copied = 0L
        fun copy(src: File, out: OutputStream) {
            val buf = ByteArray(1 shl 20)
            FileInputStream(src).use { inp ->
                while (true) {
                    val n = inp.read(buf)
                    if (n <= 0) break
                    out.write(buf, 0, n)
                    copied += n
                    t.progress = copied.toDouble() / maxOf(1L, total)
                }
            }
        }
        t.phase = name
        var uri: Uri? = null
        val out: OutputStream = if (Build.VERSION.SDK_INT >= 29) {
            val v = ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                put(MediaStore.MediaColumns.MIME_TYPE, if (splits.isEmpty()) "application/vnd.android.package-archive" else "application/zip")
                put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Orbit")
            }
            uri = ctx.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v) ?: throw IllegalStateException("Não deu para criar o arquivo em Downloads")
            ctx.contentResolver.openOutputStream(uri!!) ?: throw IllegalStateException("Não deu para gravar em Downloads")
        } else {
            val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "Orbit")
            dir.mkdirs()
            FileOutputStream(File(dir, name))
        }
        out.use { o ->
            if (splits.isEmpty()) copy(File(ai.sourceDir), o)
            else ZipOutputStream(o).use { z ->
                for (f in files) { z.putNextEntry(ZipEntry(File(f).name)); copy(File(f), z); z.closeEntry() }
                z.finish()
            }
        }
        return JSONObject().put("path", "Download/Orbit/$name").put("bytes", total).put("splits", splits.size).put("uri", uri?.toString() ?: JSONObject.NULL)
    }

    // ---------------- microfone ----------------

    private fun mic(ctx: Context, t: Task): JSONObject {
        if (!Sys.hasMic(ctx)) throw SecurityException("Permissão de microfone negada")
        val rate = 44100
        val minBuf = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val rec = AudioRecord(MediaRecorder.AudioSource.MIC, rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(minBuf, rate))
        if (rec.state != AudioRecord.STATE_INITIALIZED) { rec.release(); throw IllegalStateException("Microfone ocupado por outro app") }
        val total = rate * 3
        val pcm = ShortArray(total)
        var n = 0
        val levels = JSONArray()
        val dbs = ArrayList<Double>()
        var peak = 0
        var clip = 0
        t.phase = "gravando"
        rec.startRecording()
        try {
            val chunk = rate / 20
            while (n < total && !t.cancel) {
                val r = rec.read(pcm, n, minOf(chunk, total - n))
                if (r <= 0) break
                var sum = 0.0
                for (i in n until n + r) {
                    val v = abs(pcm[i].toInt())
                    sum += v.toDouble() * v
                    if (v > peak) peak = v
                    if (v >= 32700) clip++
                }
                val rms = sqrt(sum / r)
                val db = if (rms > 0) 20 * log10(rms / 32768.0) else -90.0
                dbs.add(db)
                synchronized(t) { levels.put(Math.round(db * 10) / 10.0); t.data.put("levels", levels) }
                n += r
                t.progress = 0.5 * n / total
            }
        } finally {
            try { rec.stop() } catch (_: Exception) {}
            rec.release()
        }
        val sorted = dbs.sorted()
        val noise = if (sorted.isNotEmpty()) sorted[sorted.size / 10] else -90.0
        val peakDb = if (peak > 0) 20 * log10(peak / 32768.0) else -90.0
        if (n > 0 && !t.cancel) {
            t.phase = "tocando"
            val track = AudioTrack.Builder()
                .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                .setAudioFormat(AudioFormat.Builder().setSampleRate(rate).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                .setBufferSizeInBytes(n * 2)
                .setTransferMode(AudioTrack.MODE_STATIC)
                .build()
            try {
                track.write(pcm, 0, n)
                track.play()
                val ms = n * 1000L / rate
                var waited = 0L
                while (waited < ms + 200 && !t.cancel) { Thread.sleep(100); waited += 100; t.progress = 0.5 + 0.5 * waited / (ms + 200) }
                track.stop()
            } finally { track.release() }
        }
        return JSONObject().put("peakDb", peakDb).put("avgDb", if (dbs.isNotEmpty()) dbs.average() else -90.0)
            .put("noiseDb", noise).put("clipped", clip).put("seconds", n.toDouble() / rate)
    }

    // ---------------- relatório térmico (PDF) ----------------

    private fun thermalPdf(ctx: Context, t: Task): JSONObject {
        val now = System.currentTimeMillis()
        val since = now - 24 * 3_600_000L
        t.phase = "lendo histórico"
        val s = History.read(ctx, since)
        val doc = PdfDocument()
        val page = doc.startPage(PdfDocument.PageInfo.Builder(595, 842, 1).create())
        val c = page.canvas
        val ink = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(20, 28, 22); textSize = 11f }
        val mut = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(110, 125, 115); textSize = 9.5f }
        val title = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(10, 18, 12); textSize = 20f; isFakeBoldText = true }
        val green = Color.rgb(34, 197, 83)
        c.drawRect(0f, 0f, 595f, 6f, Paint().apply { color = green })
        c.drawText("Orbit Optimizer — relatório térmico (24 h)", 40f, 50f, title)
        val df = SimpleDateFormat("dd/MM/yyyy HH:mm", Locale("pt", "BR"))
        c.drawText(Build.MANUFACTURER + " " + Build.MODEL + " · Android " + Build.VERSION.RELEASE + " · gerado em " + df.format(Date(now)), 40f, 68f, mut)

        val bat = ArrayList<Pair<Long, Double>>()
        val cpu = ArrayList<Pair<Long, Double>>()
        for (i in 0 until s.length()) {
            val a = s.optJSONArray(i) ?: continue
            val ts = a.optLong(0)
            val b = a.optDouble(2)
            val ct = a.optDouble(6)
            if (!b.isNaN()) bat.add(ts to b)
            if (!ct.isNaN()) cpu.add(ts to ct)
        }
        // gráfico
        val gx = 40f; val gy = 95f; val gw = 515f; val gh = 230f
        val frame = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(215, 222, 217); style = Paint.Style.STROKE; strokeWidth = 1f }
        c.drawRect(gx, gy, gx + gw, gy + gh, frame)
        val all = (bat + cpu).map { it.second }
        val lo = (all.minOrNull() ?: 20.0).coerceAtMost(25.0) - 2
        val hi = (all.maxOrNull() ?: 45.0).coerceAtLeast(45.0) + 2
        for (k in 0..4) {
            val v = lo + (hi - lo) * k / 4
            val y = gy + gh - ((v - lo) / (hi - lo) * gh).toFloat()
            c.drawLine(gx, y, gx + gw, y, frame)
            c.drawText(String.format(Locale.US, "%.0f °C", v), gx + gw + 4, y + 3, mut)
        }
        fun plot(pts: List<Pair<Long, Double>>, col: Int) {
            if (pts.size < 2) return
            val p = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = col; style = Paint.Style.STROKE; strokeWidth = 2f }
            val path = Path()
            pts.forEachIndexed { i, (ts, v) ->
                val x = gx + ((ts - since).toFloat() / (now - since) * gw)
                val y = gy + gh - ((v - lo) / (hi - lo) * gh).toFloat()
                if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
            }
            c.drawPath(path, p)
        }
        plot(bat, green)
        plot(cpu, Color.rgb(230, 120, 60))
        c.drawText("— bateria", gx, gy + gh + 16, Paint(ink).apply { color = green })
        c.drawText("— CPU (quando o aparelho deixa ler)", gx + 80, gy + gh + 16, Paint(ink).apply { color = Color.rgb(230, 120, 60) })
        c.drawText("24 h atrás", gx, gy + gh + 30, mut)
        c.drawText("agora", gx + gw - 26, gy + gh + 30, mut)

        var y = gy + gh + 60
        fun line(k: String, v: String) { c.drawText(k, 40f, y, mut); c.drawText(v, 220f, y, ink); y += 17 }
        if (bat.isEmpty()) line("Amostras", "nenhuma nas últimas 24 h (ligue o Histórico na tela Automação)")
        else {
            val bv = bat.map { it.second }
            line("Amostras", bat.size.toString())
            line("Bateria: mínima", Sys.fmtC(bv.minOrNull()!!.toFloat()) + " °C")
            line("Bateria: média", Sys.fmtC(bv.average().toFloat()) + " °C")
            line("Bateria: máxima", Sys.fmtC(bv.maxOrNull()!!.toFloat()) + " °C")
            if (cpu.isNotEmpty()) line("CPU: máxima", Sys.fmtC(cpu.maxOf { it.second }.toFloat()) + " °C")
            line("Acima de 40 °C", (bv.count { it >= 40.0 } * 100 / bv.size).toString() + "% das amostras")
        }
        val b = Sys.bat(ctx)
        line("Agora", (b.tempC?.let { Sys.fmtC(it) + " °C" } ?: "—") + " · bateria " + b.level + "%")
        Sys.thermalStatus(ctx)?.let { line("Estado térmico do sistema", listOf("normal", "leve", "moderado", "alto", "severo", "crítico", "desligamento").getOrElse(it) { "—" }) }

        y += 10
        c.drawText("Sessões de jogo (monitor)", 40f, y, Paint(ink).apply { isFakeBoldText = true; textSize = 12f }); y += 18
        val sess = OrbitPrefs.arr(ctx, "sessions")
        var shown = 0
        for (i in sess.length() - 1 downTo 0) {
            if (shown >= 8 || y > 800) break
            val o = sess.optJSONObject(i) ?: continue
            if (o.optLong("start") < since) continue
            line(o.optString("label"), (o.optLong("dur") / 60000).toString() + " min · máx " +
                (if (o.has("tempMax")) Sys.fmtC(o.optDouble("tempMax").toFloat()) + " °C" else "—") +
                (if (o.has("fpsAvg")) " · média " + Math.round(o.optDouble("fpsAvg")) + " FPS" else ""))
            shown++
        }
        if (shown == 0) line("—", "nenhuma sessão nas últimas 24 h")
        doc.finishPage(page)

        t.phase = "salvando"
        val name = "Orbit relatorio termico " + SimpleDateFormat("yyyy-MM-dd HH-mm", Locale.US).format(Date(now)) + ".pdf"
        var uri: Uri? = null
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                val v = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, name)
                    put(MediaStore.MediaColumns.MIME_TYPE, "application/pdf")
                    put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                }
                uri = ctx.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v) ?: throw IllegalStateException("Downloads indisponível")
                ctx.contentResolver.openOutputStream(uri!!)?.use { doc.writeTo(it) } ?: throw IllegalStateException("Downloads indisponível")
            } else {
                @Suppress("DEPRECATION")
                val dir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS)
                dir.mkdirs()
                FileOutputStream(File(dir, name)).use { doc.writeTo(it) }
            }
        } finally { doc.close() }
        return JSONObject().put("path", "Download/$name").put("uri", uri?.toString() ?: JSONObject.NULL).put("samples", bat.size)
    }

    // ---------------- cache pelo sistema (Android 8–10) ----------------

    /**
     * Pede ao Android espaço igual ao "alocável": o sistema apaga cache de apps
     * acima da reserva dele para atender. Mede o espaço livre antes e depois.
     */
    private fun allocClear(ctx: Context, t: Task): JSONObject {
        if (Build.VERSION.SDK_INT < 26) throw UnsupportedOperationException("Precisa de Android 8 ou mais novo")
        val sm = ctx.getSystemService(StorageManager::class.java)
        val uuid = sm.getUuidForPath(ctx.filesDir)
        val before = Sys.storage()[0]
        val alloc = sm.getAllocatableBytes(uuid)
        val usable = ctx.filesDir.usableSpace
        val reclaim = maxOf(0L, alloc - usable)
        t.phase = "pedindo ao sistema"
        if (reclaim > 0) sm.allocateBytes(uuid, alloc)
        Thread.sleep(800)
        val after = Sys.storage()[0]
        return JSONObject().put("reclaimable", reclaim).put("measured", maxOf(0L, after - before))
    }
}
