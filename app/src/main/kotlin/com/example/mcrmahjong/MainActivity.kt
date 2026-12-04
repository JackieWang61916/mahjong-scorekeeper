package com.example.mcrmahjong

import android.app.Activity
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader

class MainActivity : Activity() {
  private lateinit var webView: WebView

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
        override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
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
    webView.loadUrl(H5_ENTRY_URL)
  }

  @Deprecated("Use the predictive back APIs when this app adopts them.")
  override fun onBackPressed() {
    if (webView.canGoBack()) {
      webView.goBack()
    } else {
      super.onBackPressed()
    }
  }

  override fun onDestroy() {
    webView.stopLoading()
    webView.webChromeClient = null
    webView.destroy()
    super.onDestroy()
  }

  private companion object {
    val HOME_BACKGROUND = Color.rgb(247, 248, 250)
    const val H5_ENTRY_URL = "https://appassets.androidplatform.net/index.html"
  }
}
