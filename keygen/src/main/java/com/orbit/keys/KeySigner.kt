package com.orbit.keys

import android.util.Base64
import org.json.JSONObject
import java.security.KeyFactory
import java.security.MessageDigest
import java.security.PrivateKey
import java.security.Signature
import java.security.spec.PKCS8EncodedKeySpec
import java.security.spec.X509EncodedKeySpec

/**
 * Cria e confere keys do Orbit.
 *
 * Key:  ORB1.<conteúdo base64url>.<assinatura base64url>
 * Assinatura: ECDSA P-256 / SHA-256 em formato r||s (64 bytes) sobre "ORB1.<conteúdo>".
 * O Orbit Optimizer confere com a chave pública (OrbitLicense.kt) e o WebCrypto.
 */
object KeySigner {

    private const val PREFIX = "ORB1"
    private const val PUBLIC_KEY_B64 =
        "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE0me6mQYx5EKDw3RWJS3XAErXk+y7c6QubqnQsKX5M2LKBesTTd3AuHXzZz2MZ1RrOeq52S9RJavhUcAK/d2E1w=="

    /** Chave privada vinda do build (segredo do GitHub). null se não foi configurada. */
    private val privateKey: PrivateKey? by lazy {
        try {
            if (BuildConfig.SIGNING_KEY.isBlank()) null
            else KeyFactory.getInstance("EC")
                .generatePrivate(PKCS8EncodedKeySpec(Base64.decode(BuildConfig.SIGNING_KEY, Base64.NO_WRAP)))
        } catch (_: Exception) {
            null
        }
    }

    fun canSign(): Boolean = privateKey != null

    /** Assina o conteúdo (JSON) e devolve a key pronta, ou null se não for possível. */
    fun sign(payloadJson: String): String? {
        val pk = privateKey ?: return null
        return try {
            val body = b64url(JSONObject(payloadJson).toString().toByteArray(Charsets.UTF_8))
            val signed = "$PREFIX.$body"
            val s = Signature.getInstance("SHA256withECDSA")
            s.initSign(pk)
            s.update(signed.toByteArray(Charsets.US_ASCII))
            val raw = derToRaw(s.sign())
            // confere antes de entregar: uma key ruim nunca sai daqui
            if (verify("$signed.${b64url(raw)}") == null) null else "$signed.${b64url(raw)}"
        } catch (_: Exception) {
            null
        }
    }

    /** Conteúdo da key se a assinatura for válida; null caso contrário. */
    fun verify(input: String): JSONObject? = try {
        val key = input.trim().replace(Regex("\\s+"), "")
        val parts = key.split('.')
        if (parts.size != 3 || parts[0] != PREFIX) {
            null
        } else {
            val sig = unb64url(parts[2])
            if (sig.size != 64) {
                null
            } else {
                val pub = KeyFactory.getInstance("EC")
                    .generatePublic(X509EncodedKeySpec(Base64.decode(PUBLIC_KEY_B64, Base64.NO_WRAP)))
                val v = Signature.getInstance("SHA256withECDSA")
                v.initVerify(pub)
                v.update("$PREFIX.${parts[1]}".toByteArray(Charsets.US_ASCII))
                if (v.verify(rawToDer(sig))) JSONObject(String(unb64url(parts[1]), Charsets.UTF_8)) else null
            }
        }
    } catch (_: Exception) {
        null
    }

    fun sha256(text: String): String =
        MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }

    private fun b64url(b: ByteArray): String =
        Base64.encodeToString(b, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)

    private fun unb64url(s: String): ByteArray =
        Base64.decode(s, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)

    /** DER (saída do Java) → r||s com 32 bytes cada. */
    private fun derToRaw(der: ByteArray): ByteArray {
        var i = 2 // 0x30 + tamanho (sempre < 128 para P-256)
        fun next(): ByteArray {
            require(der[i] == 0x02.toByte())
            val len = der[i + 1].toInt()
            val v = der.copyOfRange(i + 2, i + 2 + len)
            i += 2 + len
            var k = 0
            while (k < v.size && v[k] == 0.toByte()) k++
            val t = v.copyOfRange(k, v.size)
            return ByteArray(32 - t.size) + t
        }
        val r = next()
        val s = next()
        return r + s
    }

    /** r||s → DER. */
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
