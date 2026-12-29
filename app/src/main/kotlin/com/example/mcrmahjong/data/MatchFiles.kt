package com.example.mcrmahjong.data

import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.nio.file.StandardCopyOption.REPLACE_EXISTING
import java.security.MessageDigest

/**
 * Access is serialized by the app's file worker. One complete UTF-8 match per
 * file. The prefix preserves insertion order even when timestamps tie or change.
 */
internal class MatchFiles(private val root: File, cache: File) {
  private val directory = File(root, "matches")
  private val snapshots = MatchSnapshots(root)
  private val headerFile = File(cache, "match-headers-v1.json")
  private val headers by lazy { runCatching { JSONObject(headerFile.readText()) }.getOrElse { JSONObject() } }
  private var headersDirty = false
  private val staging = File(root, "matches.importing")
  private val filename = Regex("""([0-9]{12})-([A-Za-z0-9_-]{43})\.json""")
  private var catalog: LinkedHashMap<String, File?>? = null
  private var ordered: List<File?>? = null
  private var serial = 0L
  private var importing = -1
  private var importVersion = 0L

  private fun token(id: String): String {
    require(id.isNotEmpty())
    val bytes = MessageDigest.getInstance("SHA-256").digest(id.toByteArray())
    return Base64.encodeToString(bytes, Base64.URL_SAFE or Base64.NO_PADDING or Base64.NO_WRAP)
  }

  private fun name(order: Long, id: String) = order.toString().padStart(12, '0') + "-" + token(id) + ".json"

  private fun idOf(raw: String): String {
    val id = JSONObject(raw).get("id")
    require(id is String && id.isNotEmpty())
    return id
  }

  val ready: Boolean get() = directory.isDirectory

  private fun index(): LinkedHashMap<String, File?> {
    check(ready)
    catalog?.let { return it }
    val files = directory.listFiles() ?: throw IOException("Cannot list matches")
    val result = linkedMapOf<String, File?>()
    for (file in files.sortedBy { it.name }) {
      if (!file.name.endsWith(".json")) continue
      val match = filename.matchEntire(file.name)
      if (match != null) serial = maxOf(serial, match.groupValues[1].toLong())
      val key = match?.groupValues?.get(2)
      if (key == null || result.containsKey(key)) {
        // Do not choose between duplicate IDs or hide unrelated matches. Keep
        // a slot for each unreadable file, outside the base64url key space.
        if (key != null) result[key] = null
        result["!" + file.name] = null
      } else {
        result[key] = file
      }
    }
    catalog = result
    return result
  }

  private fun writeVerified(file: File, raw: String) {
    file.outputStream().use { output ->
      output.write(raw.toByteArray())
      output.fd.sync()
    }
    check(file.readText() == raw)
  }

  // The live directory itself is the migration commit. An interrupted import
  // never becomes visible, and deleting the last match never starts re-import.
  fun beginImport(count: Int): Long {
    check(!directory.exists() && count >= 0)
    if (staging.exists()) check(staging.deleteRecursively())
    check(staging.mkdir())
    importing = count
    return ++importVersion
  }

  fun importBatch(version: Long, remaining: Int, rows: List<String>) {
    // A new Activity may restart an interrupted import. A late message from
    // the previous document must never add to or publish the new batch.
    check(version == importVersion && !ready && importing == remaining && rows.size in 1..remaining)
    for (raw in rows) {
      val file = File(staging, name(importing.toLong(), idOf(raw)))
      writeVerified(file, raw)
      importing--
    }
  }

  fun finishImport(version: Long) {
    check(version == importVersion && !directory.exists() && importing == 0)
    // Also preserve the initialized state if an empty directory is backed up.
    writeVerified(File(staging, ".ready"), "1")
    Files.move(staging.toPath(), directory.toPath(), ATOMIC_MOVE)
    importing = -1
  }

  fun count() = index().size

  private fun readChecked(file: File): String {
    val raw = file.readText()
    check(file.name.endsWith("-" + token(idOf(raw)) + ".json"))
    return raw
  }

  fun read(id: String): String? = index()[token(id)]?.let(::readChecked)

  fun page(offset: Int, limit: Int): List<String?> {
    require(offset >= 0 && limit in 1..128)
    val files = ordered ?: index().values.toList().asReversed().also { ordered = it }
    if (offset >= files.size) return emptyList()
    // Preserve unreadable files and let the UI flag them without hiding other games.
    return files.subList(offset, minOf(files.size, offset + limit)).map { file ->
      try { file?.let(::readChecked) } catch (_: Exception) { null }
    }
  }

  // Only filters, the player picker and "resume" use the derived index. A
  // missing or stale row is reconstructed from the authoritative match file.
  private fun header(file: File): JSONObject {
    val mtime = file.lastModified()
    val size = file.length()
    val cached = headers.optJSONObject(file.name)
    if (cached != null && cached.optLong("_modified") == mtime && cached.optLong("_size") == size &&
      cached.has("id") && cached.optJSONArray("names")?.length() == 4 &&
      file.name.endsWith("-" + token(cached.getString("id")) + ".json")) return cached
    val record = JSONObject(readChecked(file))
    val row = JSONObject().put("_modified", mtime).put("_size", size)
    for (key in listOf("id", "name", "createdAt", "startTime", "endTime", "names", "playerIds", "playerUpdatedAt")) {
      if (record.has(key)) row.put(key, record.get(key))
    }
    headers.put(file.name, row)
    headersDirty = true
    return row
  }

  fun headersPage(offset: Int): JSONArray {
    require(offset >= 0)
    val files = ordered ?: index().values.toList().asReversed().also { ordered = it }
    val rows = JSONArray()
    for (i in offset until minOf(files.size, offset + 256)) {
      val row = try { files[i]?.let(::header) } catch (_: Exception) { null }
      rows.put(row ?: JSONObject.NULL)
    }
    if (headersDirty && offset + 256 >= files.size) {
      // A cache write failure must not affect a game or the result of a read.
      runCatching {
        val temp = File(headerFile.parentFile, "match-headers.tmp")
        temp.writeText(headers.toString())
        Files.move(temp.toPath(), headerFile.toPath(), ATOMIC_MOVE, REPLACE_EXISTING)
        headersDirty = false
      }
    }
    return rows
  }

  fun put(raw: String, previous: String?, checkpoint: Boolean = true) {
    val id = idOf(raw)
    val key = token(id)
    val map = index()
    val current = map[key]
    check(if (current == null) !map.containsKey(key) && previous == null else previous != null && readChecked(current) == previous)
    if (previous == raw) return
    val target = current ?: File(directory, name(serial + 1, id))
    val temp = File(directory, ".writing")
    try {
      writeVerified(temp, raw)
      if (checkpoint && previous != null) snapshots.save(key, previous)
      Files.move(temp.toPath(), target.toPath(), ATOMIC_MOVE, REPLACE_EXISTING)
    } finally {
      temp.delete()
    }
    headers.remove(target.name)
    headersDirty = true
    if (checkpoint && previous != null) snapshots.trim(key)
    if (current == null) {
      serial++
      map[key] = target
      ordered = null
    }
  }

  fun remove(id: String, previous: String) {
    val key = token(id)
    val map = index()
    val file = checkNotNull(map[key])
    check(readChecked(file) == previous)
    snapshots.recycle(file)
    headers.remove(file.name)
    headersDirty = true
    map.remove(key)
    ordered = null
  }

  fun savedPage(id: String?, offset: Int) = snapshots.page(id?.let(::token), offset)

  fun restore(id: String?, key: String, raw: String, previous: String?) {
    val file = snapshots.source(id?.let(::token), key)
    check(file.readText() == raw)
    if (id == null) {
      // Never replace a live game when restoring from the recycle bin.
      check(!index().containsKey(token(idOf(raw))))
      put(raw, null)
      file.delete()
    } else {
      check(idOf(raw) == id && previous != null)
      put(raw, previous)
    }
  }

  fun contains(id: String) = index().containsKey(token(id))
}
