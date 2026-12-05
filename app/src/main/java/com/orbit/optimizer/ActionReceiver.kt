package com.orbit.optimizer

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.widget.Toast

/** Botões das notificações e do widget: Boost, Limpar e liga/desliga do monitor. */
class ActionReceiver : BroadcastReceiver() {

    companion object {
        const val BOOST = "com.orbit.optimizer.action.BOOST"
        const val CLEAN = "com.orbit.optimizer.action.CLEAN"
        const val MON_STOP = "com.orbit.optimizer.action.MON_STOP"
        const val MON_TOGGLE = "com.orbit.optimizer.action.MON_TOGGLE"

        fun toast(ctx: Context, text: String) {
            Handler(Looper.getMainLooper()).post {
                try { Toast.makeText(ctx.applicationContext, text, Toast.LENGTH_LONG).show() } catch (_: Exception) {}
            }
        }

        /** Boost a partir do bloco, widget ou notificação. */
        fun boost(app: Context) {
            if (Booster.limited) {
                // Android 14+: só o Assistente consegue fechar outros apps
                if (AssistService.startDefault(app, "stop")) toast(app, "Orbit Assistente: fechando apps em segundo plano…")
                else toast(app, "Android 14+: ligue o Orbit Assistente na tela Boost para fechar apps")
                return
            }
            val r = Booster.run(app, withOwnCache = true)
            val s = Booster.summary(r)
            toast(app, "Boost: $s")
            Notifier.boostCard(app, "Último boost: $s")
            RamWidget.updateAll(app)
            BoostTileService.requestUpdate(app)
        }
    }

    override fun onReceive(ctx: Context, intent: Intent) {
        val app = ctx.applicationContext
        when (intent.action) {
            MON_STOP -> { MonitorService.stop(app); Notifier.boostCard(app); return }
            MON_TOGGLE -> {
                if (MonitorService.running) MonitorService.stop(app) else MonitorService.start(app)
                Handler(Looper.getMainLooper()).postDelayed({ Notifier.boostCard(app) }, 800)
                return
            }
        }
        val pending = goAsync()
        Thread({
            try {
                when (intent.action) {
                    BOOST -> boost(app)
                    CLEAN -> {
                        val junk = StorageCleaner.quickClean(app)
                        val own = Sys.clearOwnCache(app)
                        val total = junk + own
                        val msg = if (Sys.hasAllFiles(app)) "Limpeza: " + Sys.fmt(total) + " apagados"
                        else "Limpeza: " + Sys.fmt(own) + " (libere o acesso aos arquivos na tela Limpeza para limpar mais)"
                        toast(app, msg)
                        Notifier.boostCard(app, msg)
                    }
                }
            } catch (_: Exception) {
            } finally {
                pending.finish()
            }
        }, "orbit-action").start()
    }
}
