package com.orbit.optimizer

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import org.json.JSONObject

/**
 * Orbit Optimizer — casca nativa que carrega o app web embutido
 * (file:///android_asset/index.html). O plano vem de uma key assinada
 * (OrbitLicense); as telas ficam em assets/ (index.html, css/, js/).
 * A leitura do aparelho e as ações reais ficam em OrbitBridge.
 */
class MainActivity : Activity() {

    private lateinit var web: WebView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private val fileReq = 1001

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        web = WebView(this)
        setContentView(web)

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = true
            allowContentAccess = true
            cacheMode = WebSettings.LOAD_DEFAULT
        }

        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?, request: WebResourceRequest?
            ): Boolean {
                val url = request?.url?.toString() ?: return false
                return if (url.startsWith("http://") || url.startsWith("https://")) {
                    try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } catch (_: Exception) {}
                    true
                } else false
            }

            // Se o Android fechar o motor da tela em segundo plano (falta de memória),
            // o app não pode cair junto: recria a tela e continua.
            override fun onRenderProcessGone(view: WebView?, detail: android.webkit.RenderProcessGoneDetail?): Boolean {
                try { recreate() } catch (_: Exception) {}
                return true
            }
        }

        web.webChromeClient = object : WebChromeClient() {
            // Sem isto o WebView desenha um ícone cinza de "reproduzir" antes do vídeo de abertura.
            override fun getDefaultVideoPoster(): Bitmap =
                Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888)

            override fun onShowFileChooser(
                webView: WebView?,
                callback: ValueCallback<Array<Uri>>?,
                params: FileChooserParams?
            ): Boolean {
                filePathCallback?.onReceiveValue(null)
                filePathCallback = callback
                val intent = try {
                    params?.createIntent()
                } catch (_: Exception) { null } ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                    type = "image/*"
                    addCategory(Intent.CATEGORY_OPENABLE)
                }
                return try {
                    startActivityForResult(intent, fileReq); true
                } catch (_: Exception) {
                    filePathCallback = null; false
                }
            }
        }

        // Dados e ações reais do aparelho, acessíveis no JS como window.OrbitNative
        web.addJavascriptInterface(OrbitBridge(this, web), "OrbitNative")
        // Versão 4: limpeza, monitor, automações, Assistente e ferramentas (window.OrbitPro)
        web.addJavascriptInterface(ProBridge(this), "OrbitPro")

        takeLaunch(intent)
        Notifier.ensure(this)
        Automations.sync(this)
        Notifier.boostCard(this)

        web.loadUrl("file:///android_asset/index.html")
    }

    /** Tela pedida por atalho, notificação, bloco ou Assistente (extras "page" e "run"). */
    private fun takeLaunch(i: Intent?) {
        val page = i?.getStringExtra("page") ?: return
        ProBridge.launchPage = page
        ProBridge.launchRun = i.getStringExtra("run")
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val page = intent.getStringExtra("page") ?: return
        val run = intent.getStringExtra("run")
        ProBridge.launchPage = null
        ProBridge.launchRun = null
        web.evaluateJavascript("window.orbitGo&&orbitGo(" + JSONObject.quote(page) + "," + (if (run != null) JSONObject.quote(run) else "null") + ")", null)
    }

    override fun onResume() {
        super.onResume()
        // permissões podem ter mudado nas Configurações
        if (::web.isInitialized) web.evaluateJavascript("window.orbitResume&&orbitResume()", null)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        web.evaluateJavascript("window.orbitResume&&orbitResume()", null)
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (ProBridge.onResult(requestCode, resultCode, data)) {
            web.evaluateJavascript("window.orbitResume&&orbitResume()", null)
            return
        }
        if (requestCode == fileReq) {
            val cb = filePathCallback ?: return
            val result = if (resultCode == Activity.RESULT_OK && data?.data != null)
                arrayOf(data.data!!) else null
            cb.onReceiveValue(result)
            filePathCallback = null
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        // Voltar fecha janelas/telas internas; na tela inicial só manda o app para o
        // segundo plano (não encerra o Orbit nem o monitor).
        web.evaluateJavascript("window.orbitBack?orbitBack():false") { r ->
            if (r != "true") moveTaskToBack(true)
        }
    }
}
