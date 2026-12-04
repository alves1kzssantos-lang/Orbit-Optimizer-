package com.orbit.optimizer

import android.content.Context
import com.orbit.license.OrbitKey
import com.orbit.license.OrbitKeys
import org.json.JSONObject

/**
 * Plano ativo do aparelho.
 *
 * Fica nas preferências do app (fora do alcance da página), então ninguém
 * libera um plano mexendo no armazenamento da interface. A key é conferida
 * de novo toda vez que o app abre.
 */
class LicenseStore(context: Context) {

    private val prefs = context.getSharedPreferences("orbit_license", Context.MODE_PRIVATE)

    fun current(): JSONObject {
        val saved = prefs.getString(KEY, null) ?: return free()
        if (saved == MASTER) return master()
        val today = OrbitKeys.today()
        val k = OrbitKeys.parse(saved) ?: return free().put("warning", "invalid")
        if (k.expired(today)) return free().put("warning", "expired").put("expiredPlan", k.plan)
        return describe(k, today)
    }

    /** Ativa uma key ou a chave mestre. Resposta: plano + ok (+ reason quando falha). */
    fun activate(input: String): JSONObject {
        val k = OrbitKeys.parse(input)
        if (k != null) {
            val today = OrbitKeys.today()
            if (k.expired(today)) return JSONObject().put("ok", false).put("reason", "expired")
            prefs.edit().putString(KEY, k.formatted).apply()
            return describe(k, today).put("ok", true)
        }
        if (OrbitKeys.isMaster(input)) {
            prefs.edit().putString(KEY, MASTER).apply()
            return master().put("ok", true)
        }
        return JSONObject().put("ok", false).put("reason", "invalid")
    }

    fun remove() {
        prefs.edit().remove(KEY).apply()
    }

    private fun describe(k: OrbitKey, today: Int): JSONObject = JSONObject()
        .put("plan", k.plan)
        .put("permanent", k.permanent)
        .put("expiryDay", k.expiryDay)
        .put("daysLeft", if (k.permanent) -1 else k.expiryDay - today)
        .put("id", k.id)
        .put("key", k.formatted)
        .put("master", false)

    private fun master(): JSONObject = JSONObject()
        .put("plan", "dev")
        .put("permanent", true)
        .put("daysLeft", -1)
        .put("id", 0)
        .put("key", "")
        .put("master", true)

    private fun free(): JSONObject = JSONObject().put("plan", "free").put("permanent", true).put("daysLeft", -1).put("key", "")

    private companion object {
        const val KEY = "key"
        const val MASTER = "MASTER"
    }
}
