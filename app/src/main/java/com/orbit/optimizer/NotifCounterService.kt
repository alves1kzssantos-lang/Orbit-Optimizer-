package com.orbit.optimizer

import android.app.Notification
import android.content.Context
import android.os.SystemClock
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Conta quantas notificações cada app manda (tela "Notificam demais").
 * Só conta: não lê o texto das notificações e não guarda conteúdo.
 * Atualizações da mesma notificação (barra de progresso etc.) contam uma vez a cada 5 min.
 */
class NotifCounterService : NotificationListenerService() {

    companion object {
        @Volatile var instance: NotifCounterService? = null
            private set

        private const val KEY = "notif.days"

        private fun day(ms: Long): String = SimpleDateFormat("yyyyMMdd", Locale.US).format(Date(ms))

        /** {hoje:{pkg:n}, semana:{pkg:n}} com nomes dos apps. */
        fun counts(ctx: Context): JSONObject {
            instance?.flush()
            val days = OrbitPrefs.obj(ctx, KEY)
            val today = day(System.currentTimeMillis())
            val week = HashMap<String, Int>()
            val tod = HashMap<String, Int>()
            val it = days.keys()
            while (it.hasNext()) {
                val d = it.next()
                val o = days.optJSONObject(d) ?: continue
                val ks = o.keys()
                while (ks.hasNext()) {
                    val pkg = ks.next()
                    val n = o.optInt(pkg)
                    week[pkg] = (week[pkg] ?: 0) + n
                    if (d == today) tod[pkg] = (tod[pkg] ?: 0) + n
                }
            }
            val arr = JSONArray()
            for ((pkg, n) in week.entries.sortedByDescending { it.value }.take(40)) {
                arr.put(JSONObject().put("pkg", pkg).put("label", Sys.label(ctx, pkg)).put("week", n).put("today", tod[pkg] ?: 0))
            }
            return JSONObject().put("apps", arr).put("days", days.length())
        }

        fun clearAll(): Boolean = try { instance?.cancelAllNotifications(); instance != null } catch (_: Exception) { false }
    }

    private val pending = HashMap<String, Int>()
    private val seen = HashMap<String, Long>()
    private var lastFlush = 0L

    override fun onListenerConnected() {
        super.onListenerConnected()
        instance = this
    }

    override fun onListenerDisconnected() {
        flush()
        instance = null
        super.onListenerDisconnected()
    }

    override fun onDestroy() {
        flush()
        instance = null
        super.onDestroy()
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val s = sbn ?: return
        if (s.isOngoing || s.packageName == packageName) return
        if ((s.notification.flags and Notification.FLAG_GROUP_SUMMARY) != 0) return
        val now = SystemClock.elapsedRealtime()
        synchronized(pending) {
            val prev = seen[s.key]
            if (prev != null && now - prev < 5 * 60_000L) return
            seen[s.key] = now
            if (seen.size > 600) seen.clear()
            pending[s.packageName] = (pending[s.packageName] ?: 0) + 1
        }
        if (now - lastFlush > 20_000L) flush()
    }

    fun flush() {
        val copy: Map<String, Int>
        synchronized(pending) {
            if (pending.isEmpty()) return
            copy = HashMap(pending)
            pending.clear()
        }
        lastFlush = SystemClock.elapsedRealtime()
        val ctx = applicationContext
        val days = OrbitPrefs.obj(ctx, KEY)
        val today = day(System.currentTimeMillis())
        val o = days.optJSONObject(today) ?: JSONObject()
        for ((pkg, n) in copy) o.put(pkg, o.optInt(pkg) + n)
        days.put(today, o)
        // mantém só os últimos 7 dias
        val keys = ArrayList<String>()
        val it = days.keys()
        while (it.hasNext()) keys.add(it.next())
        keys.sorted().dropLast(7).forEach { days.remove(it) }
        OrbitPrefs.setObj(ctx, KEY, days)
    }
}
