import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true }, appType: 'custom',
})
after(() => vite.close())
const {
  emptyRound, enterFan, newMatchRecord, recordRound, toggleRoundFan, suggestRoundFan,
  openRoundDraft, stageRound, scoreSummary, reviewFans, scoringError, fanName,
} = await vite.ssrLoadModule('/src/core/matches.ts')
const { checkedMatch } = await vite.ssrLoadModule('/src/android/storage.ts')
const game = { ...newMatchRecord('local', 1000), names: ['甲', '乙', '丙', '丁'], startTime: 1100 }
const base = { ...emptyRound(), fan: 8, winner: 0, discarder: 1 }
const confirm = hand => recordRound(game, 0, hand, 1200).records[0]

test('空白、负数、小数、科学计数法、未达起和线及过大番数不能静默入账', () => {
  for (const txt of ['', ' ', '0', '-1', '7', '8.5', '1e2', '+8', 'Infinity', '9007199254740993']) {
    assert.throws(() => confirm(enterFan(base, txt)), /整数|范围/, txt)
  }
  for (const fan of [8.5, '', -3, NaN, 7, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => confirm({ ...base, fan }), /整数|范围/)
  }
  assert.equal(confirm(enterFan(base, '008')).fan, 8)
  assert.equal(confirm(enterFan(base, '105')).fan, 105)
  assert.equal(confirm({ ...enterFan(base, ''), draw: true }).fan, 0)
})

test('互斥备注和不改变小计的条件编辑保护手填值，显式采用建议仍可重算', () => {
  const manual = enterFan(toggleRoundFan(base, 25), 30)
  const note = toggleRoundFan(manual, 36)
  assert.equal(note.fan, 30)
  assert.equal(toggleRoundFan(note, 36).fan, 30)
  assert.equal(suggestRoundFan(note).fan, 24)
  assert.equal(toggleRoundFan(note, 25).fan, 12)
  const saved = confirm(note)
  assert.deepEqual(reviewFans(saved), { version: 'MCR-2025/1', counted: [25], ignored: [36], suggested: 24 })
  assert.equal(saved.fan, 30)
  assert.equal(checkedMatch({ ...game, records: [saved] }, 0).records[0].fan, 30)
})

test('自摸类和点和类根据计入标签校验，不让互斥备注误拦保存', () => {
  for (const id of [44, 46, 56, 80]) {
    assert.throws(() => confirm({ ...base, fanIds: [id] }), /要求自摸/)
    assert.equal(scoringError({ ...base, fanIds: [id], discarder: 0 }), '')
  }
  for (const id of [43, 45, 47, 52, 59]) {
    assert.throws(() => confirm({ ...base, fanIds: [id], discarder: 0 }), /要求点和/)
    assert.equal(scoringError({ ...base, fanIds: [id] }), '')
  }
  assert.equal(confirm({ ...base, fanIds: [19, 59], discarder: 0, fan: 24 }).fan, 24)
  assert.throws(() => confirm({ ...base, fanIds: [28, 80], fan: 17 }), /自摸/)
})

test('暂存不完整输入、普通改分和旧盘编辑，相互独立且不改变已确认分数', () => {
  const done = recordRound(game, 0, base, 1200)
  const before = scoreSummary(done.records)
  const one = stageRound(done, 0, enterFan(base, '25'))
  const two = stageRound(one, 1, enterFan({ ...base, adjustments: [-3, 7, 0, 0] }, ''))
  const restart = checkedMatch(JSON.parse(JSON.stringify(two)), 0)
  assert.deepEqual(scoreSummary(restart.records), before)
  assert.equal(openRoundDraft(restart, 0).fan, 25)
  assert.equal(openRoundDraft(restart, 1).fanText, '')
  assert.equal(fanName(openRoundDraft(restart, 1), true), '未标记番种')
  assert.deepEqual(openRoundDraft(restart, 1).adjustments, [-3, 7, 0, 0])
  const edited = recordRound(restart, 0, openRoundDraft(restart, 0), 1300)
  assert.equal(edited.records.length, 1)
  assert.equal(edited.roundDrafts[0], undefined)
  assert.equal(edited.roundDrafts[1].fanText, '')
})
