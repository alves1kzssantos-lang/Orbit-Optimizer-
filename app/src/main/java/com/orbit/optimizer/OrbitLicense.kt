package com.orbit.optimizer

import android.util.Base64
import org.json.JSONObject
import java.security.KeyFactory
import java.security.Signature
import java.security.spec.X509EncodedKeySpec

/**
 * Verificação das keys do Orbit.
 *
 * Formato:  ORB1.<conteúdo em base64url>.<assinatura em base64url>
 * A assinatura é ECDSA P-256 / SHA-256 (r||s, 64 bytes) sobre o texto "ORB1.<conteúdo>".
 *
 * Aqui fica só a chave PÚBLICA: ela confere keys, mas não consegue criar.
 * A chave privada existe apenas no app Orbit Keys (vinda de um segredo do GitHub).
 */
object OrbitLicense {

    private const val PREFIX = "ORB1"
    private const val PUBLIC_KEY_B64 =
        "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE0me6mQYx5EKDw3RWJS3XAErXk+y7c6QubqnQsKX5M2LKBesTTd3AuHXzZz2MZ1RrOeq52S9RJavhUcAK/d2E1w=="

    /** Conteúdo da key se a assinatura for válida; null se a key for inválida ou alterada. */
    fun verify(input: String): JSONObject? = try {
        val key = input.trim().replace(Regex("\\s+"), "")
        val parts = key.split('.')
        if (parts.size != 3 || parts[0] != PREFIX) {
            null
        } else {
            val sig = b64url(parts[2])
            if (sig.size != 64) {
                null
            } else {
                val pub = KeyFactory.getInstance("EC")
                    .generatePublic(X509EncodedKeySpec(Base64.decode(PUBLIC_KEY_B64, Base64.NO_WRAP)))
                val v = Signature.getInstance("SHA256withECDSA")
                v.initVerify(pub)
                v.update("$PREFIX.${parts[1]}".toByteArray(Charsets.US_ASCII))
                if (v.verify(rawToDer(sig))) JSONObject(String(b64url(parts[1]), Charsets.UTF_8)) else null
            }
        }
    } catch (_: Exception) {
        null
    }

    private fun b64url(s: String): ByteArray =
        Base64.decode(s, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)

    /** r||s (64 bytes) → DER, que é o formato que o Signature do Java espera. */
    private fun rawToDer(raw: ByteArray): ByteArray {
        fun derInt(b: ByteArray): ByteArray {
            var i = 0
            while (i < b.size - 1 && b[i] == 0.toByte()) i++
            var v = b.copyOfRange(i, b.size)
            if (v[0].toInt() and 0x80 != 0) v = byteArrayOf(0) + v
            return byteArrayOf(0x02, v.size.toByte()) + v
        }
        val r = derInt(raw.copyOfRange(0, 32))
        val s = derInt(raw.copyOfRange(32, 64))
        return byteArrayOf(0x30, (r.size + s.size).toByte()) + r + s
    }
}
