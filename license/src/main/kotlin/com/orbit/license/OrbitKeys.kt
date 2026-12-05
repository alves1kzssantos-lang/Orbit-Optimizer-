package com.orbit.license

import java.security.MessageDigest
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

/** Conteúdo de uma key válida. */
data class OrbitKey(
    /** sig, prm, ult ou dev */
    val plan: String,
    /** Dia de vencimento (dias desde 01/01/1970, UTC). 0 = permanente. */
    val expiryDay: Int,
    /** Número único da key (0 a 1.048.575), o mesmo que aparece no histórico do Orbit Keys. */
    val id: Int,
    /** Key no formato XXXX-XXXX-XXXX-XXXX */
    val formatted: String
) {
    val permanent: Boolean get() = expiryDay == 0
    fun expired(today: Int): Boolean = !permanent && expiryDay < today
}

/**
 * Keys curtas do Orbit: XXXX-XXXX-XXXX-XXXX (16 caracteres, base32 Crockford = 80 bits).
 *
 * 40 bits de conteúdo: versão (2) · plano (3) · vencimento (15) · id (20)
 * 40 bits de autenticação: HMAC-SHA256 truncado.
 * O conteúdo vai embaralhado com uma máscara derivada da autenticação, então a key
 * inteira parece aleatória. Uma key digitada errada ou inventada é recusada
 * (chance de acerto ao acaso: 1 em 1 trilhão).
 *
 * A "chave mestre" (dev) é guardada só como PBKDF2, nunca em texto.
 */
object OrbitKeys {

    /** 01/01/2026 em dias desde 1970. */
    const val BASE_DAY = 20454
    val PLANS = listOf("", "sig", "prm", "ult", "dev")

    private const val ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
    private const val VERSION = 1L
    private const val MASTER_SALT = "orbit-master-v1"
    private const val MASTER_ITERATIONS = 30_000
    private const val MASTER_HASH = "544891475d368a7179049f656ef555371690e48492815e90c352e434066282ca"

    fun today(nowMillis: Long = System.currentTimeMillis()): Int = (nowMillis / 86_400_000L).toInt()

    /** Aceita minúsculas, espaços, traços e confusões comuns (O→0, I/L→1). */
    fun normalize(input: String): String = buildString {
        for (c in input.uppercase()) {
            when {
                c == 'O' -> append('0')
                c == 'I' || c == 'L' -> append('1')
                c in '0'..'9' || c in 'A'..'Z' -> append(c)
            }
        }
    }

    fun format(raw: String): String = raw.chunked(4).joinToString("-")

    /** Cria uma key. expiryDay = 0 para permanente. */
    fun create(plan: String, expiryDay: Int, id: Int): String {
        val p = PLANS.indexOf(plan)
        require(p in 1..4) { "plano inválido: $plan" }
        val exp = if (expiryDay == 0) 0 else expiryDay - BASE_DAY
        require(expiryDay == 0 || exp in 1 until (1 shl 15)) { "vencimento fora do intervalo" }
        require(id in 0 until (1 shl 20)) { "id fora do intervalo" }
        val v = (VERSION shl 38) or (p.toLong() shl 35) or (exp.toLong() shl 20) or id.toLong()
        val payload = ByteArray(5) { i -> (v ushr (8 * (4 - i))).toByte() }
        val m = mac(payload)
        return format(encode(xor(payload, mask(m)) + m))
    }

    /** Confere uma key. null = inválida (digitada errado, alterada ou inventada). */
    fun parse(input: String): OrbitKey? {
        val s = normalize(input)
        if (s.length != 16) return null
        val b = decode(s) ?: return null
        val m = b.copyOfRange(5, 10)
        val payload = xor(b.copyOfRange(0, 5), mask(m))
        if (!MessageDigest.isEqual(mac(payload), m)) return null
        var v = 0L
        for (x in payload) v = (v shl 8) or (x.toLong() and 0xFF)
        if ((v ushr 38) != VERSION) return null
        val p = ((v ushr 35) and 7L).toInt()
        val exp = ((v ushr 20) and 0x7FFFL).toInt()
        val id = (v and 0xFFFFFL).toInt()
        if (p !in 1..4) return null
        return OrbitKey(PLANS[p], if (exp == 0) 0 else BASE_DAY + exp, id, format(s))
    }

    /** true se o texto for a chave mestre (plano Dev). Maiúsculas e espaços nas pontas são ignorados. */
    fun isMaster(input: String): Boolean {
        val pw = input.trim().lowercase()
        if (pw.isEmpty() || pw.length > 64) return false
        val h = pbkdf2(pw.toByteArray(Charsets.UTF_8), MASTER_SALT.toByteArray(Charsets.US_ASCII), MASTER_ITERATIONS)
        return MessageDigest.isEqual(h, hex(MASTER_HASH))
    }

    // ---------- base32 Crockford (80 bits ↔ 16 caracteres) ----------

    private fun encode(b: ByteArray): String {
        val sb = StringBuilder()
        var buf = 0
        var bits = 0
        for (x in b) {
            buf = (buf shl 8) or (x.toInt() and 0xFF)
            bits += 8
            while (bits >= 5) {
                bits -= 5
                sb.append(ALPHABET[(buf shr bits) and 31])
            }
            buf = buf and ((1 shl bits) - 1)
        }
        return sb.toString()
    }

    private fun decode(s: String): ByteArray? {
        val out = ByteArray(10)
        var buf = 0
        var bits = 0
        var k = 0
        for (c in s) {
            val i = ALPHABET.indexOf(c)
            if (i < 0) return null
            buf = (buf shl 5) or i
            bits += 5
            if (bits >= 8) {
                bits -= 8
                out[k++] = (buf shr bits).toByte()
                buf = buf and ((1 shl bits) - 1)
            }
        }
        return if (k == 10) out else null
    }

    // ---------- criptografia ----------

    private fun hmac(data: ByteArray): ByteArray {
        val m = Mac.getInstance("HmacSHA256")
        m.init(SecretKeySpec(Secret.key(), "HmacSHA256"))
        return m.doFinal(data)
    }

    private fun mac(payload: ByteArray): ByteArray = hmac("ORBK".toByteArray(Charsets.US_ASCII) + payload).copyOf(5)

    private fun mask(m: ByteArray): ByteArray = hmac("ORBX".toByteArray(Charsets.US_ASCII) + m).copyOf(5)

    private fun xor(a: ByteArray, b: ByteArray): ByteArray = ByteArray(a.size) { (a[it].toInt() xor b[it].toInt()).toByte() }

    /** PBKDF2-HMAC-SHA256 com 1 bloco (32 bytes). Feito à mão: funciona em todo Android 7+. */
    private fun pbkdf2(pw: ByteArray, salt: ByteArray, iterations: Int): ByteArray {
        val mac = Mac.getInstance("HmacSHA256")
        mac.init(SecretKeySpec(pw, "HmacSHA256"))
        var u = mac.doFinal(salt + byteArrayOf(0, 0, 0, 1))
        val t = u.copyOf()
        repeat(iterations - 1) {
            u = mac.doFinal(u)
            for (i in t.indices) t[i] = (t[i].toInt() xor u[i].toInt()).toByte()
        }
        return t
    }

    private fun hex(s: String): ByteArray = ByteArray(s.length / 2) { s.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
}
