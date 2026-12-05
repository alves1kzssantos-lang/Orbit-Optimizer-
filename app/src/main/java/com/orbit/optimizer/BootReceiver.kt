package com.orbit.optimizer

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * Depois de ligar o aparelho (ou atualizar o Orbit): reagenda as rotinas,
 * recoloca o cartão de Boost, liga o monitor se o usuário pediu e agenda a
 * "rotina ao ligar" / "boost pós-atualização do sistema".
 */
class BootReceiver : BroadcastReceiver() {

    override fun onReceive(ctx: Context, intent: Intent) {
        val app = ctx.applicationContext
        val action = intent.action ?: return
        if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) return

        Automations.sync(app)
        Notifier.boostCard(app)
        if (action == Intent.ACTION_MY_PACKAGE_REPLACED) return

        if (Automations.isOn(app, "boot.monitor") && Sys.hasOverlay(app)) MonitorService.start(app)

        // Atualização do sistema: a impressão digital do build muda
        val fp = Build.FINGERPRINT ?: ""
        val old = OrbitPrefs.str(app, "fp")
        OrbitPrefs.setStr(app, "fp", fp)
        val updated = old != null && old != fp
        val routine = Automations.isOn(app, "boot.routine")
        val afterUpdate = updated && Automations.isOn(app, "boot.update")
        if (routine || afterUpdate) Automations.scheduleBoot(app, updated)
    }
}
