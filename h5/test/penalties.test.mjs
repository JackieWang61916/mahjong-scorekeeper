import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
  appType: 'custom',
})
after(() => vite.close())
const {
  emptyRound, newMatchRecord, cloneRecord, startMatchRecord, recordRound, resetMatchScores, undoLastRound,
  roundChanges, roundBreakdown, scoreSummary, rankedPlayers, stageRound, openRoundDraft, discardRoundDraft,
} = await vite.ssrLoadModule('/src/core/matches.ts')
const {
  applyPenalty, revokePenalty, isWinBlocked, parsePenaltyAmount,
} = await vite.ssrLoadModule('/src/core/penalties.ts')

const match = () => startMatchRecord({ ...newMatchRecord('offline', 1000), names: ['甲', '乙', '丙', '丁'] }, 1100)
const selfDraw = () => ({ ...emptyRound(), winner: 1, discarder: 1, fan: 8 })
const east = () => ({ player: 0, type: 'wrongWin', changes: [-30, 10, 10, 10] })

test('东家错和，南家 8 番自摸，四家仅结算一盘', () => {
  const draft = applyPenalty(selfDraw(), east())
  const saved = recordRound(match(), 0, draft, 1200)
  assert.equal(saved.records.length, 1)
  assert.deepEqual(roundBreakdown(saved.records[0]), {
    hand: [-16, 48, -16, -16],
    adjustments: [0, 0, 0, 0],
    penalties: [-30, 10, 10, 10],
    total: [-46, 58, -6, -6],
  })
  assert.deepEqual(scoreSummary(saved.records).totals, [-46, 58, -6, -6])
  assert.deepEqual(recordRound(saved, 0, draft, 1500), saved)
})

test('仅勾选的选手停和，允许零分、非零和、受罚人点炮，以及其他人被扣分仍可和牌', () => {
  const original = selfDraw()
  const marked = applyPenalty(original, { player: 1, type: 'wrongTile', changes: [0, 0, 0, 0] })
  assert.equal(marked.winner, -1)
  assert.equal(original.winner, 1)
  assert.throws(() => recordRound(match(), 0, { ...marked, winner: 1, discarder: 0 }, 1300), /停和/)
  const changed = applyPenalty(marked, { player: 1, type: 'falseWin', changes: [-9, 12, -7, 10] })
  assert.deepEqual([0, 1, 2, 3].map(i => isWinBlocked(changed, i)), [false, true, false, false])
  const saved = recordRound(match(), 0, { ...changed, winner: 2, discarder: 1 }, 1300)
  assert.deepEqual(roundChanges(saved.records[0]), [-17, -4, 25, 2])
  assert.deepEqual(roundChanges(recordRound(saved, 1, selfDraw(), 1400).records[1]), [-16, 48, -16, -16])
})

test('同人改判、多人叠加、逐笔撤销，荒庄仍结算独立调整和所有处罚', () => {
  const original = { ...emptyRound(), draw: true, adjustments: [1, -2, 3, -4] }
  const first = applyPenalty(original, east())
  const both = applyPenalty(first, { player: 3, type: 'falseWin', changes: [6, 4, 2, -15] })
  const revised = applyPenalty(both, { player: 0, type: 'wrongTile', changes: [-8, 1, 0, 0] })
  assert.equal(revised.penalties.length, 2)
  assert.equal(revised.penalties[0].type, 'wrongTile')
  assert.deepEqual(roundChanges(recordRound(match(), 0, revised, 1250).records[0]), [-1, 3, 5, -19])
  const undone = revokePenalty(revised, 0)
  assert.equal(isWinBlocked(undone, 0), false)
  assert.equal(isWinBlocked(undone, 3), true)
  assert.deepEqual(roundChanges(undone), [7, 2, 5, -19])
  assert.deepEqual(roundChanges(revokePenalty(undone, 3)), original.adjustments)
  assert.deepEqual(roundChanges(first), [-29, 8, 13, 6])
  assert.deepEqual(roundChanges(both), [-23, 12, 15, -9])
})

test('按盘暂存未完成录入，历史盘与下一盘互不覆盖，不改确认成绩，取消和重置清理草稿', () => {
  const started = match()
  const first = recordRound(started, 0, selfDraw(), 1200)
  const editing = stageRound(first, 0, applyPenalty(first.records[0], east()))
  const pending = stageRound(editing, 1, applyPenalty({ ...emptyRound(), adjustments: [0, 2, 0, 1] }, east()))
  assert.equal(pending.records.length, 1)
  assert.deepEqual(scoreSummary(pending.records), scoreSummary(first.records))
  const draft = openRoundDraft(pending, 1)
  assert.equal(draft.winner, -1)
  assert.deepEqual(draft.adjustments, [0, 2, 0, 1])
  assert.deepEqual(draft.penalties, [east()])
  draft.penalties[0].changes[0] = -100
  assert.equal(openRoundDraft(pending, 1).penalties[0].changes[0], -30)
  assert.throws(() => stageRound(first, 2, emptyRound()))
  const next = recordRound(pending, 0, openRoundDraft(pending, 0), 1400)
  assert.deepEqual(scoreSummary(next.records).totals, [-46, 58, -6, -6])
  assert.ok(next.roundDrafts[1])
  assert.equal(next.roundDrafts[0], undefined)
  assert.equal(discardRoundDraft(next, 1).roundDrafts, undefined)
  assert.equal(resetMatchScores(pending).roundDrafts, undefined)
  assert.equal(undoLastRound(pending).roundDrafts, undefined)
})

test('修改已结束对局的早盘，后续累计、排名立即重算，结束时间不变', () => {
  let game = match()
  for (let i = 0; i < 16; i++) game = recordRound(game, i, { ...emptyRound(), draw: true }, 1200 + i)
  const edited = stageRound(game, 0, applyPenalty(game.records[0], east()))
  assert.deepEqual(scoreSummary(edited.records).totals, [0, 0, 0, 0])
  const corrected = recordRound(edited, 0, openRoundDraft(edited, 0), 9999)
  assert.equal(corrected.records.length, 16)
  assert.equal(corrected.endTime, game.endTime)
  assert.deepEqual(scoreSummary(corrected.records).cumulativeScores[15], east().changes)
  assert.deepEqual(rankedPlayers(corrected).map(x => x.seat), [1, 2, 3, 0])
  assert.equal(recordRound(corrected, 15, selfDraw(), 9999).endTime, game.endTime)
  assert.throws(() => recordRound(corrected, 16, selfDraw(), 1400))
})

test('金额必须为带符号或无符号整数，非法输入、越界受罚人、重复受罚人不入账', () => {
  assert.deepEqual(['-30', '+10', '0', ' 18 '].map(parsePenaltyAmount), [-30, 10, 0, 18])
  for (const bad of ['', '-', '1e2', '2.3', '2.0', 'NaN', '123abc', '9007199254740992']) {
    assert.throws(() => parsePenaltyAmount(bad))
  }
  for (const bad of [{ player: -1 }, { player: 4 }, { type: 'bad' }, { changes: [1, 2, 3] },
    { changes: [1.5, 0, 0, 0] }, { changes: [1, '2', 3, 4] }]) {
    assert.throws(() => applyPenalty(selfDraw(), { ...east(), ...bad }))
  }
  assert.throws(() => recordRound(match(), 0, { ...selfDraw(), penalties: [east(), east()] }, 1200))
})

test('旧记录不含处罚也可回看，复制和确认不共享处罚数组', () => {
  const old = selfDraw()
  assert.deepEqual(roundBreakdown(old).penalties, [0, 0, 0, 0])
  const penalty = east()
  const draft = applyPenalty(old, penalty)
  const copy = cloneRecord(draft)
  const saved = recordRound(match(), 0, draft, 1300)
  penalty.changes[0] = -500
  copy.penalties[0].changes[1] = 0
  assert.deepEqual(draft.penalties[0].changes, [-30, 10, 10, 10])
  draft.penalties[0].changes[0] = 0
  assert.deepEqual(saved.records[0].penalties, [east()])
})

test('遍历四人所有停和组合，和牌资格仅由受罚人决定，点炮和荒庄始终允许', () => {
  const slots = [0, 1, 2, 3]
  for (let mask = 0; mask < 16; mask++) {
    const penalties = slots.filter(i => mask & (1 << i)).map(player => ({
      player, type: 'falseWin', changes: [player + 1, -5, 0, 3 - player],
    }))
    const sums = slots.map(i => penalties.reduce((sum, item) => sum + item.changes[i], 0))
    const round = { ...emptyRound(), fan: 8, adjustments: [2, -2, 1, -1] }
    for (const winner of slots) {
      for (const discarder of slots) {
        const play = { ...round, winner, discarder }
        const save = () => recordRound(match(), 0, { ...play, penalties }, 1200)
        if (mask & (1 << winner)) {
          assert.throws(save, /停和/)
        } else {
          const expected = roundChanges(play).map((n, i) => n + sums[i])
          assert.deepEqual(roundChanges(save().records[0]), expected)
        }
      }
    }
    const draw = recordRound(match(), 0, { ...round, penalties, draw: true }, 1200)
    assert.deepEqual(roundChanges(draw.records[0]), sums.map((n, i) => n + round.adjustments[i]))
  }
})
