package com.japonesapp.desktop

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File

@InvokeArg
class InstallArgs {
  lateinit var path: String
  var ask: Boolean = true
}

/**
 * Hands a downloaded update to Android's installer, which asks the person to
 * confirm and refuses an APK signed with another key.
 */
@TauriPlugin
class ApkInstallerPlugin(private val activity: Activity) : Plugin(activity) {
  private fun reply(invoke: Invoke, status: String) =
    invoke.resolve(JSObject().apply { put("status", status) })

  @Command
  fun install(invoke: Invoke) {
    val args = invoke.parseArgs(InstallArgs::class.java)
    activity.runOnUiThread {
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !activity.packageManager.canRequestPackageInstalls()) {
          // Asked once: "allow this app to install updates".
          if (args.ask) {
            val page = Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${activity.packageName}"))
            activity.startActivity(page)
          }
          reply(invoke, "permission")
        } else {
          val apk = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", File(args.path))
          val open = Intent(Intent.ACTION_VIEW)
            .setDataAndType(apk, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
          activity.startActivity(open)
          reply(invoke, "installing")
        }
      } catch (e: Exception) {
        invoke.reject(e.message ?: e.javaClass.simpleName)
      }
    }
  }
}
