package com.orbit.license

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.random.Random

/**
 * Os vetores abaixo foram gerados pela implementação de referência em Python
 * (mesmo segredo). Se este teste passa, o app e o gerador falam a mesma língua.
 */
class OrbitKeysTest {

    private val vectors = listOf(
        Triple("G1ZG-EBGY-YFVC-318T", OrbitKey("ult", 0, 1, "G1ZG-EBGY-YFVC-318T"), Triple("ult", 0, 1)),
        Triple("RGWR-XTV9-26KG-V4YX", OrbitKey("sig", 20854, 703710, "RGWR-XTV9-26KG-V4YX"), Triple("sig", 20854, 703710)),
        Triple("7ZAX-KFWT-Y1CP-BS2N", OrbitKey("dev", 0, 1048575, "7ZAX-KFWT-Y1CP-BS2N"), Triple("dev", 0, 1048575)),
        Triple("VREJ-G83M-V72W-XHHE", OrbitKey("prm", 53220, 12345, "VREJ-G83M-V72W-XHHE"), Triple("prm", 53220, 12345))
    )

    @Test
    fun confereVetoresDaReferencia() {
        for ((key, expected, _) in vectors) assertEquals(expected, OrbitKeys.parse(key))
    }

    @Test
    fun criaIgualAReferencia() {
        for ((key, _, input) in vectors) assertEquals(key, OrbitKeys.create(input.first, input.second, input.third))
    }

    @Test
    fun aceitaDigitacaoDescuidada() {
        assertEquals("G1ZG-EBGY-YFVC-318T", OrbitKeys.parse(" g1zg ebgy yfvc 318t ")?.formatted)
        assertEquals("RGWR-XTV9-26KG-V4YX", OrbitKeys.parse("rgwrxtv926kgv4yx")?.formatted)
        assertEquals("VREJ-G83M-V72W-XHHE", OrbitKeys.parse("VREJ-G83M-V72W-XHHE\n")?.formatted)
    }

    @Test
    fun recusaKeyAlterada() {
        assertNull(OrbitKeys.parse("G1ZG-EBGY-YFVC-318A"))
        assertNull(OrbitKeys.parse("G1ZG-EBGY-YFVC-318"))
        assertNull(OrbitKeys.parse(""))
        assertNull(OrbitKeys.parse("ORB1.abc.def"))
    }

    @Test
    fun recusaKeysAleatorias() {
        val alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
        val rnd = Random(42)
        var accepted = 0
        repeat(20_000) {
            val s = String(CharArray(16) { alphabet[rnd.nextInt(alphabet.length)] })
            if (OrbitKeys.parse(s) != null) accepted++
        }
        assertEquals(0, accepted)
    }

    @Test
    fun criaEConfereIdaEVolta() {
        val rnd = Random(7)
        repeat(500) {
            val plan = OrbitKeys.PLANS[1 + rnd.nextInt(4)]
            val exp = if (rnd.nextBoolean()) 0 else OrbitKeys.BASE_DAY + 1 + rnd.nextInt(30000)
            val id = rnd.nextInt(1 shl 20)
            val key = OrbitKeys.create(plan, exp, id)
            val k = OrbitKeys.parse(key)
            assertNotNull(k)
            assertEquals(plan, k!!.plan)
            assertEquals(exp, k.expiryDay)
            assertEquals(id, k.id)
        }
    }

    @Test
    fun chaveMestre() {
        assertTrue(OrbitKeys.isMaster("alves1kzs"))
        assertTrue(OrbitKeys.isMaster(" Alves1kzs "))
        assertFalse(OrbitKeys.isMaster("alves1kz"))
        assertFalse(OrbitKeys.isMaster(""))
        assertFalse(OrbitKeys.isMaster("G1ZG-EBGY-YFVC-318T"))
    }

    @Test
    fun vencimento() {
        val k = OrbitKeys.parse("RGWR-XTV9-26KG-V4YX")!!
        assertFalse(k.expired(20854))
        assertTrue(k.expired(20855))
        assertFalse(OrbitKeys.parse("G1ZG-EBGY-YFVC-318T")!!.expired(99999))
    }
}
