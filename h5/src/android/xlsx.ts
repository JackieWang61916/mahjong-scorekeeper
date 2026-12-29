import type { AppLanguage } from '../adapters/language'
import { formatTimestamp, type MatchRecord } from '../core/matches'
import { matchReport, type ReportSheet, type Row } from './matchReport'
import { requestFile, type FileRequest } from './native'

// SpreadsheetML with inline strings: user-supplied names can never become formulas.
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PKG = 'http://schemas.openxmlformats.org/package/2006/relationships'
const MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml'
const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

function escape(value: string) {
  return value.replace(/_x[\da-f]{4}_/gi, s => '_x005F_' + s.slice(1))
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '\uFFFD')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function styles() {
  const fonts = [[16, 'FF202020', true], [10, 'FF666666', false], [11, 'FF242424', true],
    [11, 'FF282828', false], [11, 'FF222222', true], [11, 'FFB42318', true]]
  const fills = ['FFEDEDED', 'FFFAFAFA']
  const xf = (font: number, fill: number, numFmt = 0, alignment = 'left', border = 0) =>
    '<xf xfId="0" applyAlignment="1" applyFont="1" applyFill="1" applyNumberFormat="1" applyBorder="1" borderId="' + border + '" fontId="' + font +
    '" fillId="' + fill + '" numFmtId="' + numFmt + '"><alignment vertical="center" horizontal="' + alignment + '" wrapText="1"/></xf>'
  const cells = [xf(0, 0), xf(1, 0), xf(2, 0), xf(3, 2, 0, 'center', 1)]
  // Text, number, signed score, penalty deduction, local date.
  for (const fill of [0, 3]) {
    cells.push(xf(4, fill), xf(4, fill, 0, 'center'), xf(5, fill, 165, 'center'),
      xf(6, fill, 165, 'center'), xf(4, fill, 164, 'center'))
  }
  cells.push(xf(4, 0, 10, 'center'), xf(4, 3, 10, 'center'))
  return XML + '<styleSheet xmlns="' + MAIN + '">' +
    '<numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy-mm-dd hh:mm:ss"/>' +
    '<numFmt numFmtId="165" formatCode="+#,##0;-#,##0;0"/></numFmts>' +
    '<fonts count="7"><font><sz val="11"/><name val="Calibri"/></font>' +
    fonts.map(([size, color, bold]) => '<font>' + (bold ? '<b/>' : '') + '<sz val="' + size +
      '"/><color rgb="' + color + '"/><name val="Calibri"/></font>').join('') + '</fonts>' +
    '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
    fills.map(color => '<fill><patternFill patternType="solid"><fgColor rgb="' + color +
      '"/><bgColor indexed="64"/></patternFill></fill>').join('') + '</fills>' +
    '<borders count="2"><border/><border><bottom style="thin"><color rgb="FFC8C8C8"/></bottom></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="' + cells.length + '">' + cells.join('') + '</cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
}

function textCell(ref: string, style: number, text: string) {
  if (text.length > 32767) throw new Error('Excel cell too long')
  return '<c r="' + ref + '" s="' + style + '" t="inlineStr"><is><t xml:space="preserve">' + escape(text) + '</t></is></c>'
}

function dataRow(sheet: ReportSheet, values: Row, n: number) {
  if (n > 1048576 || values.length !== sheet.columns.length) throw new Error('Invalid worksheet dimensions')
  const base = n % 2 === 0 ? 4 : 9
  let height = 21
  const cells = values.map((value, col) => {
    const ref = letters[col] + n
    if (value === null) return '<c r="' + ref + '" s="' + base + '"/>'
    if (typeof value === 'string') {
      const width = sheet.columns[col][1]
      const lines = value.split('\n').reduce((sum, line) =>
        sum + Math.max(1, Math.ceil(line.replace(/[^\x00-\xff]/g, 'xx').length / (width - 2))), 0)
      height = Math.max(height, Math.min(408, lines * 16 + 5))
      return textCell(ref, base, value)
    }
    if (!Number.isFinite(value)) throw new Error('Invalid number')
    let style = base + 1
    if (sheet.dates?.includes(col)) {
      // Excel has no timezone. Use the same UTC+8 wall time as the scoreboard.
      if (value < 0 || value >= 253402272000000) return textCell(ref, base, formatTimestamp(value))
      value = (Math.floor(value / 1000) + 28800) / 86400 + 25569
      style = base + 4
    } else if (sheet.percentages?.includes(col)) {
      style = n % 2 === 0 ? 14 : 15
    } else {
      const deduction = value < 0 && sheet.penaltyColumns?.includes(col)
      if (sheet.scores?.includes(col) && Number.isInteger(value)) style = base + (deduction ? 3 : 2)
      // Excel rounds numeric cells after 15 significant digits. Preserve larger
      // amounts as exact text with the same deduction color.
      if (Math.abs(value) >= 1e15) return textCell(ref, style, String(value))
    }
    return '<c r="' + ref + '" s="' + style + '"><v>' + value + '</v></c>'
  })
  return '<row r="' + n + '" ht="' + height + '" customHeight="1">' + cells.join('') + '</row>'
}

function* worksheet(sheet: ReportSheet, matches: MatchRecord[], title: string) {
  const last = letters[sheet.columns.length - 1]
  const columns = sheet.columns.map(([, width], i) =>
    '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + width + '" customWidth="1"/>').join('')
  const header = sheet.columns.map(([name], i) => textCell(letters[i] + '3', 3, name)).join('')
  let chunk = XML + '<worksheet xmlns="' + MAIN + '"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>' +
    '<sheetViews><sheetView workbookViewId="0" showGridLines="0">' +
    '<pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
    '<cols>' + columns + '</cols><sheetData><row r="1" ht="32" customHeight="1">' +
    textCell('A1', 1, title + '  /  ' + sheet.name) + '</row><row r="2" ht="26" customHeight="1">' +
    textCell('A2', 2, sheet.note) + '</row><row r="3" ht="32" customHeight="1">' + header + '</row>'
  let n = 3
  for (let i = 0; i < matches.length; i++) {
    for (const row of sheet.rows(matches[i], i + 1)) {
      chunk += dataRow(sheet, row, ++n)
      if (chunk.length >= 128 * 1024) {
        yield chunk
        chunk = ''
      }
    }
  }
  yield chunk + '</sheetData><autoFilter ref="A3:' + last + n + '"/>' +
    '<mergeCells count="2"><mergeCell ref="A1:' + last + '1"/><mergeCell ref="A2:' + last + '2"/></mergeCells>' +
    '<pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/>' +
    '<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>'
}

export function* workbookParts(matches: MatchRecord[], language: AppLanguage) {
  if (!matches.length) throw new Error('No matches to export')
  const sheets = matchReport(matches, language)
  const title = language === 'en' ? 'MCR Mahjong' : '国标麻将计分'
  const paths = sheets.map((_, i) => 'worksheets/sheet' + (i + 1) + '.xml')
  const rel = (i: number, type: string, path: string) =>
    '<Relationship Id="rId' + i + '" Type="' + REL + '/' + type + '" Target="' + path + '"/>'
  const part = (file: string, type: string) => '<Override PartName="/xl/' + file + '" ContentType="' + MIME + '.' + type + '+xml"/>'
  yield { name: '[Content_Types].xml', text: XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' + part('workbook.xml', 'sheet.main') +
    part('styles.xml', 'styles') + paths.map(path => part(path, 'worksheet')).join('') + '</Types>' }
  yield { name: '_rels/.rels', text: XML + '<Relationships xmlns="' + PKG + '">' +
    rel(1, 'officeDocument', 'xl/workbook.xml') + '</Relationships>' }
  yield { name: 'xl/workbook.xml', text: XML + '<workbook xmlns="' + MAIN + '" xmlns:r="' + REL + '"><sheets>' +
    sheets.map((s, i) => '<sheet name="' + escape(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') +
    '</sheets></workbook>' }
  yield { name: 'xl/_rels/workbook.xml.rels', text: XML + '<Relationships xmlns="' + PKG + '">' +
    paths.map((path, i) => rel(i + 1, 'worksheet', path)).join('') + rel(paths.length + 1, 'styles', 'styles.xml') +
    '</Relationships>' }
  yield { name: 'xl/styles.xml', text: styles() }
  for (const [i, sheet] of sheets.entries()) {
    for (const text of worksheet(sheet, matches, title)) yield { name: 'xl/' + paths[i], text }
  }
}

export async function saveWorkbook(matches: MatchRecord[], language: AppLanguage, title: string, send: FileRequest = requestFile) {
  await send({ op: 'excelStart' })
  try {
    for (const part of workbookParts(matches, language)) await send({ op: 'excelPart', ...part })
    return await send({ op: 'saveExcel', title })
  } catch (error) {
    await send({ op: 'excelCancel' }).catch(() => {})
    throw error
  }
}
