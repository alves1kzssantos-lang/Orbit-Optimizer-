package com.orbit.optimizer

import android.content.Context
import android.content.Intent
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import java.util.concurrent.atomic.AtomicInteger

/**
 * Contador de FPS por captura de tela (MediaProjection).
 *
 * Espelha a tela num display virtual minúsculo (120 px de largura) e conta
 * quantos quadros novos o sistema entrega por segundo. O Android só entrega um
 * quadro quando a imagem da tela muda, então num jogo o valor acompanha o FPS
 * do jogo (limitado pela taxa da tela). Com a tela parada, o valor cai para
 * perto de 0 — é o comportamento esperado, não erro.
 */
class FpsMeter(private val ctx: Context, private val onStopped: () -> Unit) {

    private val thread = HandlerThread("orbit-fps").also { it.start() }
    private val handler = Handler(thread.looper)
    private var projection: MediaProjection? = null
    private var display: VirtualDisplay? = null
    private var reader: ImageReader? = null
    private val frames = AtomicInteger(0)
    @Volatile private var lastT = 0L

    val running: Boolean get() = display != null

    /** Precisa do resultado do pedido de captura (code, data). Pode lançar exceção do sistema. */
    fun start(code: Int, data: Intent): Boolean {
        stop(false)
        val mpm = ctx.getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        val mp = mpm.getMediaProjection(code, data) ?: return false
        projection = mp
        // Android 14+: o callback tem que existir antes do display virtual
        mp.registerCallback(object : MediaProjection.Callback() {
            override fun onStop() { handler.post { if (projection != null) stop(true) } }
        }, handler)

        val dm = ctx.resources.displayMetrics
        val sw = maxOf(dm.widthPixels, 1)
        val sh = maxOf(dm.heightPixels, 1)
        val w = 120
        val h = maxOf(2, ((w.toLong() * sh / sw).toInt()) and 1.inv())
        val r = ImageReader.newInstance(w, h, PixelFormat.RGBA_8888, 3)
        r.setOnImageAvailableListener({ ir ->
            while (true) {
                val img = try { ir.acquireNextImage() } catch (_: Exception) { null } ?: break
                frames.incrementAndGet()
                img.close()
            }
        }, handler)
        reader = r
        display = mp.createVirtualDisplay(
            "OrbitFps", w, h, 120,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
            r.surface, null, handler
        )
        frames.set(0)
        lastT = SystemClock.elapsedRealtime()
        if (display == null) { stop(false); return false }
        return true
    }

    /** Quadros por segundo desde a última leitura; null se não estiver medindo. */
    fun take(): Float? {
        if (!running) return null
        val now = SystemClock.elapsedRealtime()
        val dt = now - lastT
        if (dt < 250) return null
        val n = frames.getAndSet(0)
        lastT = now
        return n * 1000f / dt
    }

    fun stop(notify: Boolean) {
        val had = display != null || projection != null
        try { display?.release() } catch (_: Exception) {}
        display = null
        try { reader?.close() } catch (_: Exception) {}
        reader = null
        val p = projection
        projection = null
        try { p?.stop() } catch (_: Exception) {}
        if (notify && had) onStopped()
    }

    fun release() {
        stop(false)
        thread.quitSafely()
    }
}
