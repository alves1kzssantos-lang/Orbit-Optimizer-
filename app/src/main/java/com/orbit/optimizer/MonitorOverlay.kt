package com.orbit.optimizer

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.text.SpannableStringBuilder
import android.text.Spanned
import android.text.style.ForegroundColorSpan
import android.text.style.StyleSpan
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONObject
import java.util.Locale

@Suppress("DEPRECATION")
private fun overlayType(): Int =
    if (Build.VERSION.SDK_INT >= 26) WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
    else WindowManager.LayoutParams.TYPE_PHONE

/**
 * Painel flutuante do monitor (desenhado por cima de outros apps).
 * Toque: abre/fecha o painel completo. Arrastar: muda de lugar.
 * A mira é uma janela separada que não recebe toques (o toque passa para o jogo).
 */
class MonitorOverlay(private val ctx: Context, private val listener: Listener) {

    interface Listener {
        fun onBoost()
        fun onToggleFps()
        fun onToggleCross()
        fun onOpenApp()
        fun onClose()
        fun onMoved(x: Int, y: Int)
        fun onExpanded(open: Boolean)
    }

    companion object {
        /** Ordem dos itens no painel. */
        val KEYS = listOf("fps", "hz", "ram", "cpu", "temp", "bat", "ping", "net")
        fun defaultOn(k: String) = k != "net"

        private const val C_LABEL = 0xFF8FA096.toInt()
        private const val C_OK = 0xFF7CF29C.toInt()
        private const val C_WARN = 0xFFF3C66B.toInt()
        private const val C_BAD = 0xFFFF8C8C.toInt()
        private const val C_TXT = 0xFFF2F5F3.toInt()
        private const val C_OFF = 0xFF6F7D73.toInt()
    }

    private val wm = ctx.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    private val density = ctx.resources.displayMetrics.density
    private var scale = 1f

    private var root: LinearLayout? = null
    private var params: WindowManager.LayoutParams? = null
    private val chips = LinkedHashMap<String, TextView>()
    private var panel: LinearLayout? = null
    private var lines: TextView? = null
    private var msg: TextView? = null
    private var btnFps: TextView? = null
    private var btnCross: TextView? = null
    private var locked = false
    private var visible = true
    var expanded = false
        private set

    private var cross: CrossView? = null
    private var crossParams: WindowManager.LayoutParams? = null
    private var builtKeys = ""

    val shown: Boolean get() = root != null

    private fun px(v: Float): Int = (v * density * scale).toInt()

    private fun round(radiusDp: Float, fill: Int, stroke: Int): GradientDrawable =
        GradientDrawable().apply {
            cornerRadius = radiusDp * density * scale
            setColor(fill)
            setStroke(maxOf(1, (density * scale).toInt()), stroke)
        }

    private fun text(sizeSp: Float, color: Int = C_TXT, bold: Boolean = false): TextView =
        TextView(ctx).apply {
            setTextSize(TypedValue.COMPLEX_UNIT_SP, sizeSp * scale)
            setTextColor(color)
            typeface = if (bold) Typeface.create(Typeface.MONOSPACE, Typeface.BOLD) else Typeface.MONOSPACE
            includeFontPadding = false
            setSingleLine(false)
        }

    /** Cria (ou recria, se a configuração mudou) o painel. */
    fun show(cfg: JSONObject) {
        val keys = KEYS.filter { cfg.optBoolean(it, defaultOn(it)) }
        val newScale = when (cfg.optInt("size", 1)) { 0 -> 0.85f; 2 -> 1.25f; else -> 1f }
        val sig = keys.joinToString(",") + "|" + newScale + "|" + cfg.optBoolean("keepOn") + "|" + cfg.optDouble("alpha", 0.95)
        locked = cfg.optBoolean("lock")
        if (root != null && sig == builtKeys) { setCross(cfg); return }
        val keepX = params?.x; val keepY = params?.y
        hideMain()
        scale = newScale
        builtKeys = sig

        val r = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            background = round(14f, 0xEE06100A.toInt(), 0xFF2A5C38.toInt())
            setPadding(px(9f), px(6f), px(9f), px(6f))
        }
        val row = LinearLayout(ctx).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }
        val dot = View(ctx).apply { background = round(4f, 0xFF39E46B.toInt(), 0xFF39E46B.toInt()) }
        row.addView(dot, LinearLayout.LayoutParams(px(7f), px(7f)).apply { marginEnd = px(7f) })
        chips.clear()
        for (k in keys) {
            val tv = text(11f)
            tv.text = k.uppercase(Locale.ROOT)
            chips[k] = tv
            row.addView(tv, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { marginEnd = px(9f) })
        }
        if (keys.isEmpty()) row.addView(text(11f, C_OK, true).apply { text = "ORBIT" })
        r.addView(row)

        val m = text(10f, C_WARN, true).apply { visibility = View.GONE }
        msg = m
        r.addView(m, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = px(4f) })

        val p = buildPanel()
        p.visibility = if (expanded) View.VISIBLE else View.GONE
        panel = p
        r.addView(p)
        row.setOnTouchListener(DragTouch())

        val lp = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType(),
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        )
        lp.gravity = Gravity.TOP or Gravity.START
        lp.x = keepX ?: cfg.optInt("x", (16 * density).toInt())
        lp.y = keepY ?: cfg.optInt("y", (72 * density).toInt())
        lp.alpha = cfg.optDouble("alpha", 0.95).toFloat().coerceIn(0.35f, 1f)
        if (cfg.optBoolean("keepOn")) lp.flags = lp.flags or WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
        if (Build.VERSION.SDK_INT >= 28) lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        clamp(lp)
        try {
            wm.addView(r, lp)
            root = r
            params = lp
        } catch (_: Exception) {
            root = null; params = null; builtKeys = ""
        }
        root?.visibility = if (visible) View.VISIBLE else View.GONE
        setCross(cfg)
    }

    private fun buildPanel(): LinearLayout {
        val p = LinearLayout(ctx).apply { orientation = LinearLayout.VERTICAL }
        val l = text(10.5f, C_TXT)
        l.setLineSpacing(0f, 1.25f)
        lines = l
        p.addView(l, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = px(6f) })
        val bar = LinearLayout(ctx).apply { orientation = LinearLayout.HORIZONTAL }
        fun btn(label: String, onClick: () -> Unit): TextView {
            val b = text(10.5f, C_TXT, true)
            b.text = label
            b.gravity = Gravity.CENTER
            b.background = round(10f, 0xFF0D1A11.toInt(), 0xFF2A5C38.toInt())
            b.setPadding(px(9f), px(6f), px(9f), px(6f))
            b.setOnClickListener { onClick() }
            bar.addView(b, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { marginEnd = px(6f) })
            return b
        }
        btn("BOOST") { listener.onBoost() }
        btnFps = btn("FPS") { listener.onToggleFps() }
        btnCross = btn("MIRA") { listener.onToggleCross() }
        btn("ORBIT") { listener.onOpenApp() }
        btn("OCULTAR") { setMini(true) }
        btn("DESLIGAR") { listener.onClose() }
        p.addView(bar, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = px(7f) })
        return p
    }

    fun setExpanded(open: Boolean) {
        expanded = open
        panel?.visibility = if (open) View.VISIBLE else View.GONE
        root?.post { params?.let { clamp(it) }; relayout() }
    }

    private var mini = false

    /** Painel recolhido: só a bolinha verde fica na tela; tocar nela abre de novo. */
    fun setMini(m: Boolean) {
        mini = m
        for (tv in chips.values) tv.visibility = if (m) View.GONE else View.VISIBLE
        if (m) { expanded = false; panel?.visibility = View.GONE; msg?.visibility = View.GONE }
        root?.post { params?.let { clamp(it) }; relayout() }
    }

    fun setVisible(v: Boolean) {
        if (v == visible) return
        visible = v
        root?.visibility = if (v) View.VISIBLE else View.GONE
        cross?.visibility = if (v) View.VISIBLE else View.GONE
    }

    fun setFps(on: Boolean) {
        btnFps?.background = if (on) round(10f, 0xFF39E46B.toInt(), 0xFF39E46B.toInt()) else round(10f, 0xFF0D1A11.toInt(), 0xFF2A5C38.toInt())
        btnFps?.setTextColor(if (on) 0xFF031006.toInt() else C_TXT)
    }

    private var msgUntil = 0L

    /** Mensagem curta (resultado do boost, alerta de calor) por alguns segundos. */
    fun flash(text: String, color: Int = C_WARN) {
        val m = msg ?: return
        m.text = text
        m.setTextColor(color)
        m.visibility = View.VISIBLE
        msgUntil = System.currentTimeMillis() + 4000
        m.postDelayed({ if (System.currentTimeMillis() >= msgUntil) m.visibility = View.GONE }, 4100)
    }

    private fun chip(k: String, label: String, value: String, color: Int) {
        val tv = chips[k] ?: return
        val sb = SpannableStringBuilder()
        sb.append(label, ForegroundColorSpan(C_LABEL), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        sb.append(" ")
        val st = sb.length
        sb.append(value)
        sb.setSpan(ForegroundColorSpan(color), st, sb.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        sb.setSpan(StyleSpan(Typeface.BOLD), st, sb.length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
        tv.text = sb
    }

    private fun lvl(v: Double, okBelow: Double, warnBelow: Double): Int =
        if (v < okBelow) C_OK else if (v < warnBelow) C_WARN else C_BAD

    /** Atualiza os números (chamado a cada segundo na thread principal). */
    fun update(s: JSONObject) {
        if (root == null) return
        // FPS
        if (s.has("fps")) {
            val f = s.optDouble("fps")
            chip("fps", "FPS", String.format(Locale.US, "%.0f", f), if (f >= 50) C_OK else if (f >= 30) C_WARN else C_BAD)
        } else chip("fps", "FPS", "off", C_OFF)
        if (s.has("hz")) chip("hz", "", String.format(Locale.US, "%.0fHz", s.optDouble("hz")), C_TXT)
        if (s.has("ram")) { val r = s.optInt("ram"); chip("ram", "RAM", "$r%", lvl(r.toDouble(), 75.0, 88.0)) }
        if (s.has("cpuMhz")) {
            val g = s.optInt("cpuMhz") / 1000.0
            val load = s.optInt("cpuLoad", 0)
            chip("cpu", "CPU", String.format(Locale.US, "%.1fG", g), lvl(load.toDouble(), 70.0, 90.0))
        } else chip("cpu", "CPU", "—", C_OFF)
        val t = if (s.has("cpuT")) s.optDouble("cpuT") else if (s.has("batT")) s.optDouble("batT") else Double.NaN
        if (!t.isNaN()) chip("temp", if (s.has("cpuT")) "CPU" else "BAT", String.format(Locale.US, "%.0f°", t),
            if (s.has("cpuT")) lvl(t, 65.0, 80.0) else lvl(t, 38.0, 42.0))
        else chip("temp", "TEMP", "—", C_OFF)
        if (s.has("bat")) chip("bat", if (s.optBoolean("charging")) "⚡" else "BAT", s.optInt("bat").toString() + "%", if (s.optInt("bat") <= 15) C_BAD else C_TXT)
        if (s.has("ping")) { val p = s.optInt("ping"); chip("ping", "PING", "${p}ms", lvl(p.toDouble(), 60.0, 120.0)) }
        else chip("ping", "PING", "—", C_OFF)
        if (s.has("down")) chip("net", "↓", Sys.fmt(s.optLong("down")) + "/s", C_TXT)

        if (expanded) {
            val L = ArrayList<String>()
            s.optString("fgLabel").takeIf { it.isNotEmpty() }?.let { L.add("App: $it" + if (s.optBoolean("game")) "  (jogo)" else "") }
            if (s.has("down")) L.add("Rede: ↓ " + Sys.fmt(s.optLong("down")) + "/s  ↑ " + Sys.fmt(s.optLong("up")) + "/s")
            val bl = StringBuilder("Bateria: ").append(s.optInt("bat")).append('%')
            if (s.has("batT")) bl.append(" · ").append(Sys.fmtC(s.optDouble("batT").toFloat())).append(" °C")
            if (s.has("powerW")) bl.append(" · ").append(String.format(Locale.US, "%.1f W", s.optDouble("powerW")).replace('.', ','))
            L.add(bl.toString())
            if (s.has("ramUsed")) L.add("RAM: " + Sys.fmt(s.optLong("ramUsed")) + " de " + Sys.fmt(s.optLong("ramTotal")))
            if (s.has("thermal")) L.add("Térmico: " + thermalName(s.optInt("thermal")))
            s.optJSONObject("session")?.let { se ->
                val min = se.optLong("dur") / 60000
                val sb = StringBuilder("Sessão: ").append(min).append(" min")
                if (se.has("fpsAvg")) sb.append(" · média ").append(String.format(Locale.US, "%.0f", se.optDouble("fpsAvg"))).append(" FPS")
                if (se.has("drops")) sb.append(" · ").append(se.optInt("drops")).append(" quedas")
                L.add(sb.toString())
            }
            if (!s.has("fps")) L.add("FPS: toque em FPS para medir (pede captura de tela)")
            lines?.text = L.joinToString("\n")
        }
    }

    private fun thermalName(v: Int): String = when (v) {
        0 -> "normal"; 1 -> "leve"; 2 -> "moderado"; 3 -> "alto"; 4 -> "severo"; 5 -> "crítico"; 6 -> "desligamento"; else -> "—"
    }

    // ---------------- mira ----------------

    fun setCross(cfg: JSONObject) {
        val on = cfg.optBoolean("cross")
        btnCross?.setTextColor(if (on) 0xFF031006.toInt() else C_TXT)
        btnCross?.background = if (on) round(10f, 0xFF39E46B.toInt(), 0xFF39E46B.toInt()) else round(10f, 0xFF0D1A11.toInt(), 0xFF2A5C38.toInt())
        if (!on) { removeCross(); return }
        val size = (cfg.optInt("crossSize", 28).coerceIn(10, 90) * density).toInt()
        val color = try { Color.parseColor(cfg.optString("crossColor", "#39e46b")) } catch (_: Exception) { 0xFF39E46B.toInt() }
        val v = cross ?: CrossView(ctx).also { cross = it }
        v.kind = cfg.optInt("crossStyle", 0)
        v.color = color
        v.sizePx = size
        v.invalidate()
        val lp = crossParams ?: WindowManager.LayoutParams(
            size + 8, size + 8, overlayType(),
            WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
            PixelFormat.TRANSLUCENT
        ).also { crossParams = it }
        lp.width = size + 8
        lp.height = size + 8
        lp.gravity = Gravity.CENTER
        lp.x = cfg.optInt("crossX", 0)
        lp.y = cfg.optInt("crossY", 0)
        // Android 12+: toques só atravessam janelas de outro app com opacidade até 0,8
        lp.alpha = 0.8f
        if (Build.VERSION.SDK_INT >= 28) lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        try {
            if (v.parent == null) wm.addView(v, lp) else wm.updateViewLayout(v, lp)
            v.visibility = if (visible) View.VISIBLE else View.GONE
        } catch (_: Exception) {}
    }

    private fun removeCross() {
        cross?.let { try { if (it.parent != null) wm.removeView(it) } catch (_: Exception) {} }
        cross = null
        crossParams = null
    }

    // ---------------- posição ----------------

    fun reclamp() {
        val p = params ?: return
        clamp(p)
        relayout()
    }

    private fun relayout() {
        val r = root ?: return
        val p = params ?: return
        try { wm.updateViewLayout(r, p) } catch (_: Exception) {}
    }

    private fun clamp(p: WindowManager.LayoutParams) {
        val dm = ctx.resources.displayMetrics
        val w = root?.width?.takeIf { it > 0 } ?: px(120f)
        val h = root?.height?.takeIf { it > 0 } ?: px(30f)
        p.x = p.x.coerceIn(0, maxOf(0, dm.widthPixels - w))
        p.y = p.y.coerceIn(0, maxOf(0, dm.heightPixels - h))
    }

    private inner class DragTouch : View.OnTouchListener {
        private var sx = 0f
        private var sy = 0f
        private var px0 = 0
        private var py0 = 0
        private var moved = false
        private val slop = ViewConfiguration.get(ctx).scaledTouchSlop

        @SuppressLint("ClickableViewAccessibility")
        override fun onTouch(v: View, e: MotionEvent): Boolean {
            val p = params ?: return false
            when (e.actionMasked) {
                MotionEvent.ACTION_DOWN -> { sx = e.rawX; sy = e.rawY; px0 = p.x; py0 = p.y; moved = false }
                MotionEvent.ACTION_MOVE -> {
                    val dx = e.rawX - sx
                    val dy = e.rawY - sy
                    if (!moved && Math.hypot(dx.toDouble(), dy.toDouble()) > slop) moved = true
                    if (moved && !locked) {
                        p.x = (px0 + dx).toInt()
                        p.y = (py0 + dy).toInt()
                        clamp(p)
                        relayout()
                    }
                }
                MotionEvent.ACTION_UP -> {
                    if (moved && !locked) listener.onMoved(p.x, p.y)
                    else if (!moved) {
                        if (mini) setMini(false)
                        else { setExpanded(!expanded); listener.onExpanded(expanded) }
                    }
                }
            }
            return true
        }
    }

    private fun hideMain() {
        root?.let { try { wm.removeView(it) } catch (_: Exception) {} }
        root = null
        params = null
        chips.clear()
        panel = null; lines = null; msg = null; btnFps = null; btnCross = null
        builtKeys = ""
    }

    fun hide() {
        hideMain()
        removeCross()
    }

    /** Desenho da mira: 0 cruz, 1 ponto, 2 círculo com ponto, 3 em T. */
    class CrossView(ctx: Context) : View(ctx) {
        var kind = 0
        var color = 0xFF39E46B.toInt()
        var sizePx = 60
        private val fg = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeCap = Paint.Cap.ROUND }
        private val bg = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeCap = Paint.Cap.ROUND; setColor(0x99000000.toInt()) }

        override fun onDraw(c: Canvas) {
            super.onDraw(c)
            val cx = width / 2f
            val cy = height / 2f
            val r = sizePx / 2f
            val sw = maxOf(2.5f, sizePx / 14f)
            fg.color = color
            fg.strokeWidth = sw
            bg.strokeWidth = sw + 2.5f
            fun line(x1: Float, y1: Float, x2: Float, y2: Float) {
                c.drawLine(x1, y1, x2, y2, bg)
                c.drawLine(x1, y1, x2, y2, fg)
            }
            fun dot(rad: Float) {
                bg.style = Paint.Style.FILL; fg.style = Paint.Style.FILL
                c.drawCircle(cx, cy, rad + 1.2f, bg)
                c.drawCircle(cx, cy, rad, fg)
                bg.style = Paint.Style.STROKE; fg.style = Paint.Style.STROKE
            }
            fg.style = Paint.Style.STROKE
            bg.style = Paint.Style.STROKE
            val g = r * 0.3f
            when (kind) {
                1 -> dot(sw * 1.3f)
                2 -> { c.drawCircle(cx, cy, r * 0.72f, bg); c.drawCircle(cx, cy, r * 0.72f, fg); dot(sw * 0.9f) }
                3 -> { line(cx - r, cy, cx - g, cy); line(cx + g, cy, cx + r, cy); line(cx, cy + g, cx, cy + r) }
                else -> {
                    line(cx - r, cy, cx - g, cy); line(cx + g, cy, cx + r, cy)
                    line(cx, cy - r, cx, cy - g); line(cx, cy + g, cx, cy + r)
                }
            }
        }
    }
}
