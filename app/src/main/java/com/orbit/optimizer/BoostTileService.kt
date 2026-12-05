package com.orbit.optimizer

import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService

/**
 * Bloco "Orbit Boost" nas configurações rápidas (barra de notificações).
 * Android 7–13: libera RAM e mostra quanto foi liberado.
 * Android 14+: chama o Orbit Assistente; se ele estiver desligado, abre a tela Boost.
 */
class BoostTileService : TileService() {

    companion object {
        fun requestUpdate(ctx: Context) {
            try { requestListeningState(ctx, ComponentName(ctx, BoostTileService::class.java)) } catch (_: Exception) {}
        }
    }

    @Volatile private var busy = false
    private val main = Handler(Looper.getMainLooper())

    override fun onStartListening() {
        super.onStartListening()
        refresh(null)
    }

    override fun onClick() {
        super.onClick()
        if (busy) return
        if (Booster.limited) {
            if (AssistService.startDefault(applicationContext, "stop")) refresh("Assistente fechando apps")
            else openBoostPage()
            return
        }
        busy = true
        refresh("Liberando…")
        val app = applicationContext
        Thread({
            val r = Booster.run(app, withOwnCache = true)
            busy = false
            main.post { refresh("+" + Sys.fmt(r.optLong("freed")) + " livres") }
            Notifier.boostCard(app, "Último boost: " + Booster.summary(r))
            RamWidget.updateAll(app)
        }, "orbit-tile").start()
    }

    private fun refresh(sub: String?) {
        val t = qsTile ?: return
        t.label = "Orbit Boost"
        if (Build.VERSION.SDK_INT >= 29) t.subtitle = sub ?: ("RAM " + Sys.mem(this).usedPct + "% em uso")
        t.state = if (busy) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
        try { t.updateTile() } catch (_: Exception) {}
    }

    @Suppress("DEPRECATION")
    private fun openBoostPage() {
        val i = Intent(this, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            .putExtra("page", "boost")
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                startActivityAndCollapse(PendingIntent.getActivity(this, 601, i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
            } else startActivityAndCollapse(i)
        } catch (_: Exception) {}
    }
}
