package com.lifeos.mobile

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.atomic.AtomicBoolean

class MainActivity : TauriActivity() {
  private var bridgeWebView: WebView? = null
  private val cancelDownloadFlag = AtomicBoolean(false)
  private var pendingApkFile: File? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  override fun onResume() {
    super.onResume()
    // If user just granted "Install unknown apps" permission, resume native install automatically
    val pending = pendingApkFile
    if (pending != null && pending.exists() && canInstallPackages()) {
      pendingApkFile = null
      launchApkInstaller(pending)
    }
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    bridgeWebView = webView
    webView.addJavascriptInterface(AndroidBridge(this), "LifeOsAndroid")
    webView.setDownloadListener { url, _, _, _, _ ->
      openExternalUrl(url)
    }
  }

  private fun emitUpdateEvent(payload: JSONObject) {
    val wv = bridgeWebView ?: return
    val js = "window.__lifeOsUpdateCallback && window.__lifeOsUpdateCallback(${payload});"
    runOnUiThread {
      try {
        wv.evaluateJavascript(js, null)
      } catch (_: Exception) {
        // WebView not ready or destroyed
      }
    }
  }

  private fun canInstallPackages(): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      packageManager.canRequestPackageInstalls()
    } else {
      true
    }
  }

  private fun requestInstallPermissionAndNotify() {
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
        val intent = Intent(
          Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
          Uri.parse("package:$packageName")
        )
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startActivity(intent)
      }
    } catch (_: Exception) {
      // Fallback: let user open Settings manually
    }
    emitUpdateEvent(JSONObject().apply {
      put("state", "permission_required")
      put("message", "Allow 'Install unknown apps' for LIFE OS, then return to complete the update.")
    })
  }

  private fun launchApkInstaller(apkFile: File) {
    if (!apkFile.exists()) {
      emitUpdateEvent(JSONObject().apply {
        put("state", "error")
        put("message", "Downloaded update file could not be found.")
      })
      return
    }
    if (!canInstallPackages()) {
      pendingApkFile = apkFile
      requestInstallPermissionAndNotify()
      return
    }
    try {
      val uri = FileProvider.getUriForFile(this, "$packageName.fileprovider", apkFile)
      val intent = Intent(Intent.ACTION_VIEW).apply {
        setDataAndType(uri, "application/vnd.android.package-archive")
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      startActivity(intent)
      emitUpdateEvent(JSONObject().apply {
        put("state", "installing")
        put("progress", 100)
      })
    } catch (e: Exception) {
      emitUpdateEvent(JSONObject().apply {
        put("state", "error")
        put("message", "Could not start installer: ${e.localizedMessage ?: "unknown error"}")
      })
    }
  }

  private fun startApkDownload(rawUrl: String) {
    cancelDownloadFlag.set(false)
    pendingApkFile = null

    Thread {
      var conn: HttpURLConnection? = null
      var outFile: File? = null
      try {
        val parsed = Uri.parse(rawUrl)
        if (parsed.scheme != "https" && parsed.scheme != "http") {
          throw IllegalArgumentException("Invalid download URL")
        }

        emitUpdateEvent(JSONObject().apply {
          put("state", "downloading")
          put("progress", 0)
          put("downloaded", 0L)
          put("total", -1L)
        })

        // Follow HTTP redirects cleanly (GitHub Releases -> CDN)
        var currentUrl = rawUrl
        var redirects = 0
        while (true) {
          val url = URL(currentUrl)
          val c = (url.openConnection() as HttpURLConnection).apply {
            instanceFollowRedirects = true
            connectTimeout = 15000
            readTimeout = 30000
            setRequestProperty("User-Agent", "LIFE-OS-Mobile-Updater")
          }
          val code = c.responseCode
          if (code in listOf(301, 302, 303, 307, 308) && redirects < 6) {
            val location = c.getHeaderField("Location")
            c.disconnect()
            if (location.isNullOrBlank()) throw IllegalStateException("Redirect missing location")
            currentUrl = URL(url, location).toString()
            redirects += 1
            continue
          }
          conn = c
          if (code !in 200..299) {
            throw IllegalStateException("Download failed (HTTP $code)")
          }
          break
        }

        val updatesDir = File(cacheDir, "updates").apply { mkdirs() }
        val target = File(updatesDir, "LIFE-OS-mobile.apk")
        outFile = target
        if (target.exists()) target.delete()

        val totalBytes = conn?.contentLengthLong ?: -1L
        var downloaded = 0L
        var lastEmitMs = 0L

        conn?.inputStream?.use { input ->
          FileOutputStream(target).use { output ->
            val buf = ByteArray(16 * 1024)
            while (true) {
              if (cancelDownloadFlag.get()) {
                throw InterruptedException("Download cancelled")
              }
              val read = input.read(buf)
              if (read == -1) break
              output.write(buf, 0, read)
              downloaded += read

              val now = System.currentTimeMillis()
              if (now - lastEmitMs >= 120 || (totalBytes > 0 && downloaded >= totalBytes)) {
                lastEmitMs = now
                val pct = if (totalBytes > 0) ((downloaded * 100L) / totalBytes).toInt().coerceIn(0, 100) else -1
                emitUpdateEvent(JSONObject().apply {
                  put("state", "downloading")
                  put("progress", pct)
                  put("downloaded", downloaded)
                  put("total", totalBytes)
                })
              }
            }
            output.flush()
          }
        }

        if (cancelDownloadFlag.get()) {
          target.delete()
          emitUpdateEvent(JSONObject().apply { put("state", "cancelled") })
          return@Thread
        }

        emitUpdateEvent(JSONObject().apply {
          put("state", "ready")
          put("progress", 100)
          put("downloaded", downloaded)
          put("total", totalBytes)
        })

        runOnUiThread {
          launchApkInstaller(target)
        }
      } catch (_: InterruptedException) {
        outFile?.delete()
        emitUpdateEvent(JSONObject().apply { put("state", "cancelled") })
      } catch (e: Exception) {
        outFile?.delete()
        emitUpdateEvent(JSONObject().apply {
          put("state", "error")
          put("message", e.localizedMessage ?: "Download failed")
        })
      } finally {
        try { conn?.disconnect() } catch (_: Exception) {}
      }
    }.start()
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

    @JavascriptInterface
    fun canNativeInstall(): Boolean = true

    @JavascriptInterface
    fun downloadAndInstallApk(url: String) {
      activity.startApkDownload(url)
    }

    @JavascriptInterface
    fun cancelApkDownload() {
      activity.cancelDownloadFlag.set(true)
    }

    @JavascriptInterface
    fun installDownloadedApk() {
      val f = File(activity.cacheDir, "updates/LIFE-OS-mobile.apk")
      activity.runOnUiThread {
        activity.launchApkInstaller(f)
      }
    }
  }
}
