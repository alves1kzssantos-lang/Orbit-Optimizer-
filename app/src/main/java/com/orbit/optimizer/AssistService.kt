package com.orbit.optimizer

import android.accessibilityservice.AccessibilityService
import android.app.usage.StorageStatsManager
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import android.provider.Settings
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import org.json.JSONArray
import org.json.JSONObject
import java.text.Normalizer
import java.util.Locale

/**
 * Orbit Assistente (Acessibilidade).
 *
 * No Android 14+ nenhum app pode fechar outros apps, e nenhum app pode limpar
 * o cache interno de outro app. O Assistente faz pelo usuário o que ele faria à
 * mão: abre a tela do app nas Configurações e toca em "Forçar parada" (Boost
 * profundo) ou em "Armazenamento" → "Limpar cache".
 *
 * Segurança: só age durante uma execução pedida pelo usuário, só em telas das
 * Configurações e só toca em botões cujo texto é exatamente "Forçar parada" /
 * "Limpar cache" (e no OK da confirmação). Nunca toca em "Limpar dados" ou
 * "Desinstalar". Se o usuário sair das Configurações, a execução para.
 */
class AssistService : AccessibilityService() {

    companion object {
        @Volatile var instance: AssistService? = null
            private set
        @Volatile private var run: Run? = null
        @Volatile private var last: JSONObject? = null

        private val PROTECT = setOf(
            "com.whatsapp", "com.whatsapp.w4b", "org.telegram.messenger", "org.thoughtcrime.securesms",
            "com.facebook.orca", "com.google.android.apps.messaging", "com.samsung.android.messaging", "com.android.mms",
            "com.google.android.dialer", "com.samsung.android.dialer", "com.android.dialer", "com.android.phone",
            "com.google.android.deskclock", "com.sec.android.app.clockpackage", "com.android.deskclock",
            "com.google.android.gm", "com.spotify.music", "com.google.android.apps.maps", "com.waze",
            "com.android.vending", "com.google.android.gms", "com.android.systemui", "com.android.settings"
        )

        fun connected(): Boolean = instance != null

        fun start(mode: String, pkgs: List<String>): Boolean {
            val s = instance ?: return false
            if (run?.done == false || pkgs.isEmpty()) return false
            s.h.post { s.begin(if (mode == "cache") "cache" else "stop", pkgs) }
            return true
        }

        /** Boost do bloco/widget/notificação: apps usados recentemente que não são protegidos. */
        fun startDefault(ctx: Context, mode: String): Boolean {
            if (instance == null) return false
            val list = candidates(ctx, mode)
            val pkgs = ArrayList<String>()
            for (i in 0 until list.length()) {
                val o = list.optJSONObject(i) ?: continue
                if (o.optBoolean("pre")) pkgs.add(o.optString("pkg"))
            }
            return start(mode, pkgs.take(25))
        }

        fun cancel() { run?.cancel = true }

        fun status(): JSONObject {
            val r = run ?: return JSONObject().put("state", "idle").put("last", last ?: JSONObject.NULL).put("connected", connected())
            return statusOf(r).put("connected", connected())
        }

        private fun statusOf(r: Run): JSONObject = JSONObject()
            .put("state", if (r.done) "done" else "run")
            .put("mode", r.mode).put("idx", r.idx.coerceAtLeast(0)).put("total", r.pkgs.size)
            .put("ok", r.ok).put("skipped", r.skipped).put("failed", r.failed)
            .put("cur", r.curLabel ?: JSONObject.NULL).put("reason", r.reason ?: JSONObject.NULL)
            .put("ms", (if (r.ended > 0) r.ended else SystemClock.elapsedRealtime()) - r.started)
            .put("memFreed", if (r.memAfter > 0) maxOf(0L, r.memAfter - r.memBefore) else JSONObject.NULL)
            .put("storageFreed", if (r.freeAfter > 0) maxOf(0L, r.freeAfter - r.freeBefore) else JSONObject.NULL)
            .put("log", r.log)

        /**
         * Lista para a tela: stop = apps usados nos últimos 3 dias; cache = apps com mais cache.
         * "pre" = vem marcado (não protegido).
         */
        @Suppress("DEPRECATION")
        fun candidates(ctx: Context, mode: String): JSONArray {
            val out = JSONArray()
            val pm = ctx.packageManager
            val skip = setOfNotNull(ctx.packageName, Sys.launcherPkg(ctx), Sys.keyboardPkg(ctx))
            val apps = Sys.launchable(ctx).filter { it.packageName !in skip }
            val usage = Sys.hasUsage(ctx)
            val now = System.currentTimeMillis()
            val lastUsed = HashMap<String, Long>()
            if (usage) try {
                val usm = ctx.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
                for ((pkg, st) in usm.queryAndAggregateUsageStats(now - 3 * 86_400_000L, now)) lastUsed[pkg] = st.lastTimeUsed
            } catch (_: Exception) {}
            val cache = HashMap<String, Long>()
            if (mode == "cache" && usage && Build.VERSION.SDK_INT >= 26) try {
                val ssm = ctx.getSystemService(StorageStatsManager::class.java)
                for (ai in apps) try { cache[ai.packageName] = ssm.queryStatsForPackage(ai.storageUuid, ai.packageName, Process.myUserHandle()).cacheBytes } catch (_: Exception) {}
            } catch (_: Exception) {}
            val rows = apps.map { ai ->
                val pkg = ai.packageName
                val prot = pkg in PROTECT
                JSONObject().put("pkg", pkg).put("label", ai.loadLabel(pm).toString())
                    .put("last", lastUsed[pkg] ?: 0L).put("cache", cache[pkg] ?: JSONObject.NULL)
                    .put("system", Sys.isSystem(ai)).put("protected", prot)
                    .put("pre", !prot && when (mode) {
                        "cache" -> (cache[pkg] ?: 0L) > 2L * 1024 * 1024 || (!usage && !Sys.isSystem(ai))
                        else -> if (usage) (lastUsed[pkg] ?: 0L) > now - 3 * 86_400_000L else !Sys.isSystem(ai)
                    })
            }
            val sorted = if (mode == "cache") rows.sortedByDescending { it.optLong("cache", 0L) } else rows.sortedByDescending { it.optLong("last") }
            for (o in sorted) out.put(o)
            return out
        }

        private fun norm(s: String): String =
            Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "")
                .lowercase(Locale.ROOT).replace(Regex("\\s+"), " ").trim().trimEnd('?', '…', '.', '!').trim()
    }

    class Run(val mode: String, val pkgs: List<String>) {
        var idx = -1
        var step = 0
        var stepAt = 0L
        var deadline = 0L
        var scrolls = 0
        var ok = 0
        var skipped = 0
        var failed = 0
        @Volatile var done = false
        @Volatile var cancel = false
        val started: Long = SystemClock.elapsedRealtime()
        var ended = 0L
        var memBefore = 0L
        var freeBefore = 0L
        var memAfter = 0L
        var freeAfter = 0L
        var curLabel: String? = null
        var foreignSince = 0L
        var reason: String? = null
        val log = JSONArray()
    }

    val h = Handler(Looper.getMainLooper())
    private var settingsPkgs: Set<String> = setOf("com.android.settings")
    private var lStop: List<String> = emptyList()
    private var lStorage: List<String> = emptyList()
    private var lClear: List<String> = emptyList()
    private var lOk: List<String> = emptyList()

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
        settingsPkgs = resolveSettings()
        loadLabels()
    }

    override fun onUnbind(intent: Intent?): Boolean {
        run?.let { if (!it.done) finish(it, "Assistente desligado", back = false) }
        instance = null
        return super.onUnbind(intent)
    }

    override fun onDestroy() {
        instance = null
        super.onDestroy()
    }

    override fun onInterrupt() {}

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val r = run ?: return
        if (r.done) return
        h.removeCallbacks(pump)
        h.postDelayed(pump, 150)
    }

    private val pump = Runnable { step() }
    private val loop = object : Runnable {
        override fun run() {
            val r = run ?: return
            if (r.done) return
            step()
            h.postDelayed(this, 350)
        }
    }

    private fun now() = SystemClock.elapsedRealtime()

    @Suppress("DEPRECATION")
    private fun resolveSettings(): Set<String> {
        val out = HashSet<String>()
        out.add("com.android.settings")
        try {
            val i = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))
            packageManager.resolveActivity(i, 0)?.activityInfo?.packageName?.let { out.add(it) }
        } catch (_: Exception) {}
        return out
    }

    /** Textos dos botões: os do próprio app Configurações (no idioma do aparelho) + os mais comuns. */
    private fun loadLabels() {
        fun fromSettings(vararg names: String): List<String> {
            val res = ArrayList<String>()
            for (pkg in settingsPkgs) try {
                val r = packageManager.getResourcesForApplication(pkg)
                for (n in names) {
                    val id = r.getIdentifier(n, "string", pkg)
                    if (id != 0) r.getString(id).takeIf { it.isNotBlank() }?.let { res.add(it) }
                }
            } catch (_: Exception) {}
            return res
        }
        lStop = (fromSettings("force_stop") + listOf(
            "Forçar parada", "Forçar interrupção", "Forçar paragem", "Forçar encerramento", "Forçar fechamento",
            "Force stop", "Forzar detención", "Forzar cierre"
        )).distinct()
        lStorage = (fromSettings("storage_settings_for_app", "storage_label") + listOf(
            "Armazenamento e cache", "Armazenamento", "Armazenamento e memória cache", "Storage & cache", "Storage and cache",
            "Storage", "Almacenamiento y caché", "Almacenamiento"
        )).distinct()
        lClear = (fromSettings("clear_cache_btn_text") + listOf(
            "Limpar cache", "Limpar memória cache", "Apagar cache", "Limpar a cache", "Clear cache", "Borrar caché", "Limpiar caché"
        )).distinct()
        lOk = (fromSettings("dlg_ok") + listOf("OK", "Ok", "Aceitar", "Sim")).distinct()
    }

    fun begin(mode: String, pkgs: List<String>) {
        val r = Run(mode, pkgs)
        r.memBefore = Sys.mem(this).avail
        r.freeBefore = Sys.storage()[0]
        run = r
        Notifier.post(this, Notifier.ID_ASSIST, Notifier.CH_ROUTINE, "Orbit Assistente trabalhando",
            if (mode == "cache") "Limpando o cache de ${pkgs.size} apps. Não mexa no celular até terminar." else "Fechando ${pkgs.size} apps. Não mexa no celular até terminar.")
        next(r)
        h.removeCallbacks(loop)
        h.postDelayed(loop, 600)
    }

    private fun log(r: Run, msg: String) {
        if (r.log.length() < 80) r.log.put(JSONObject().put("app", r.curLabel ?: "").put("msg", msg))
    }

    private fun next(r: Run) {
        r.idx++
        if (r.cancel) { finish(r, "cancelado"); return }
        if (r.idx >= r.pkgs.size) { finish(r, null); return }
        val pkg = r.pkgs[r.idx]
        r.curLabel = Sys.label(this, pkg)
        r.step = 1
        r.scrolls = 0
        r.stepAt = now()
        r.deadline = now() + 8000
        r.foreignSince = 0
        try {
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$pkg"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_HISTORY or
                    Intent.FLAG_ACTIVITY_CLEAR_TASK or Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS))
        } catch (_: Exception) {
            r.failed++
            log(r, "não abriu")
            h.post { next(r) }
        }
    }

    private fun step() {
        val r = run ?: return
        if (r.done) return
        if (r.cancel) { finish(r, "cancelado"); return }
        val t = now()
        if (t > r.deadline) { r.failed++; log(r, "tempo esgotado"); next(r); return }
        if (r.step == 4 || t - r.stepAt < 450) return
        val root = try { rootInActiveWindow } catch (_: Exception) { null } ?: return
        val pkg = root.packageName?.toString()
        if (pkg == null || pkg !in settingsPkgs) {
            if (r.foreignSince == 0L) r.foreignSince = t
            else if (t - r.foreignSince > 5000) finish(r, "interrompido: outra tela ficou aberta", back = false)
            return
        }
        r.foreignSince = 0
        if (r.mode == "stop") stopStep(r, root, t) else cacheStep(r, root, t)
    }

    private fun stopStep(r: Run, root: AccessibilityNodeInfo, t: Long) {
        if (r.step == 1) {
            val node = findText(root, lStop)
            if (node == null) { scroll(r, root, t); return }
            val target = clickable(node) ?: node
            if (!target.isEnabled) { r.skipped++; log(r, "já estava fechado"); next(r); return }
            if (target.performAction(AccessibilityNodeInfo.ACTION_CLICK)) { r.step = 2; r.stepAt = t; r.deadline = t + 6000 }
        } else if (r.step == 2) {
            // confirmação: botão positivo do diálogo
            val ok = findId(root, "android:id/button1") ?: findText(root, lOk)
                ?: if (t - r.stepAt > 1500) findText(root, lStop)?.takeIf { (clickable(it) ?: it).isEnabled } else null
            if (ok == null) return
            val target = clickable(ok) ?: ok
            if (target.performAction(AccessibilityNodeInfo.ACTION_CLICK)) {
                r.ok++
                log(r, "fechado")
                r.step = 4
                h.postDelayed({ if (run === r && r.step == 4 && !r.done) next(r) }, 600)
            }
        }
    }

    private fun cacheStep(r: Run, root: AccessibilityNodeInfo, t: Long) {
        val clear = findText(root, lClear)
        if (clear != null) { clickClear(r, clear); return }
        if (r.step == 1) {
            val sto = findText(root, lStorage)
            if (sto == null) { scroll(r, root, t); return }
            val target = clickable(sto) ?: sto
            if (target.performAction(AccessibilityNodeInfo.ACTION_CLICK)) { r.step = 3; r.stepAt = t; r.deadline = t + 8000; r.scrolls = 0 }
        } else if (r.step == 3) scroll(r, root, t)
    }

    private fun clickClear(r: Run, node: AccessibilityNodeInfo) {
        val target = clickable(node) ?: node
        if (!target.isEnabled) { r.skipped++; log(r, "sem cache"); next(r); return }
        if (target.performAction(AccessibilityNodeInfo.ACTION_CLICK)) {
            r.ok++
            log(r, "cache limpo")
            r.step = 4
            h.postDelayed({ if (run === r && r.step == 4 && !r.done) next(r) }, 800)
        }
    }

    private fun scroll(r: Run, root: AccessibilityNodeInfo, t: Long) {
        if (r.scrolls >= 4) return
        val s = findScrollable(root, 0) ?: return
        if (s.performAction(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD)) { r.scrolls++; r.stepAt = t }
    }

    private fun findScrollable(n: AccessibilityNodeInfo, depth: Int): AccessibilityNodeInfo? {
        if (n.isScrollable) return n
        if (depth > 12) return null
        for (i in 0 until n.childCount) {
            val c = n.getChild(i) ?: continue
            findScrollable(c, depth + 1)?.let { return it }
        }
        return null
    }

    private fun findText(root: AccessibilityNodeInfo, labels: List<String>): AccessibilityNodeInfo? {
        val wanted = labels.map { norm(it) }.toSet()
        for (l in labels) {
            val list = try { root.findAccessibilityNodeInfosByText(l) } catch (_: Exception) { null } ?: continue
            for (n in list) {
                val tx = norm((n.text ?: n.contentDescription ?: "").toString())
                if (tx in wanted && n.isVisibleToUser) return n
            }
        }
        return null
    }

    private fun findId(root: AccessibilityNodeInfo, id: String): AccessibilityNodeInfo? = try {
        root.findAccessibilityNodeInfosByViewId(id)?.firstOrNull { it.isVisibleToUser }
    } catch (_: Exception) { null }

    private fun clickable(n: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        var cur: AccessibilityNodeInfo? = n
        var k = 0
        while (cur != null && k < 6) {
            if (cur.isClickable) return cur
            cur = cur.parent
            k++
        }
        return null
    }

    private fun finish(r: Run, reason: String?, back: Boolean = true) {
        if (r.done) return
        r.done = true
        r.reason = reason
        r.ended = now()
        h.removeCallbacks(loop)
        h.removeCallbacks(pump)
        Notifier.cancel(this, Notifier.ID_ASSIST)
        if (back) try { performGlobalAction(GLOBAL_ACTION_BACK) } catch (_: Exception) {}
        h.postDelayed({
            r.memAfter = Sys.mem(this).avail
            r.freeAfter = Sys.storage()[0]
            last = statusOf(r)
            if (back) try {
                startActivity(Intent(this, MainActivity::class.java)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                    .putExtra("page", if (r.mode == "cache") "clean" else "boost")
                    .putExtra("run", "assist"))
            } catch (_: Exception) {}
        }, 1500)
    }
}
