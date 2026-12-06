package com.orbit.optimizer

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.os.Build

/** Canais, notificações e atalhos (PendingIntent) usados pelo monitor, rotinas e alertas. */
object Notifier {
    const val CH_MONITOR = "orbit_monitor"
    const val CH_ALERT = "orbit_alerts"
    const val CH_ROUTINE = "orbit_routines"
    const val CH_BOOST = "orbit_boost"

    const val ID_MONITOR = 41
    const val ID_BOOST = 42
    const val ID_ASSIST = 43
    const val ID_ALERT_RAM = 51
    const val ID_ALERT_HEAT = 52
    const val ID_ALERT_CHARGE = 53
    const val ID_ALERT_NIGHT = 54
    const val ID_ALERT_GAMEHEAT = 55
    const val ID_CLEAN = 61
    const val ID_SPACE = 62
    const val ID_WEEKLY = 63
    const val ID_REBOOT = 64
    const val ID_BOOT = 65

    const val GREEN = 0xFF39E46B.toInt()

    fun ensure(ctx: Context) {
        if (Build.VERSION.SDK_INT < 26) return
        val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
        fun ch(id: String, name: String, imp: Int, desc: String) {
            val c = NotificationChannel(id, name, imp)
            c.description = desc
            c.setShowBadge(false)
            nm.createNotificationChannel(c)
        }
        ch(CH_MONITOR, "Monitor flutuante", NotificationManager.IMPORTANCE_LOW, "Aviso fixo enquanto o monitor está ligado")
        ch(CH_ALERT, "Alertas", NotificationManager.IMPORTANCE_HIGH, "RAM cheia, calor e carga da bateria")
        ch(CH_ROUTINE, "Rotinas automáticas", NotificationManager.IMPORTANCE_DEFAULT, "Limpeza agendada, pouco espaço, relatório e lembretes")
        ch(CH_BOOST, "Boost na notificação", NotificationManager.IMPORTANCE_LOW, "Botões fixos de Boost, Limpeza e Monitor")
    }

    @Suppress("DEPRECATION")
    fun builder(ctx: Context, ch: String): Notification.Builder {
        ensure(ctx)
        val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(ctx, ch) else Notification.Builder(ctx)
        return b.setSmallIcon(R.drawable.ic_stat_orbit).setColor(GREEN)
    }

    /** Abre o Orbit numa tela (e opcionalmente já executa algo: boost, scan). */
    fun openApp(ctx: Context, page: String?, req: Int, run: String? = null): PendingIntent {
        val i = Intent(ctx, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        if (page != null) i.putExtra("page", page)
        if (run != null) i.putExtra("run", run)
        return PendingIntent.getActivity(ctx, req, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    /** Ação em segundo plano (ActionReceiver). */
    fun action(ctx: Context, action: String, req: Int): PendingIntent {
        val i = Intent(ctx, ActionReceiver::class.java).setAction(action)
        return PendingIntent.getBroadcast(ctx, req, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    /**
     * Botão de Boost para notificação, widget e bloco. No Android 14+ sem o
     * Assistente ligado o Boost não fecha outros apps, então o botão abre a tela
     * Boost do Orbit (que explica e liga o Assistente).
     */
    fun boostIntent(ctx: Context, req: Int): PendingIntent =
        if (Booster.limited && !Sys.assistOn(ctx)) openApp(ctx, "boost", req, "boost")
        else action(ctx, ActionReceiver.BOOST, req)

    fun canPost(ctx: Context): Boolean = Sys.canNotify(ctx)

    fun post(ctx: Context, id: Int, ch: String, title: String, text: String, page: String? = null, run: String? = null) {
        if (!canPost(ctx)) return
        val n = builder(ctx, ch)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(Notification.BigTextStyle().bigText(text))
            .setAutoCancel(true)
            .setContentIntent(openApp(ctx, page, 300 + id, run))
            .build()
        try { (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(id, n) } catch (_: Exception) {}
    }

    fun cancel(ctx: Context, id: Int) {
        try { (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(id) } catch (_: Exception) {}
    }

    /** Cartão fixo "Boost na notificação" (Boost · Limpar · Monitor). */
    fun boostCard(ctx: Context, text: String? = null) {
        if (!OrbitPrefs.bool(ctx, "notif.boost")) { cancel(ctx, ID_BOOST); return }
        if (!canPost(ctx)) return
        val n = builder(ctx, CH_BOOST)
            .setContentTitle("Orbit · Boost rápido")
            .setContentText(text ?: "Libere RAM, limpe o lixo ou ligue o monitor")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
            .setContentIntent(openApp(ctx, "boost", 401))
            .addAction(Notification.Action.Builder(Icon.createWithResource(ctx, R.drawable.ic_tile_boost), "Boost", boostIntent(ctx, 402)).build())
            .addAction(Notification.Action.Builder(Icon.createWithResource(ctx, R.drawable.ic_stat_orbit), "Limpar", action(ctx, ActionReceiver.CLEAN, 403)).build())
            .addAction(Notification.Action.Builder(Icon.createWithResource(ctx, R.drawable.ic_stat_orbit),
                if (MonitorService.running) "Monitor: desligar" else "Monitor", action(ctx, ActionReceiver.MON_TOGGLE, 404)).build())
            .build()
        try { (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(ID_BOOST, n) } catch (_: Exception) {}
    }
}
