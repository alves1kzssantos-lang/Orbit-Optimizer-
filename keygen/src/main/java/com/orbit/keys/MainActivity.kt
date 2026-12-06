package com.orbit.keys

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import com.orbit.license.OrbitKeys
import org.json.JSONObject
import java.security.SecureRandom

/**
 * Orbit Keys — gera as keys do Orbit Optimizer.
 * A interface fica em assets/ (index.html, js/keys.js); as keys são criadas pelo módulo :license.
 */
class MainActivity : Activity() {

    private lateinit var web: WebView

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // sem prints da tela e sem prévia no app de recentes: as keys ficam protegidas
        window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)

        web = WebView(this)
        setContentView(web)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url?.toString() ?: return false
                return url.startsWith("http://") || url.startsWith("https://")
            }
        }
        web.addJavascriptInterface(Bridge(), "KeysNative")
        web.loadUrl("file:///android_asset/index.html")
    }

    @Deprecated("Deprecated in Java")
    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else super.onBackPressed()
    }

    inner class Bridge {
        private val rnd = SecureRandom()

        /** Senha de acesso do gerador = chave mestre (conferida por hash, nunca em texto). */
        @JavascriptInterface
        fun unlock(password: String): Boolean = try { OrbitKeys.isMaster(password) } catch (_: Exception) { false }

        /** Cria uma key. expiryDay = 0 para permanente. Devolve {key, id} ou {"error":…}. */
        @JavascriptInterface
        fun create(plan: String, expiryDay: Int): String = try {
            val id = rnd.nextInt(1 shl 20)
            val key = OrbitKeys.create(plan, expiryDay, id)
            JSONObject().put("key", key).put("id", id).toString()
        } catch (e: Exception) {
            JSONObject().put("error", e.message ?: "erro").toString()
        }

        /** Confere uma key: {plan, expiryDay, id, key} ou {"error":"invalid"}. */
        @JavascriptInterface
        fun verify(key: String): String {
            val k = OrbitKeys.parse(key) ?: return JSONObject().put("error", "invalid").toString()
            return JSONObject().put("plan", k.plan).put("expiryDay", k.expiryDay).put("id", k.id).put("key", k.formatted).toString()
        }

        @JavascriptInterface
        fun today(): Int = OrbitKeys.today()

        @JavascriptInterface
        fun copy(text: String) {
            runOnUiThread {
                val cb = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                cb.setPrimaryClip(ClipData.newPlainText("Orbit key", text))
            }
        }

        @JavascriptInterface
        fun share(text: String) {
            runOnUiThread {
                val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
                try { startActivity(Intent.createChooser(send, "Enviar key")) } catch (_: Exception) {}
            }
        }
    }
}
