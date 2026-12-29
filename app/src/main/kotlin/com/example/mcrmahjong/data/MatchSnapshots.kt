package com.example.mcrmahjong.data

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.nio.file.Files
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.util.UUID

/** Backups and the recycle bin are private siblings of the live JSON directory. */
internal class MatchSnapshots(root: File) {
  private val trash = File(root, "match-trash")
  private val revisions = File(root, "match-revisions")
  private val keyFormat = Regex("""\d{13,}-[a-f0-9-]{36}\.json""")

  private fun folder(token: String?) = if (token == null) trash else File(revisions, token)
  private fun newFile(parent: File): File {
    check(parent.isDirectory || parent.mkdirs())
    return File(parent, System.currentTimeMillis().toString() + "-" + UUID.randomUUID() + ".json")
  }

  private fun files(parent: File): List<File> {
    if (!parent.exists()) return emptyList()
    return (parent.listFiles() ?: throw IOException("Cannot read saved versions"))
      .filter { keyFormat.matches(it.name) }.sortedByDescending { it.name }
  }

  fun save(token: String, previous: String) {
    val dest = newFile(folder(token))
    val writing = File(dest.parentFile, ".writing")
    try {
      writing.outputStream().use { it.write(previous.toByteArray()); it.fd.sync() }
      check(writing.readText() == previous)
      Files.move(writing.toPath(), dest.toPath(), ATOMIC_MOVE)
    } finally {
      writing.delete()
    }
  }

  fun trim(token: String) {
    // Pruning is best-effort and only happens after the replacement has succeeded.
    runCatching { files(folder(token)).drop(5).forEach { it.delete() } }
  }

  fun recycle(file: File) {
    Files.move(file.toPath(), newFile(trash).toPath(), ATOMIC_MOVE)
  }

  fun page(token: String?, offset: Int): JSONObject {
    require(offset >= 0)
    val all = files(folder(token))
    val rows = JSONArray()
    for (file in all.drop(offset).take(32)) {
      val raw = try { file.readText() } catch (_: IOException) { null }
      rows.put(JSONObject().put("key", file.name).put("time", file.name.substringBefore('-').toLong())
        .put("raw", raw ?: JSONObject.NULL))
    }
    return JSONObject().put("total", all.size).put("rows", rows)
  }

  fun source(token: String?, key: String): File {
    require(keyFormat.matches(key))
    return File(folder(token), key)
  }
}
