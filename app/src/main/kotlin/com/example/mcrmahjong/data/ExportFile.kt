package com.example.mcrmahjong.data

import java.io.File
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/** A private, short-lived spool. The document picker only sees a finished file. */
internal class ExportFile(cacheDir: File, private val excel: Boolean) {
  val file: File = File.createTempFile("match-export-", ".tmp", cacheDir)
  val suffix = if (excel) ".xlsx" else ".json"
  val mime = if (excel) "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" else "application/json"
  private var zip: ZipOutputStream? = null
  private var part: String? = null

  fun writeJson(raw: String) {
    check(!excel)
    file.writeText(raw)
  }

  fun writeArchive(store: MatchFiles) {
    check(!excel)
    val count = store.count()
    file.bufferedWriter().use { out ->
      out.write("""{"format":"mcr-matches","version":1,"exportedAt":${System.currentTimeMillis()},"matches":[""")
      for (offset in 0 until count step 64) {
        store.page(offset, 64).forEachIndexed { i, row ->
          if (offset + i > 0) out.write(",")
          out.write(checkNotNull(row))
        }
      }
      out.write("]}")
    }
  }

  fun writePart(name: String, text: String) {
    check(excel)
    require(name in fixedParts || sheet.matches(name))
    val output = zip ?: ZipOutputStream(file.outputStream().buffered()).also { zip = it }
    if (name != part) {
      output.putNextEntry(ZipEntry(name))
      part = name
    }
    output.write(text.toByteArray())
  }

  fun finish() {
    if (excel) checkNotNull(zip).close()
    zip = null
    check(file.length() > 0)
  }

  fun discard() {
    runCatching { zip?.close() }
    file.delete()
  }

  private companion object {
    val fixedParts = setOf("[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml")
    val sheet = Regex("""xl/worksheets/sheet[1-9][0-9]*\.xml""")
  }
}
