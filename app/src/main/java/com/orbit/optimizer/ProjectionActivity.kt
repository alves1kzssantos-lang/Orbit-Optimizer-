package com.orbit.optimizer

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.projection.MediaProjectionConfig
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Bundle
import android.widget.Toast

/**
 * Tela invisível que só pede ao Android a permissão de captura de tela
 * (necessária para contar o FPS) e entrega o resultado ao monitor.
 * O Android mostra a confirmação ao usuário toda vez.
 */
class ProjectionActivity : Activity() {

    private val req = 7301

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState != null) return
        val mpm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
        val intent = if (Build.VERSION.SDK_INT >= 34)
            mpm.createScreenCaptureIntent(MediaProjectionConfig.createConfigForDefaultDisplay()) // tela inteira
        else mpm.createScreenCaptureIntent()
        try {
            startActivityForResult(intent, req)
        } catch (_: Exception) {
            Toast.makeText(this, "Este aparelho não liberou a captura de tela", Toast.LENGTH_LONG).show()
            finish()
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == req) {
            if (resultCode == RESULT_OK && data != null) MonitorService.startFps(applicationContext, resultCode, data)
            else Toast.makeText(this, "FPS não ligado: a captura de tela foi recusada", Toast.LENGTH_SHORT).show()
        }
        finish()
    }
}
