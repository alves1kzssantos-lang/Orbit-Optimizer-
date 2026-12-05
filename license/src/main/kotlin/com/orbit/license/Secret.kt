package com.orbit.license

/**
 * Segredo das keys (HMAC-SHA256), guardado em duas metades misturadas.
 * Mesmo segredo no Orbit Optimizer (confere) e no Orbit Keys (cria).
 * Trocar este valor invalida TODAS as keys já vendidas.
 */
internal object Secret {
    private val a = byteArrayOf(88, 104, -11, 100, -124, -1, -22, 52, -62, -55, 16, 41, 49, -44, 5, -48, -16, -110, 29, 91, -120, -99, -113, 22, -64, -92, -10, 19, 28, 68, -94, 90)
    private val b = byteArrayOf(-107, -83, 54, -51, -22, -54, -71, 71, 82, 3, -111, -43, 36, 123, -90, -35, 125, 79, -22, -33, -39, 24, -96, -125, 9, 69, 71, 51, -128, -125, -9, 8)

    fun key(): ByteArray = ByteArray(32) { (a[it].toInt() xor b[it].toInt()).toByte() }
}
