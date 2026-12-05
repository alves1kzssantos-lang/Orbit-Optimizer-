package com.orbit.optimizer

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

/**
 * Preferências nativas da versão 4 (monitor, automações, alertas, sessões de jogo).
 * Ficam no Android porque o serviço do monitor, os jobs, o widget e o bloco de
 * configurações rápidas rodam sem a interface aberta.
 *
 * Chaves usadas:
 *  mon.cfg        configuração do monitor flutuante (JSON)
 *  job.<nome>     automação ligada/desligada
 *  alert.<nome>   alerta ligado/desligado
 *  boot.<nome>    rotina ao ligar / após atualização do sistema
 *  last.<nome>    última execução (ms) · res.<nome> resultado em texto
 *  al.<nome>      último aviso enviado (ms), para não repetir
 *  sessions       sessões de jogo (lista JSON)
 *  appheat        temperatura média por app (JSON)
 *  clean.hist     limpezas feitas (lista JSON)
 *  games.extra / games.hidden   ajustes da lista de jogos
 *  gp.<pacote>    perfil salvo de um jogo
 */
object OrbitPrefs {
    private const val FILE = "orbit_prefs"

    fun sp(ctx: Context): SharedPreferences =
        ctx.applicationContext.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    fun bool(ctx: Context, key: String, def: Boolean = false): Boolean = sp(ctx).getBoolean(key, def)
    fun setBool(ctx: Context, key: String, v: Boolean) = sp(ctx).edit().putBoolean(key, v).apply()
    fun long(ctx: Context, key: String, def: Long = 0L): Long = sp(ctx).getLong(key, def)
    fun setLong(ctx: Context, key: String, v: Long) = sp(ctx).edit().putLong(key, v).apply()
    fun str(ctx: Context, key: String): String? = sp(ctx).getString(key, null)
    fun setStr(ctx: Context, key: String, v: String?) = sp(ctx).edit().putString(key, v).apply()

    fun obj(ctx: Context, key: String): JSONObject =
        try { JSONObject(str(ctx, key) ?: "{}") } catch (_: Exception) { JSONObject() }

    fun arr(ctx: Context, key: String): JSONArray =
        try { JSONArray(str(ctx, key) ?: "[]") } catch (_: Exception) { JSONArray() }

    fun setObj(ctx: Context, key: String, v: JSONObject) = setStr(ctx, key, v.toString())
    fun setArr(ctx: Context, key: String, v: JSONArray) = setStr(ctx, key, v.toString())

    /** Acrescenta no fim de uma lista JSON e mantém só os últimos [max] itens. */
    @Synchronized
    fun push(ctx: Context, key: String, item: JSONObject, max: Int) {
        val a = arr(ctx, key)
        a.put(item)
        val out = JSONArray()
        for (i in maxOf(0, a.length() - max) until a.length()) out.put(a.get(i))
        setArr(ctx, key, out)
    }

    /** Conjunto de textos guardado como lista JSON. */
    fun set(ctx: Context, key: String): MutableSet<String> {
        val a = arr(ctx, key)
        val out = HashSet<String>()
        for (i in 0 until a.length()) a.optString(i).takeIf { it.isNotEmpty() }?.let { out.add(it) }
        return out
    }

    fun putSet(ctx: Context, key: String, v: Set<String>) = setArr(ctx, key, JSONArray(v.toList()))

    /** Marca a execução de uma rotina (mostrada na tela Automação). */
    fun ran(ctx: Context, key: String, result: String) {
        sp(ctx).edit().putLong("last.$key", System.currentTimeMillis()).putString("res.$key", result).apply()
    }
}
