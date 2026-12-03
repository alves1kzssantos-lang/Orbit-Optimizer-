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
import org.json.JSONObject

/**
 * Orbit Keys — gera as keys do Orbit Optimizer.
 * A interface fica em assets/ (index.html, js/keys.js); a assinatura é feita aqui (KeySigner).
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
        @JavascriptInterface
        fun canSign(): Boolean = KeySigner.canSign()

        /** Recebe o conteúdo em JSON e devolve a key ("" se falhar). */
        @JavascriptInterface
        fun sign(payloadJson: String): String = KeySigner.sign(payloadJson) ?: ""

        /** Devolve o conteúdo da key em JSON, ou {"error":"invalid"}. */
        @JavascriptInterface
        fun verify(key: String): String =
            KeySigner.verify(key)?.toString() ?: JSONObject().put("error", "invalid").toString()

        @JavascriptInterface
        fun sha256(text: String): String = KeySigner.sha256(text)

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
