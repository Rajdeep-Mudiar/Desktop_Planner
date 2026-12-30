package com.lifeos.mobile

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    webView.addJavascriptInterface(AndroidBridge(this), "LifeOsAndroid")
    webView.setDownloadListener { url, _, _, _, _ ->
      openExternalUrl(url)
    }
  }

  private fun openExternalUrl(url: String) {
    try {
      val parsed = Uri.parse(url)
      if (parsed.scheme == "https" || parsed.scheme == "http") {
        val intent = Intent(Intent.ACTION_VIEW, parsed)
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startActivity(intent)
      }
    } catch (_: Exception) {
      // ignore invalid URLs or missing browser handler
    }
  }

  private class AndroidBridge(private val activity: MainActivity) {
    @JavascriptInterface
    fun openExternal(url: String) {
      activity.runOnUiThread {
        activity.openExternalUrl(url)
      }
    }
  }
}
