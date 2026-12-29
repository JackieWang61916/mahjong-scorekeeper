package com.example.mcrmahjong

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowInsets
import android.view.accessibility.AccessibilityManager
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import androidx.webkit.WebViewAssetLoader

class MainActivity : Activity() {
  private lateinit var webView: WebView
  private var unregisterBack: (() -> Unit)? = null
  private val matches = MatchChannel(this)
  private val accessibility by lazy { getSystemService(ACCESSIBILITY_SERVICE) as AccessibilityManager }
  private val explorationListener = AccessibilityManager.TouchExplorationStateChangeListener {
    syncTouchExploration()
  }

  private fun syncTouchExploration() {
    // A screen reader must be able to reach cards outside the visual viewport.
    val method = if (accessibility.isTouchExplorationEnabled) {
      "setAttribute('data-touch-exploration', '')"
    } else {
      "removeAttribute('data-touch-exploration')"
    }
    webView.evaluateJavascript(
      "document.documentElement.$method;" +
        "window.dispatchEvent(new Event('mcr-accessibility'));",
      null,
    )
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)

    window.statusBarColor = HOME_BACKGROUND
    window.navigationBarColor = HOME_BACKGROUND
    window.decorView.systemUiVisibility =
      View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR

    val assetLoader = WebViewAssetLoader.Builder()
      .addPathHandler(
        "/",
        WebViewAssetLoader.AssetsPathHandler(this),
      )
      .build()

    webView = WebView(this).apply {
      settings.javaScriptEnabled = true
      settings.domStorageEnabled = true
      settings.cacheMode = WebSettings.LOAD_DEFAULT
      settings.allowFileAccess = false
      settings.allowContentAccess = false
      settings.mediaPlaybackRequiresUserGesture = true
      webViewClient = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
          !request.isForMainFrame || request.url.toString().substringBefore('#') != H5_ENTRY_URL

        override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
          matches.detach()
        }

        override fun onPageFinished(view: WebView, url: String) {
          syncBackNavigation(view.url ?: url)
          if (url.substringBefore('#') == H5_ENTRY_URL) matches.attach(view, Uri.parse(H5_ORIGIN))
          if (accessibility.isTouchExplorationEnabled) syncTouchExploration()
        }

        override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
          syncBackNavigation(url)
          val route = Uri.parse(url).fragment?.substringBefore('?')
          window.statusBarColor = if (route.isNullOrEmpty() || route == "/") {
            HOME_BACKGROUND
          } else {
            Color.WHITE
          }
        }

        override fun shouldInterceptRequest(
          view: WebView,
          request: WebResourceRequest,
        ): WebResourceResponse? = assetLoader.shouldInterceptRequest(request.url)

        @Suppress("DEPRECATION")
        override fun shouldInterceptRequest(
          view: WebView,
          url: String,
        ): WebResourceResponse? = assetLoader.shouldInterceptRequest(Uri.parse(url))
      }
    }

    setContentView(webView)
    // Edge-to-edge WebViews can report a full visualViewport behind the keyboard.
    // Only the penalty form uses this cap. The table keeps its original dimensions.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      var lastIme = 0
      webView.setOnApplyWindowInsetsListener { view, insets ->
        val ime = insets.getInsets(WindowInsets.Type.ime()).bottom
        if (ime != lastIme) {
          lastIme = ime
          val visible = (view.rootView.height - ime) / resources.displayMetrics.density
          val height = if (ime > 0 && visible > 0) "${visible}px" else "100%"
          webView.evaluateJavascript(
            "document.documentElement.style.setProperty('--ime-viewport', '$height')",
            null,
          )
        }
        view.onApplyWindowInsets(insets)
      }
    }
    accessibility.addTouchExplorationStateChangeListener(explorationListener)
    webView.loadUrl(H5_ENTRY_URL)
  }

  private fun isHome(url: String?): Boolean {
    val route = url?.substringAfter('#', "")?.substringBefore('?')
    return route.isNullOrEmpty() || route == "/" || route == "/pages/index/index"
  }

  private fun syncBackNavigation(url: String) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
    // Hash navigation can leave canGoBack() false until a real touch. Modals
    // still need Back, including immediately after resuming a game.
    if (isHome(url)) {
      unregisterBack?.invoke()
      unregisterBack = null
    } else if (unregisterBack == null) {
      val dispatcher = onBackInvokedDispatcher
      val callback = OnBackInvokedCallback { backInPage() }
      dispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, callback)
      unregisterBack = { dispatcher.unregisterOnBackInvokedCallback(callback) }
    }
  }

  private fun backInPage() {
    webView.evaluateJavascript(
      "if(window.dispatchEvent(new Event('mcr-back',{cancelable:true}))){" +
        "if(history.length>1)history.back();else location.replace('#/');}",
      null,
    )
  }

  @SuppressLint("GestureBackNavigation") // API 26–32 fallback. API 33+ uses syncBackNavigation.
  @Deprecated("Legacy back button fallback")
  override fun onBackPressed() {
    if (!isHome(webView.url)) {
      backInPage()
    } else {
      super.onBackPressed()
    }
  }

  @Deprecated("The host uses the platform Activity result callback.")
  override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    super.onActivityResult(requestCode, resultCode, data)
    if (requestCode == MatchChannel.SAVE_DOCUMENT) matches.onDocumentResult(resultCode, data)
  }

  override fun onDestroy() {
    unregisterBack?.invoke()
    unregisterBack = null
    matches.detach()
    accessibility.removeTouchExplorationStateChangeListener(explorationListener)
    webView.stopLoading()
    webView.webChromeClient = null
    webView.destroy()
    super.onDestroy()
  }

  private companion object {
    val HOME_BACKGROUND = Color.rgb(247, 248, 250)
    const val H5_ORIGIN = "https://appassets.androidplatform.net"
    const val H5_ENTRY_URL = "$H5_ORIGIN/index.html"
  }
}
