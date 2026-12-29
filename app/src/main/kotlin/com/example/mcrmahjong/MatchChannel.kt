package com.example.mcrmahjong

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.webkit.WebMessage
import android.webkit.WebMessagePort
import android.webkit.WebView
import com.example.mcrmahjong.data.ExportFile
import com.example.mcrmahjong.data.MatchFiles
import org.json.JSONArray
import org.json.JSONObject
import java.io.InputStreamReader
import java.io.Reader
import java.util.concurrent.Executors

/** A message port transferred only to the bundled top-level page, never to arbitrary frames. */
internal class MatchChannel(private val activity: Activity) {
  private var port: WebMessagePort? = null
  private var pendingSave: ((Uri?) -> Unit)? = null
  private var export: ExportFile? = null // worker thread only
  private var input: Reader? = null

  fun attach(view: WebView, origin: Uri) {
    if (port != null) return
    val (app, page) = view.createWebMessageChannel()
    port = app
    app.setWebMessageCallback(object : WebMessagePort.WebMessageCallback() {
      override fun onMessage(port: WebMessagePort, message: WebMessage) {
        val raw = message.data ?: return
        worker.execute { handle(port, raw) }
      }
    })
    view.postWebMessage(WebMessage("mcr.files.v1", arrayOf(page)), origin)
  }

  fun detach() {
    port?.close()
    port = null
    pendingSave?.invoke(null)
    pendingSave = null
    worker.execute { cancelExport(); closeInput() }
  }

  private fun cancelExport() {
    export?.discard()
    export = null
  }

  private fun handle(client: WebMessagePort, raw: String) {
    val request = try { JSONObject(raw) } catch (_: Exception) { return }
    val seq = request.optLong("seq", -1)
    fun reply(value: Any?, success: Boolean = true) {
      val json = JSONObject().put("seq", seq).put("ok", success).put("value", value ?: JSONObject.NULL)
      val response = WebMessage(json.toString())
      activity.runOnUiThread {
        if (client === port) client.postMessage(response)
      }
    }
    val op = request.optString("op")
    try {
      val store = files ?: MatchFiles(activity.filesDir, activity.cacheDir).also { files = it }
      when (op) {
        "ready" -> reply(store.ready)
        "importStart" -> reply(store.beginImport(request.getInt("count")))
        "importBatch" -> {
          val rows = request.getJSONArray("rows")
          store.importBatch(request.getLong("version"), request.getInt("remaining"), List(rows.length()) { rows.getString(it) })
          reply(true)
        }
        "importFinish" -> {
          store.finishImport(request.getLong("version"))
          reply(true)
        }
        "count" -> reply(store.count())
        "headers" -> reply(store.headersPage(request.getInt("offset")))
        "page" -> reply(JSONArray(store.page(request.getInt("offset"), request.getInt("limit"))))
        "byIds", "existing" -> {
          val ids = request.getJSONArray("ids")
          require(ids.length() <= 256)
          val result = JSONArray()
          for (i in 0 until ids.length()) {
            val id = ids.getString(i)
            if (op == "existing") result.put(store.contains(id))
            else result.put(runCatching { store.read(id) }.getOrNull() ?: JSONObject.NULL)
          }
          reply(result)
        }
        "snapshots" -> reply(store.savedPage(request.optString("id").ifEmpty { null }, request.getInt("offset")))
        "restore" -> {
          val id = request.optString("id").ifEmpty { null }
          val previous = if (request.isNull("previous")) null else request.getString("previous")
          store.restore(id, request.getString("key"), request.getString("raw"), previous)
          reply(true)
        }
        "openJson" -> activity.runOnUiThread {
          if (client !== port || pendingSave != null) reply(null, false) else chooseSource(::reply)
        }
        "readJson" -> reply(readChunk())
        "closeJson" -> { closeInput(); reply(true) }
        "get" -> reply(store.read(request.getString("id")))
        "put" -> {
          val previous = if (request.isNull("previous")) null else request.getString("previous")
          store.put(request.getString("raw"), previous, request.optBoolean("checkpoint", true))
          reply(true)
        }
        "remove" -> {
          store.remove(request.getString("id"), request.getString("previous"))
          reply(true)
        }
        "excelStart" -> {
          cancelExport()
          export = ExportFile(activity.cacheDir, true)
          reply(true)
        }
        "excelPart" -> {
          checkNotNull(export).writePart(request.getString("name"), request.getString("text"))
          reply(true)
        }
        "excelCancel" -> {
          cancelExport()
          reply(true)
        }
        "saveExcel", "saveJson", "saveArchive" -> {
          if (op != "saveExcel") {
            cancelExport()
            export = ExportFile(activity.cacheDir, false)
            if (op == "saveArchive") checkNotNull(export).writeArchive(store)
            else checkNotNull(export).writeJson(checkNotNull(store.read(request.getString("id"))))
          }
          val ready = checkNotNull(export)
          ready.finish()
          val title = request.getString("title").replace(Regex("""[^\p{L}\p{N}_-]"""), "_").take(90)
          export = null
          activity.runOnUiThread {
            if (client !== port || pendingSave != null) {
              worker.execute { ready.discard() }
              reply(null, false)
            } else {
              chooseDestination(ready, title, ::reply)
            }
          }
        }
        else -> reply(null, false)
      }
    } catch (_: Exception) {
      if (op == "readJson") closeInput()
      if (op.startsWith("excel") || op.startsWith("save")) cancelExport()
      reply(null, false)
    }
  }

  private fun closeInput() {
    runCatching { input?.close() }
    input = null
  }

  private fun readChunk(): String? {
    val reader = checkNotNull(input)
    val buffer = CharArray(65537)
    var n = reader.read(buffer, 0, buffer.size - 1)
    if (n < 0) {
      closeInput()
      return null
    }
    if (buffer[n - 1].isHighSurrogate()) {
      val low = reader.read()
      check(low >= 0 && low.toChar().isLowSurrogate())
      buffer[n++] = low.toChar()
    }
    return String(buffer, 0, n)
  }

  @Suppress("DEPRECATION")
  private fun chooseSource(reply: (Any?, Boolean) -> Unit) {
    val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = "*/*"
      putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/json", "text/plain", "application/octet-stream"))
    }
    pendingSave = { uri ->
      worker.execute {
        closeInput()
        if (uri == null) reply(false, true)
        else try {
          require(uri.scheme == "content")
          val stream = checkNotNull(activity.contentResolver.openInputStream(uri))
          input = InputStreamReader(stream, Charsets.UTF_8.newDecoder()).buffered()
          reply(true, true)
        } catch (_: Exception) {
          closeInput()
          reply(null, false)
        }
      }
    }
    try {
      activity.startActivityForResult(intent, SAVE_DOCUMENT)
    } catch (_: Exception) {
      pendingSave = null
      reply(null, false)
    }
  }

  @Suppress("DEPRECATION")
  private fun chooseDestination(source: ExportFile, title: String, reply: (Any?, Boolean) -> Unit) {
    val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
      addCategory(Intent.CATEGORY_OPENABLE)
      type = source.mime
      putExtra(Intent.EXTRA_TITLE, title + source.suffix)
    }
    pendingSave = { uri ->
      worker.execute {
        try {
          if (uri == null) {
            reply(false, true)
          } else {
            require(uri.scheme == "content")
            checkNotNull(activity.contentResolver.openOutputStream(uri, "wt")).use { output ->
              source.file.inputStream().use { input -> input.copyTo(output) }
            }
            reply(true, true)
          }
        } catch (_: Exception) {
          reply(null, false)
        } finally {
          source.discard()
        }
      }
    }
    try {
      activity.startActivityForResult(intent, SAVE_DOCUMENT)
    } catch (_: Exception) {
      pendingSave = null
      worker.execute { source.discard() }
      reply(null, false)
    }
  }

  fun onDocumentResult(resultCode: Int, data: Intent?) {
    val callback = pendingSave ?: return
    pendingSave = null
    callback(if (resultCode == Activity.RESULT_OK) data?.data else null)
  }

  companion object {
    const val SAVE_DOCUMENT = 613
    // Serialize all file access across Activity recreation, away from the UI thread.
    private val worker = Executors.newSingleThreadExecutor()
    private var files: MatchFiles? = null
  }
}
