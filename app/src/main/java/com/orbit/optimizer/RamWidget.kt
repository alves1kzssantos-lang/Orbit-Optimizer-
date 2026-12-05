package com.orbit.optimizer

import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.widget.RemoteViews
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Widget de RAM na tela inicial: uso atual, armazenamento, temperatura e botão Boost. */
class RamWidget : AppWidgetProvider() {

    companion object {
        fun updateAll(ctx: Context) {
            val mgr = try { AppWidgetManager.getInstance(ctx) } catch (_: Exception) { null } ?: return
            val ids = try { mgr.getAppWidgetIds(ComponentName(ctx, RamWidget::class.java)) } catch (_: Exception) { null }
            if (ids == null || ids.isEmpty()) return
            try { mgr.updateAppWidget(ids, build(ctx)) } catch (_: Exception) {}
        }

        fun build(ctx: Context): RemoteViews {
            val v = RemoteViews(ctx.packageName, R.layout.widget_ram)
            val m = Sys.mem(ctx)
            val s = Sys.storage()
            val b = Sys.bat(ctx)
            v.setTextViewText(R.id.w_ram, m.usedPct.toString() + "%")
            v.setProgressBar(R.id.w_bar, 100, m.usedPct, false)
            v.setTextViewText(R.id.w_info, Sys.fmt(m.avail) + " livres de " + Sys.fmt(m.total))
            v.setTextViewText(R.id.w_sto, "Armaz. " + Sys.fmt(s[0]) + " livres" + (b.tempC?.let { " · " + Sys.fmtC(it) + " °C" } ?: ""))
            v.setTextViewText(R.id.w_time, SimpleDateFormat("HH:mm", Locale.US).format(Date()))
            v.setOnClickPendingIntent(R.id.w_boost, Notifier.boostIntent(ctx, 701))
            v.setOnClickPendingIntent(R.id.w_head, Notifier.openApp(ctx, "home", 702))
            return v
        }
    }

    override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) {
        try { mgr.updateAppWidget(ids, build(ctx)) } catch (_: Exception) {}
    }
}
