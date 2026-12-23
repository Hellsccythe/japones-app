package com.japonesapp.desktop

import android.content.SharedPreferences
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  /** Last safe areas in CSS px, as JSON for client/js/insets.js. */
  @Volatile private var insetsJson = "{}"

  /** How the app looked last time, to open the same way before the page loads. */
  private val look: SharedPreferences by lazy { getSharedPreferences("look", MODE_PRIVATE) }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    insetsJson = look.getString("insets", null) ?: "{}"
    background(look.getString("background", null))?.let { window.setBackgroundDrawable(ColorDrawable(it)) }
    super.onCreate(savedInstanceState)
  }

  private fun background(color: String?): Int? =
    try { color?.let(Color::parseColor) } catch (e: IllegalArgumentException) { null }

  /** The screen with the icon, which Android draws by itself, for the next time the app opens. */
  private fun setSplash(color: String) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
    val theme = when (color.lowercase()) {
      "#f7f6f3" -> R.style.Splash_classico_light
      "#111214" -> R.style.Splash_classico_dark
      "#0e0e11" -> R.style.Splash_violeta
      "#f6f1e7" -> R.style.Splash_washi
      "#10142b" -> R.style.Splash_sakura
      "#ffffff" -> R.style.Splash_colorido
      else -> return
    }
    splashScreen.setSplashScreenTheme(theme)
  }

  // Edge to edge, the WebView draws under the status bar, the notch and the
  // gesture bar but reports 0 for env(safe-area-inset-*): hand the page the
  // real insets, read at start-up and pushed again whenever they change.
  override fun onWebViewCreate(webView: WebView) {
    // Obey the width in the page's viewport tag, which is how client/js/zoom.js zooms.
    webView.settings.useWideViewPort = true
    background(look.getString("background", null))?.let(webView::setBackgroundColor)
    webView.addJavascriptInterface(object {
      @JavascriptInterface fun get(): String = insetsJson

      @JavascriptInterface fun setBackground(color: String) {
        val parsed = background(color) ?: return
        look.edit().putString("background", color).apply()
        runOnUiThread {
          webView.setBackgroundColor(parsed)
          window.setBackgroundDrawable(ColorDrawable(parsed))
          setSplash(color)
        }
      }

      // The page's theme may differ from the phone's: keep the clock and the
      // battery readable over it (client/js/theme.js).
      @JavascriptInterface fun setLight(light: Boolean) = runOnUiThread {
        WindowCompat.getInsetsController(window, window.decorView).run {
          isAppearanceLightStatusBars = light
          isAppearanceLightNavigationBars = light
        }
      }
    }, "AndroidInsets")
    ViewCompat.setOnApplyWindowInsetsListener(webView) { view, insets ->
      val i = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      val d = view.resources.displayMetrics.density
      insetsJson = """{"top":${i.top / d},"right":${i.right / d},"bottom":${i.bottom / d},"left":${i.left / d}}"""
      look.edit().putString("insets", insetsJson).apply()
      (view as WebView).evaluateJavascript("window.__setInsets && window.__setInsets('$insetsJson')", null)
      insets
    }
    ViewCompat.requestApplyInsets(webView)
  }
}
