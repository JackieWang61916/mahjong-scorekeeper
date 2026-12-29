import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true }, appType: 'custom',
})
after(() => vite.close())
const { newMatchRecord, emptyRound, scoreSummary } = await vite.ssrLoadModule('/src/core/matches.ts')
const { matchReport } = await vite.ssrLoadModule('/src/android/matchReport.ts')
const { workbookParts, saveWorkbook } = await vite.ssrLoadModule('/src/android/xlsx.ts')

function sample() {
  const record = {
    ...emptyRound(), fan: 8, winner: 1, discarder: 1, fanIds: [39],
    penalties: [{ player: 0, type: 'wrongWin', changes: [-30, 10, 10, 10] }],
  }
  const draw = {
    ...emptyRound(), draw: true, adjustments: [7, 0, 0, -2],
    penalties: [{ player: 0, type: 'wrongTile', changes: [-20, 9, -5, 4] },
      { player: 3, type: 'falseWin', changes: [0, 0, 0, 0] }],
  }
  return {
    ...newMatchRecord('id-one', 1780000000000), startTime: 1780000000100,
    names: ['=1+1', '乙&丙', '甲<4>', '四'], records: [record, draw],
    roundDrafts: { 2: { ...record, adjustments: [0, -100, 0, 0] } },
  }
}

test('Excel 的排名、逐盘与四家明细沿用计分规则，草稿不进入成绩', () => {
  const match = sample()
  const [overview, board, details, penalties, drafts] = matchReport([match], 'zh')
  const summary = overview.rows(match, 1)
  assert.deepEqual(summary.map(r => r.slice(2, 6)), [
    ['乙&丙', '南', 67, 1], ['四', '北', -4, 2], ['甲<4>', '西', -11, 3], ['=1+1', '东', -59, 4],
  ])
  assert.equal(summary[0][6], 2)
  assert.equal(summary[0][11], 1)
  const rows = board.rows(match, 1)
  assert.deepEqual(rows[0].slice(2, 10), [-46, -46, 58, 58, -6, -6, -6, -6])
  assert.deepEqual(rows[0].slice(10, 15), ['自摸', '乙&丙', '', 8, '花龙'])
  assert.equal(rows[1][10], '荒庄')
  assert.deepEqual(details.rows(match, 1)[0].slice(4, 10), [-16, 0, -30, -46, -46, '是'])
  assert.deepEqual(details.rows(match, 1)[4].slice(4, 10), [0, 7, -20, -13, -59, '是'])
  assert.deepEqual(penalties.rows(match, 1).map(r => r.slice(4, 10)), [
    ['错和', -30, 10, 10, 10, 0], ['和错牌', -20, 9, -5, 4, -12], ['诈和', 0, 0, 0, 0, 0],
  ])
  assert.equal(drafts.rows(match, 1)[0][8], -100)
  assert.deepEqual(scoreSummary(match.records).totals, [-59, 67, -11, -4])
})

test('空对局、同名对局、点和与英文导出保持可区分的 ID 和数值', () => {
  const a = sample(), b = newMatchRecord('id-two', a.createdAt)
  a.records[0].discarder = 3
  delete a.roundDrafts
  const sheets = matchReport([a, b], 'en')
  assert.equal(sheets.length, 7)
  assert.equal(sheets[0].rows(b, 2).length, 4)
  assert.equal(sheets[0].rows(b, 2)[0].at(-1), b.id)
  assert.deepEqual(sheets[1].rows(a, 1)[0].slice(10, 14), ['Discard win', '乙&丙', '四', 8])
  for (const sheet of sheets) {
    for (const game of [a, b]) {
      for (const row of sheet.rows(game, 1)) assert.equal(row.length, sheet.columns.length)
    }
  }
})

test('Excel 单元格采用文本或数字类型，转义特殊字符，保留正负分数', () => {
  const parts = [...workbookParts([sample()], 'zh')]
  const xml = parts.find(p => p.name === 'xl/worksheets/sheet1.xml').text
  assert.match(xml, /t="inlineStr"><is><t xml:space="preserve">=1\+1<\/t>/)
  assert.match(xml, /乙&amp;丙/)
  assert.match(xml, /甲&lt;4&gt;/)
  assert.match(xml, /<v>-59<\/v>/)
  assert.doesNotMatch(xml, /<f[ >]/)
  assert.match(xml, /<autoFilter ref="A3:N7"/)
  assert.throws(() => [...workbookParts([], 'zh')])
})

test('黑白灰 Excel 仅将处罚负数标红，包括逐笔、处罚合计和未结算草稿', () => {
  const match = sample()
  const draft = match.roundDrafts[2]
  draft.penalties = [...draft.penalties, { player: 3, type: 'falseWin', changes: [0, -1000000000000001, 1, 0] }]
  for (const language of ['zh', 'en']) {
    const parts = new Map([...workbookParts([match], language)].map(part => [part.name, part.text]))
    const styles = parts.get('xl/styles.xml')
    const red = 'FFB42318'
    for (const [, color] of styles.matchAll(/rgb="([A-F0-9]+)"/g)) {
      if (color !== red) assert.match(color, /^FF([A-F0-9]{2})\1\1$/)
    }
    const fonts = [...styles.matchAll(/<font>(.*?)<\/font>/g)].map(m => m[1].includes(red))
    const redStyle = [...styles.split('<cellXfs')[1].matchAll(/fontId="(\d+)"/g)].map(m => fonts[Number(m[1])])
    const actual = []
    for (let i = 1; i <= 5; i++) {
      const sheet = parts.get('xl/worksheets/sheet' + i + '.xml')
      for (const [, ref, style] of sheet.matchAll(/<c r="([A-Z]+\d+)" s="(\d+)"/g)) {
        if (redStyle[Number(style)]) actual.push(i + ':' + ref)
      }
    }
    assert.deepEqual(actual, ['3:G4', '3:G8', '3:G10', '4:F4', '4:F5', '4:H5', '4:J5', '5:N4', '5:O5'])
    const draftXml = parts.get('xl/worksheets/sheet5.xml')
    assert.equal(draftXml.split('<v>-100</v>').length - 1, 1)
    assert.match(draftXml, /t="inlineStr"><is><t xml:space="preserve">-1000000000000001</)
  }
})

test('大表分块传递，写失败中止，取消保存不报成功', async () => {
  const rows = Array.from({ length: 150 }, (_, i) => ({ ...sample(), id: String(i) }))
  let calls = []
  await assert.rejects(saveWorkbook(rows, 'en', 'match', async request => {
    calls.push(request.op)
    if (request.op === 'excelPart') throw Error('write failed')
  }), /write failed/)
  assert.equal(calls.at(-1), 'excelCancel')
  calls = []
  assert.equal(await saveWorkbook(rows, 'en', 'match', async request => {
    calls.push(request.name ?? request.op)
    return false
  }), false)
  assert.equal(calls.at(-1), 'saveExcel')
  assert.ok(calls.filter(name => name === 'xl/worksheets/sheet3.xml').length > 1)
})
