package com.orbit.optimizer

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import org.json.JSONObject

/**
 * Boost de RAM.
 *
 * Android 7–13: encerra processos em segundo plano de outros apps
 * (ActivityManager.killBackgroundProcesses) e mede a RAM livre antes e depois.
 *
 * Android 14+: o sistema só deixa um app encerrar os próprios processos.
 * Aqui o Boost não consegue fechar outros apps; quem fecha é o Assistente
 * (AssistService), que toca em "Forçar parada" na tela de cada app.
 */
object Booster {

    val limited: Boolean get() = Build.VERSION.SDK_INT >= 34

    /** Encerra processos em segundo plano. Devolve quantos pacotes foram pedidos (0 no Android 14+). */
    fun kill(ctx: Context, all: Boolean, except: Set<String>): Int {
        if (limited) return 0
        val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val list = if (all) Sys.installed(ctx) else Sys.launchable(ctx)
        var n = 0
        for (ai in list) {
            if (ai.packageName in except) continue
            try { am.killBackgroundProcesses(ai.packageName); n++ } catch (_: Exception) {}
        }
        return n
    }

    /**
     * Executa e mede (espera 2 s para o sistema assentar). Chamar fora da thread principal.
     * [withOwnCache] também apaga o cache do próprio Orbit (usado pelo bloco, widget e notificação).
     */
    fun run(ctx: Context, all: Boolean = false, except: Set<String> = emptySet(), withOwnCache: Boolean = false): JSONObject {
        val before = Sys.mem(ctx).avail
        val n = kill(ctx, all, except)
        val own = if (withOwnCache) Sys.clearOwnCache(ctx) else 0L
        try { Thread.sleep(2000) } catch (_: InterruptedException) {}
        val after = Sys.mem(ctx).avail
        val res = JSONObject()
            .put("before", before).put("after", after)
            .put("freed", maxOf(0L, after - before))
            .put("apps", n).put("limited", limited).put("ownCache", own)
            .put("at", System.currentTimeMillis())
        OrbitPrefs.setStr(ctx, "boost.last", res.toString())
        return res
    }

    /** Texto curto do resultado para toast, bloco e notificação. */
    fun summary(r: JSONObject): String =
        if (r.optBoolean("limited")) "Android 14+: use o Boost profundo na tela Boost"
        else "+" + Sys.fmt(r.optLong("freed")) + " de RAM livre · " + r.optInt("apps") + " apps verificados"
}
