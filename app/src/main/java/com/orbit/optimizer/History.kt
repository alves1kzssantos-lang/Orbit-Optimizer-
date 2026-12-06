package com.orbit.optimizer

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.Locale

/**
 * Histórico do aparelho para os gráficos de 24 h / 7 dias.
 * Uma linha por amostra em files/history.csv:
 *   ms, RAM em uso %, bateria °C, bateria %, livre (bytes), estado térmico, CPU °C, carregando
 * Amostras vêm do job "sampler" (a cada 15 min) e do monitor ligado (a cada 5 min).
 */
object History {
    private const val FILE = "history.csv"
    private const val KEEP = 2600 // ~7 dias com as duas fontes

    @Synchronized
    fun add(ctx: Context) {
        val m = Sys.mem(ctx)
        val b = Sys.bat(ctx)
        val s = Sys.storage()
        val cpuT = Sys.cpuTempC()
        val line = listOf(
            System.currentTimeMillis().toString(),
            m.usedPct.toString(),
            b.tempC?.let { String.format(Locale.US, "%.1f", it) } ?: "",
            b.level.toString(),
            s[0].toString(),
            (Sys.thermalStatus(ctx) ?: -1).toString(),
            cpuT?.let { String.format(Locale.US, "%.1f", it) } ?: "",
            if (b.charging) "1" else "0"
        ).joinToString(",")
        val f = File(ctx.filesDir, FILE)
        try {
            f.appendText(line + "\n")
            if (f.length() > 160_000) {
                val lines = f.readLines()
                if (lines.size > KEEP) f.writeText(lines.takeLast(KEEP * 3 / 4).joinToString("\n", postfix = "\n"))
            }
        } catch (_: Exception) {}
    }

    /** Amostras desde [sinceMs]: [ms, ram%, batC, bat%, livre, térmico, cpuC, carregando]. */
    @Synchronized
    fun read(ctx: Context, sinceMs: Long): JSONArray {
        val out = JSONArray()
        val f = File(ctx.filesDir, FILE)
        if (!f.exists()) return out
        try {
            f.forEachLine { l ->
                val p = l.split(',')
                val ts = p.getOrNull(0)?.toLongOrNull() ?: return@forEachLine
                if (ts < sinceMs) return@forEachLine
                out.put(JSONArray()
                    .put(ts)
                    .put(p.getOrNull(1)?.toIntOrNull() ?: JSONObject.NULL)
                    .put(p.getOrNull(2)?.toDoubleOrNull() ?: JSONObject.NULL)
                    .put(p.getOrNull(3)?.toIntOrNull() ?: JSONObject.NULL)
                    .put(p.getOrNull(4)?.toLongOrNull() ?: JSONObject.NULL)
                    .put(p.getOrNull(5)?.toIntOrNull() ?: JSONObject.NULL)
                    .put(p.getOrNull(6)?.toDoubleOrNull() ?: JSONObject.NULL)
                    .put(p.getOrNull(7) == "1"))
            }
        } catch (_: Exception) {}
        return out
    }

    fun clear(ctx: Context) { try { File(ctx.filesDir, FILE).delete() } catch (_: Exception) {} }
}
