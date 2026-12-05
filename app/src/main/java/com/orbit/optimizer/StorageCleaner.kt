package com.orbit.optimizer

import android.app.usage.StorageStatsManager
import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.media.MediaScannerConnection
import android.os.Build
import android.os.Environment
import android.os.Process
import android.os.storage.StorageManager
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.RandomAccessFile
import java.security.MessageDigest
import java.util.Locale

/**
 * Limpeza de armazenamento: varre o armazenamento compartilhado (e o cartão SD)
 * e separa o que pode ser apagado em categorias. Nada é apagado na varredura;
 * a limpeza só apaga o que o usuário marcou e confere se o arquivo ainda é o
 * mesmo (tamanho e data) antes de apagar.
 *
 * Categorias marcadas por padrão (seguras): logs e temporários, miniaturas,
 * cache de apps na pasta Android (Android 7–10), instaladores de apps já
 * instalados e pastas vazias. As outras ficam para o usuário revisar.
 */
object StorageCleaner {

    private const val MB = 1024L * 1024L
    private const val HOUR = 3_600_000L
    private const val DAY = 86_400_000L
    private const val DUP_MIN = 256L * 1024L
    private const val PART = 64L * 1024L
    private const val MAX_ITEMS = 200_000

    /** Ordem na tela e se a categoria vem marcada. */
    val ORDER = listOf("junk", "thumbs", "cache", "apkold", "empty", "trash", "apk", "dupmedia", "dup", "old", "large")
    private val DEFAULT_ON = setOf("junk", "thumbs", "cache", "apkold", "empty")

    private val JUNK_EXT = setOf("tmp", "temp", "log", "dmp", "chk", "gid")
    private val PARTIAL_EXT = setOf("crdownload", "part", "partial", "opdownload", "download")
    private val JUNK_NAMES = setOf("thumbs.db", ".ds_store", "desktop.ini")
    private val JUNK_DIRS = setOf("cache", ".cache", "caches", "temp", ".temp", "tmp", ".tmp", "log", "logs", ".logs")
    private val APK_EXT = setOf("apk", "apks", "xapk", "apkm")
    private val MEDIA_EXT = setOf(
        "jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "bmp", "mp4", "mkv", "mov", "3gp", "webm", "avi",
        "mp3", "m4a", "aac", "ogg", "opus", "wav", "flac", "amr"
    )
    private val STANDARD_TOP = setOf(
        "dcim", "pictures", "movies", "music", "download", "documents", "podcasts", "ringtones",
        "alarms", "notifications", "recordings", "audiobooks"
    )

    class Item(
        val path: String, val size: Long, val mtime: Long, val pre: Boolean,
        val group: Int = -1, val keep: Boolean = false, val note: String? = null, val isDir: Boolean = false
    )

    class Cat(val key: String, val def: Boolean) {
        val items = ArrayList<Item>()
        var bytes = 0L
        fun add(i: Item) { items.add(i); if (!i.keep) bytes += i.size }
    }

    /** Uma varredura (a da tela ou a rápida das automações). */
    class Scan(private val ctx: Context, private val quick: Boolean) {
        @Volatile var state = "run"
        @Volatile var phase = "walk"
        @Volatile var scanned = 0L
        @Volatile var dirNow = ""
        @Volatile var found = 0L
        @Volatile var hashDone = 0L
        @Volatile var hashTotal = 0L
        @Volatile var cancel = false
        @Volatile var partialHash = false
        @Volatile var error: String? = null
        val started = System.currentTimeMillis()
        @Volatile var finished = 0L
        val cats = LinkedHashMap<String, Cat>()
        var roots: List<File> = emptyList()
        var appCache: JSONObject? = null

        private val pm: PackageManager = ctx.packageManager
        private val now = System.currentTimeMillis()
        private val bySize = HashMap<Long, MutableList<Item>>()
        private val oldCand = ArrayList<Item>()
        private val largeCand = ArrayList<Item>()
        private val emptyDirs = ArrayList<String>()
        private var count = 0

        fun run() {
            try {
                roots = StorageCleaner.findRoots(ctx)
                if (!quick) appCaches()
                phase = "walk"
                scanExternalCaches()
                for (r in roots) { if (cancel) break; walk(r, 0, inThumbs = false, inJunk = false) }
                if (!quick && !cancel) findDuplicates()
                if (!quick) {
                    val dupPaths = HashSet<String>()
                    for (k in listOf("dup", "dupmedia")) cats[k]?.items?.forEach { if (!it.keep) dupPaths.add(it.path) }
                    for (it in oldCand) if (it.path !in dupPaths) add("old", it)
                    for (it in largeCand) if (it.path !in dupPaths) add("large", it)
                }
                val emptySet = emptyDirs.toHashSet()
                for (p in emptyDirs) {
                    val parent = File(p).parent
                    if (parent != null && parent in emptySet) continue
                    add("empty", Item(p, 0L, 0L, true, isDir = true))
                }
                sortAll()
                state = if (cancel) "cancel" else "done"
            } catch (e: Throwable) {
                error = e.javaClass.simpleName + (e.message?.let { ": $it" } ?: "")
                state = "error"
            } finally {
                finished = System.currentTimeMillis()
            }
        }

        private fun add(key: String, item: Item) {
            if (count >= MAX_ITEMS) return
            count++
            cats.getOrPut(key) { Cat(key, key in DEFAULT_ON) }.add(item)
            if (!item.keep) found += item.size
        }

        private fun sortAll() {
            for ((k, c) in cats) {
                if (k.startsWith("dup")) {
                    val gBytes = HashMap<Int, Long>()
                    for (it in c.items) gBytes[it.group] = (gBytes[it.group] ?: 0L) + it.size
                    c.items.sortWith(
                        compareByDescending<Item> { gBytes[it.group] ?: 0L }
                            .thenBy { it.group }
                            .thenBy { if (it.keep) 0 else 1 }
                    )
                } else c.items.sortByDescending { it.size }
            }
        }

        // ---------- caminhada pelas pastas ----------

        private fun walk(dir: File, depth: Int, inThumbs: Boolean, inJunk: Boolean): Boolean {
            if (cancel) return true
            val list = try { dir.listFiles() } catch (_: Exception) { null } ?: return true
            dirNow = dir.path
            var hasContent = false
            for (f in list) {
                if (cancel) return true
                val isDir = try { f.isDirectory } catch (_: Exception) { false }
                if (isDir) {
                    if (depth >= 32 || skip(f) || isLink(f)) { hasContent = true; continue }
                    val nl = f.name.lowercase(Locale.ROOT)
                    val sub = walk(f, depth + 1, inThumbs || nl == ".thumbnails", inJunk || nl in JUNK_DIRS)
                    if (sub) hasContent = true
                    else if (canRemoveEmpty(f)) emptyDirs.add(f.path)
                    else hasContent = true
                } else {
                    hasContent = true
                    scanned++
                    try { classify(f, inThumbs, inJunk) } catch (_: Exception) {}
                }
            }
            return hasContent
        }

        private fun skip(f: File): Boolean {
            val p = f.path
            for (r in roots) {
                val b = r.path
                if (p == "$b/Android/data" || p == "$b/Android/obb" || p == "$b/.android_secure" || p == "$b/LOST.DIR") return true
            }
            return false
        }

        private fun isLink(f: File): Boolean = try {
            if (Build.VERSION.SDK_INT >= 26) java.nio.file.Files.isSymbolicLink(f.toPath())
            else f.canonicalPath != File(f.parentFile?.canonicalPath ?: "", f.name).path
        } catch (_: Exception) { true }

        private fun canRemoveEmpty(f: File): Boolean {
            val parent = f.parentFile ?: return false
            for (r in roots) {
                if (r.path == parent.path || r.path == f.path) return false // pastas de 1º nível ficam
                if (f.path.startsWith(r.path + "/Android/")) return false
                if (parent.parentFile?.path == r.path && parent.name.lowercase(Locale.ROOT) in STANDARD_TOP) return false // DCIM/Camera etc.
            }
            return true
        }

        private fun inDownloads(path: String): Boolean =
            roots.any { path.startsWith(it.path + "/Download/") || path.startsWith(it.path + "/Downloads/") }

        private fun classify(f: File, inThumbs: Boolean, inJunk: Boolean) {
            val lower = f.name.lowercase(Locale.ROOT)
            val ext = lower.substringAfterLast('.', "")
            val size = f.length()
            val mt = f.lastModified()
            val age = now - mt
            when {
                inThumbs -> add("thumbs", Item(f.path, size, mt, true))
                lower.startsWith(".trashed-") -> add("trash", Item(f.path, size, mt, true, note = "na lixeira da galeria"))
                (inJunk || ext in JUNK_EXT || lower in JUNK_NAMES) && age > HOUR -> add("junk", Item(f.path, size, mt, true))
                ext in PARTIAL_EXT && age > DAY -> add("junk", Item(f.path, size, mt, true, note = "download incompleto"))
                ext in APK_EXT -> addApk(f, size, mt, ext)
                quick -> {}
                else -> {
                    if (size >= DUP_MIN) bySize.getOrPut(size) { ArrayList(2) }.add(Item(f.path, size, mt, true))
                    if (age > 60 * DAY && inDownloads(f.path)) oldCand.add(Item(f.path, size, mt, true, note = "${age / DAY} dias"))
                    else if (size >= 100 * MB) largeCand.add(Item(f.path, size, mt, true))
                }
            }
        }

        @Suppress("DEPRECATION")
        private fun versionOf(pi: PackageInfo): Long =
            if (Build.VERSION.SDK_INT >= 28) pi.longVersionCode else pi.versionCode.toLong()

        @Suppress("DEPRECATION")
        private fun addApk(f: File, size: Long, mt: Long, ext: String) {
            var note: String? = null
            var installed = false
            if (ext == "apk") {
                val info = try { pm.getPackageArchiveInfo(f.path, 0) } catch (_: Exception) { null }
                if (info != null) {
                    val ai = info.applicationInfo
                    val label = if (ai == null) info.packageName else try {
                        ai.sourceDir = f.path
                        ai.publicSourceDir = f.path
                        ai.loadLabel(pm).toString()
                    } catch (_: Exception) { info.packageName }
                    val inst = try { pm.getPackageInfo(info.packageName, 0) } catch (_: Exception) { null }
                    installed = inst != null && versionOf(inst) >= versionOf(info)
                    note = label + " · " + when {
                        installed -> "já instalado"
                        inst != null -> "versão mais nova que a instalada"
                        else -> "não instalado"
                    }
                }
            }
            add(if (installed) "apkold" else "apk", Item(f.path, size, mt, true, note = note))
        }

        /** Android 7–10: cache dos apps na pasta Android/data/<app>/cache. */
        @Suppress("DEPRECATION")
        private fun scanExternalCaches() {
            if (Build.VERSION.SDK_INT >= 30) return
            val base = File(Environment.getExternalStorageDirectory(), "Android/data")
            val dirs = base.listFiles() ?: return
            for (d in dirs) {
                if (cancel) return
                if (d.name == ctx.packageName) continue
                val c = File(d, "cache")
                if (!c.isDirectory) continue
                dirNow = c.path
                val s = Sys.dirSize(c)
                if (s > 0) add("cache", Item(c.path, s, c.lastModified(), true, note = Sys.label(ctx, d.name), isDir = true))
            }
        }

        // ---------- duplicados ----------

        private fun findDuplicates() {
            phase = "hash"
            val groups = bySize.values.filter { it.size >= 2 }.sortedByDescending { it[0].size * it.size }
            hashTotal = groups.sumOf { g -> g.sumOf { minOf(it.size, 2 * PART) } }
            hashDone = 0L
            val budget = 6L * 1024 * MB
            var spent = 0L
            var gid = 0
            for (g in groups) {
                if (cancel) return
                val byPart = HashMap<String, MutableList<Item>>()
                for (it in g) {
                    dirNow = it.path
                    val h = partialHash(File(it.path))
                    hashDone += minOf(it.size, 2 * PART)
                    if (h != null) byPart.getOrPut(h) { ArrayList() }.add(it)
                }
                for (pg in byPart.values) {
                    if (pg.size < 2 || cancel) continue
                    val cost = pg[0].size * pg.size
                    if (spent + cost > budget) { partialHash = true; continue }
                    val byFull = HashMap<String, MutableList<Item>>()
                    for (it in pg) {
                        dirNow = it.path
                        val h = fullHash(File(it.path)) ?: continue
                        spent += it.size
                        byFull.getOrPut(h) { ArrayList() }.add(it)
                    }
                    for (fgList in byFull.values) {
                        if (fgList.size < 2) continue
                        val keeper = fgList.sortedWith(
                            compareBy<Item>({ if (it.path.contains("/DCIM/")) 0 else 1 }, { it.mtime }, { it.path.length })
                        ).first()
                        gid++
                        val media = fgList[0].path.substringAfterLast('.', "").lowercase(Locale.ROOT) in MEDIA_EXT
                        val key = if (media) "dupmedia" else "dup"
                        for (it in fgList) {
                            val isKeeper = it === keeper
                            add(key, Item(it.path, it.size, it.mtime, !isKeeper, gid, isKeeper, if (isKeeper) "original (fica)" else "cópia"))
                        }
                    }
                }
            }
        }

        private fun partialHash(f: File): String? = try {
            val md = MessageDigest.getInstance("MD5")
            val buf = ByteArray(PART.toInt())
            RandomAccessFile(f, "r").use { raf ->
                val len = raf.length()
                val first = minOf(PART, len).toInt()
                raf.readFully(buf, 0, first)
                md.update(buf, 0, first)
                if (len > 2 * PART) {
                    raf.seek(len - PART)
                    raf.readFully(buf, 0, PART.toInt())
                    md.update(buf, 0, PART.toInt())
                }
                md.update(len.toString().toByteArray())
            }
            StorageCleaner.hex(md.digest())
        } catch (_: Exception) { null }

        private fun fullHash(f: File): String? = try {
            val md = MessageDigest.getInstance("MD5")
            val buf = ByteArray(1 shl 20)
            FileInputStream(f).use { inp ->
                while (!cancel) {
                    val n = inp.read(buf)
                    if (n <= 0) break
                    md.update(buf, 0, n)
                }
            }
            if (cancel) null else StorageCleaner.hex(md.digest())
        } catch (_: Exception) { null }

        // ---------- cache dos apps (Acesso ao uso) ----------

        private fun appCaches() {
            if (Build.VERSION.SDK_INT < 26) { appCache = JSONObject().put("supported", false); return }
            if (!Sys.hasUsage(ctx)) { appCache = JSONObject().put("supported", true).put("usage", false); return }
            phase = "apps"
            val ssm = ctx.getSystemService(StorageStatsManager::class.java)
            val user = Process.myUserHandle()
            var total = 0L
            val list = ArrayList<Triple<String, String, Long>>()
            for (ai in Sys.installed(ctx)) {
                if (cancel) return
                dirNow = ai.packageName
                try {
                    val st = ssm.queryStatsForPackage(ai.storageUuid, ai.packageName, user)
                    total += st.cacheBytes
                    if (st.cacheBytes > 0) list.add(Triple(ai.packageName, ai.loadLabel(pm).toString(), st.cacheBytes))
                } catch (_: Exception) {}
            }
            val arr = JSONArray()
            for (t in list.sortedByDescending { it.third }.take(60)) {
                arr.put(JSONObject().put("pkg", t.first).put("label", t.second).put("cache", t.third))
            }
            appCache = JSONObject().put("supported", true).put("usage", true).put("total", total).put("apps", arr).put("count", list.size)
        }

        // ---------- regras de segurança para apagar ----------

        fun inside(f: File): Boolean = roots.any { f.path.startsWith(it.path + "/") }
        fun isRoot(f: File): Boolean = roots.any { it.path == f.path }
    }

    // ================= estado da tela =================

    @Volatile var current: Scan? = null
        private set

    class CleanJob {
        @Volatile var state = "run"
        @Volatile var done = 0
        @Volatile var total = 0
        @Volatile var result: JSONObject? = null
    }

    @Volatile var cleaning: CleanJob? = null
        private set

    fun start(ctx: Context): Boolean {
        if (current?.state == "run" || cleaning?.state == "run") return false
        val s = Scan(ctx.applicationContext, quick = false)
        current = s
        cleaning = null
        Thread(null, { s.run() }, "orbit-scan", 8L shl 20).start()
        return true
    }

    fun cancel() { current?.cancel = true }

    fun status(): JSONObject {
        val s = current ?: return JSONObject().put("state", "idle")
        val o = JSONObject()
            .put("state", s.state).put("phase", s.phase)
            .put("scanned", s.scanned).put("found", s.found)
            .put("dir", shortPath(s, s.dirNow))
            .put("ms", (if (s.finished > 0) s.finished else System.currentTimeMillis()) - s.started)
            .put("hashDone", s.hashDone).put("hashTotal", s.hashTotal)
        s.error?.let { o.put("error", it) }
        cleaning?.let { c ->
            o.put("clean", JSONObject().put("state", c.state).put("done", c.done).put("total", c.total).put("result", c.result ?: JSONObject.NULL))
        }
        return o
    }

    private fun shortPath(s: Scan, p: String): String {
        for (r in s.roots) if (p.startsWith(r.path)) return p.removePrefix(r.path).trimStart('/').ifEmpty { "/" }
        return p
    }

    fun results(limit: Int = 400): JSONObject {
        val s = current ?: return JSONObject().put("state", "idle")
        val o = JSONObject().put("state", s.state).put("ms", s.finished - s.started).put("scanned", s.scanned).put("partialHash", s.partialHash)
        var total = 0L
        var def = 0L
        val arr = JSONArray()
        for (key in ORDER) {
            val c = s.cats[key] ?: continue
            if (c.items.isEmpty()) continue
            total += c.bytes
            if (c.def) for (it in c.items) if (it.pre && !it.keep) def += it.size
            val items = JSONArray()
            for ((i, it) in c.items.withIndex()) {
                if (i >= limit) break
                val f = File(it.path)
                items.put(JSONObject()
                    .put("i", i).put("name", f.name).put("dir", shortPath(s, f.parent ?: ""))
                    .put("size", it.size).put("mt", it.mtime).put("pre", it.pre).put("keep", it.keep)
                    .put("g", it.group).put("note", it.note ?: JSONObject.NULL).put("isDir", it.isDir))
            }
            arr.put(JSONObject().put("key", key).put("n", c.items.size).put("bytes", c.bytes).put("def", c.def)
                .put("items", items).put("more", maxOf(0, c.items.size - limit)))
        }
        o.put("cats", arr).put("total", total).put("defBytes", def)
        s.appCache?.let { o.put("appCache", it) }
        o.put("roots", JSONArray(s.roots.map { it.path }))
        return o
    }

    /**
     * Apaga o que foi marcado. [selJson] = {"junk":"all","apk":[0,3]}
     * "all" = todos os itens da categoria que podem sair (nunca o original de um duplicado).
     */
    fun clean(ctx: Context, selJson: String): Boolean {
        val scan = current ?: return false
        if (scan.state != "done" || cleaning?.state == "run") return false
        val sel = try { JSONObject(selJson) } catch (_: Exception) { return false }
        val job = CleanJob()
        cleaning = job
        val app = ctx.applicationContext
        Thread({
            try { job.result = doClean(app, scan, sel, job) }
            catch (e: Exception) { job.result = JSONObject().put("error", e.javaClass.simpleName) }
            job.state = "done"
            scan.state = "cleaned"
        }, "orbit-clean").start()
        return true
    }

    private fun doClean(ctx: Context, scan: Scan, sel: JSONObject, job: CleanJob): JSONObject {
        val before = Sys.storage()[0]
        val todo = ArrayList<Pair<String, Item>>()
        val keys = sel.keys()
        while (keys.hasNext()) {
            val key = keys.next()
            val c = scan.cats[key] ?: continue
            val v = sel.opt(key)
            val idx: List<Int> = when (v) {
                is String -> if (v == "all") c.items.indices.filter { c.items[it].pre } else emptyList()
                is JSONArray -> (0 until v.length()).map { v.optInt(it, -1) }.filter { it in c.items.indices }
                else -> emptyList()
            }
            for (i in idx) { val it = c.items[i]; if (!it.keep) todo.add(key to it) }
        }
        job.total = todo.size
        var ok = 0
        var fail = 0
        var bytes = 0L
        val media = ArrayList<String>()
        for ((key, it) in todo) {
            val r = deleteItem(scan, key, it)
            if (r >= 0) {
                ok++; bytes += r
                if (Build.VERSION.SDK_INT < 30 && it.path.substringAfterLast('.', "").lowercase(Locale.ROOT) in MEDIA_EXT) media.add(it.path)
            } else fail++
            job.done++
        }
        if (media.isNotEmpty()) try { MediaScannerConnection.scanFile(ctx, media.toTypedArray(), null, null) } catch (_: Exception) {}
        try { Thread.sleep(400) } catch (_: InterruptedException) {}
        val after = Sys.storage()[0]
        val res = JSONObject().put("deleted", ok).put("failed", fail).put("bytes", bytes)
            .put("measured", maxOf(0L, after - before)).put("freeAfter", after).put("at", System.currentTimeMillis())
        OrbitPrefs.push(ctx, "clean.hist", JSONObject().put("at", System.currentTimeMillis()).put("bytes", bytes)
            .put("measured", maxOf(0L, after - before)).put("n", ok), 60)
        return res
    }

    /** Bytes liberados (≥ 0) ou -1 se não apagou (mudou desde a varredura, protegido ou erro). */
    private fun deleteItem(scan: Scan, key: String, it: Item): Long {
        val f = File(it.path)
        if (!scan.inside(f) || scan.isRoot(f)) return -1L
        return try {
            when (key) {
                "empty" -> if (f.isDirectory && !hasAnyFile(f, 0)) { if (f.deleteRecursively()) 0L else -1L } else -1L
                "cache" -> {
                    var s = 0L
                    f.listFiles()?.forEach { c -> val sz = Sys.dirSize(c); if (c.deleteRecursively()) s += sz }
                    s
                }
                else -> if (f.isFile && f.length() == it.size && f.lastModified() == it.mtime) { if (f.delete()) it.size else -1L } else -1L
            }
        } catch (_: Exception) { -1L }
    }

    private fun hasAnyFile(dir: File, depth: Int): Boolean {
        if (depth > 32) return true
        val list = dir.listFiles() ?: return true
        for (f in list) { if (f.isDirectory) { if (hasAnyFile(f, depth + 1)) return true } else return true }
        return false
    }

    /** Limpeza automática (rotina agendada / botão da notificação): só o que é seguro. */
    fun quickClean(ctx: Context): Long {
        if (!Sys.hasAllFiles(ctx)) return 0L
        if (current?.state == "run") return 0L
        val s = Scan(ctx.applicationContext, quick = true)
        s.run()
        if (s.state != "done") return 0L
        var bytes = 0L
        for (key in listOf("junk", "thumbs", "cache", "empty")) {
            val c = s.cats[key] ?: continue
            for (it in c.items) if (it.pre && !it.keep) { val r = deleteItem(s, key, it); if (r > 0) bytes += r }
        }
        if (bytes > 0) OrbitPrefs.push(ctx, "clean.hist", JSONObject().put("at", System.currentTimeMillis()).put("bytes", bytes).put("auto", true), 60)
        return bytes
    }

    @Suppress("DEPRECATION")
    private fun findRoots(ctx: Context): List<File> {
        val out = ArrayList<File>()
        val primary = Environment.getExternalStorageDirectory()
        if (primary.canRead()) out.add(primary)
        if (Build.VERSION.SDK_INT >= 30) {
            try {
                val sm = ctx.getSystemService(StorageManager::class.java)
                for (v in sm.storageVolumes) {
                    if (v.isPrimary) continue
                    val d = v.directory ?: continue
                    if (d.canRead() && out.none { it.path == d.path }) out.add(d)
                }
            } catch (_: Exception) {}
        }
        return out
    }

    private fun hex(b: ByteArray): String {
        val sb = StringBuilder(b.size * 2)
        for (x in b) sb.append(String.format(Locale.US, "%02x", x))
        return sb.toString()
    }

    fun history(ctx: Context): JSONArray = OrbitPrefs.arr(ctx, "clean.hist")
}
