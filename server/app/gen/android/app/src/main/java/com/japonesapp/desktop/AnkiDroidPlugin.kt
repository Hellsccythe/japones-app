package com.japonesapp.desktop

import android.app.Activity
import android.content.ContentValues
import android.content.Intent
import android.util.Base64
import androidx.core.content.FileProvider
import android.content.pm.PackageManager
import android.net.Uri
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.Permission
import app.tauri.annotation.PermissionCallback
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSArray
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.io.File
import java.util.concurrent.Executors

private const val ANKIDROID = "com.ichi2.anki"
private const val ACCESS = "com.ichi2.anki.permission.READ_WRITE_DATABASE"
private const val BASE = "content://com.ichi2.anki.flashcards/"

@InvokeArg
class QueryArgs {
  lateinit var path: String
  var selection: String? = null
  var args: Array<String> = arrayOf()
  var projection: Array<String>? = null
}

@InvokeArg
class WriteArgs {
  lateinit var path: String
  var values: Map<String, Any?> = mapOf()
}

@InvokeArg
class MediaArgs {
  lateinit var name: String
  lateinit var data: String
}

@InvokeArg
class AnswerArgs {
  var noteId: Long = 0
  var ord: Int = 0
  var ease: Int = 0
  var tookMs: Long = 0
}

/**
 * Relays calls to AnkiDroid. The rules live in Rust (server/crates/anki/src/droid.rs);
 * only column names and addresses of AnkiDroid's public interface are used here.
 */
@TauriPlugin(permissions = [Permission(strings = [ACCESS], alias = "anki")])
class AnkiDroidPlugin(private val activity: Activity) : Plugin(activity) {
  // AnkiDroid may take a while to start: never on the main thread. A pool, so a
  // call stuck in AnkiDroid doesn't hold up the next ones.
  private val io = Executors.newCachedThreadPool()

  private fun granted() = activity.checkSelfPermission(ACCESS) == PackageManager.PERMISSION_GRANTED

  private fun installed() = try {
    activity.packageManager.getApplicationInfo(ANKIDROID, 0).enabled
  } catch (e: PackageManager.NameNotFoundException) {
    false
  }

  private fun off(invoke: Invoke, work: () -> JSObject) {
    io.execute {
      try {
        invoke.resolve(work())
      } catch (e: SecurityException) {
        invoke.reject("permission")
      } catch (e: Exception) {
        invoke.reject(e.message ?: e.javaClass.simpleName)
      }
    }
  }

  @Command
  fun status(invoke: Invoke) = off(invoke) {
    JSObject().apply {
      put("installed", installed())
      put("granted", granted())
    }
  }

  @Command
  fun requestPermission(invoke: Invoke) {
    if (granted()) permissionDone(invoke) else requestPermissionForAlias("anki", invoke, "permissionDone")
  }

  @PermissionCallback
  private fun permissionDone(invoke: Invoke) {
    invoke.resolve(JSObject().apply { put("granted", granted()) })
  }

  @Command
  fun query(invoke: Invoke) {
    val q = invoke.parseArgs(QueryArgs::class.java)
    off(invoke) {
      val args = q.args.takeIf { it.isNotEmpty() }
      val reply = JSObject()
      // No cursor (and no "rows") when there is no AnkiDroid to answer.
      activity.contentResolver.query(Uri.parse(BASE + q.path), q.projection, q.selection, args, null)?.use { cursor ->
        val rows = JSArray()
        while (cursor.moveToNext()) {
          val row = JSObject()
          for (i in 0 until cursor.columnCount) row.put(cursor.getColumnName(i), cursor.getString(i) ?: "")
          rows.put(row)
        }
        reply.put("rows", rows)
      }
      reply
    }
  }

  private fun contentValues(map: Map<String, Any?>) = ContentValues().apply {
    for ((key, value) in map) when (value) {
      null -> putNull(key)
      is Int -> put(key, value)
      is Long -> put(key, value)
      is Double -> put(key, value)
      is Boolean -> put(key, value)
      else -> put(key, value.toString())
    }
  }

  /** Adds a note type, deck or note; answers with the address of what it made. */
  @Command
  fun insert(invoke: Invoke) {
    val w = invoke.parseArgs(WriteArgs::class.java)
    off(invoke) {
      val made = activity.contentResolver.insert(Uri.parse(BASE + w.path), contentValues(w.values))
      JSObject().apply { put("uri", made?.toString()) }
    }
  }

  @Command
  fun update(invoke: Invoke) {
    val w = invoke.parseArgs(WriteArgs::class.java)
    off(invoke) {
      val updated = activity.contentResolver.update(Uri.parse(BASE + w.path), contentValues(w.values), null, null)
      JSObject().apply { put("updated", updated) }
    }
  }

  /** Deletes the note at an address. */
  @Command
  fun delete(invoke: Invoke) {
    val w = invoke.parseArgs(WriteArgs::class.java)
    off(invoke) {
      val deleted = activity.contentResolver.delete(Uri.parse(BASE + w.path), null, null)
      JSObject().apply { put("deleted", deleted) }
    }
  }

  /** Stores a sound in AnkiDroid's media folder: it reads our file through a content address. */
  @Command
  fun addMedia(invoke: Invoke) {
    val m = invoke.parseArgs(MediaArgs::class.java)
    off(invoke) {
      val dir = File(activity.cacheDir, "to-anki").apply { mkdirs() }
      val file = File(dir, m.name)
      file.writeBytes(Base64.decode(m.data, Base64.DEFAULT))
      try {
        val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", file)
        activity.grantUriPermission(ANKIDROID, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        val values = ContentValues().apply {
          put("file_uri", uri.toString())
          put("preferred_name", m.name.substringBeforeLast('.'))
        }
        val made = activity.contentResolver.insert(Uri.parse(BASE + "media"), values)
        JSObject().apply { put("name", made?.lastPathSegment) }
      } finally {
        file.delete()
      }
    }
  }

  @Command
  fun answer(invoke: Invoke) {
    val a = invoke.parseArgs(AnswerArgs::class.java)
    off(invoke) {
      val values = ContentValues().apply {
        put("note_id", a.noteId)
        put("ord", a.ord)
        put("answer_ease", a.ease)
        put("time_taken", a.tookMs)
      }
      val updated = activity.contentResolver.update(Uri.parse(BASE + "schedule"), values, null, null)
      JSObject().apply { put("updated", updated) }
    }
  }

  /** AnkiDroid syncs and comes back here by itself; it reports no result. */
  @Command
  fun sync(invoke: Invoke) {
    activity.runOnUiThread {
      try {
        activity.startActivity(Intent("com.ichi2.anki.DO_SYNC").setPackage(ANKIDROID))
        invoke.resolve(JSObject())
      } catch (e: Exception) {
        invoke.reject(e.message ?: e.javaClass.simpleName)
      }
    }
  }
}
