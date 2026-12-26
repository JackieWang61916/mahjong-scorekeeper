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
const storage = await vite.ssrLoadModule('/src/android/storage.ts')
const {
  newMatchRecord, recordRound, emptyRound, stageRound, openRoundDraft, resetMatchScores, scoreSummary,
} = await vite.ssrLoadModule('/src/core/matches.ts')
const { applyPenalty, revokePenalty } = await vite.ssrLoadModule('/src/core/penalties.ts')
const game = (id, startTime = 0, endTime = 0) => ({ ...newMatchRecord(id, 1000), startTime, endTime })
const encode = data => JSON.stringify({ type: 'object', data })

function archive(t, data = []) {
  const state = { value: encode(data), writes: 0 }
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const mock = {
    getItem(key) {
      assert.equal(key, storage.MATCH_STORAGE_KEY)
      return state.value
    },
    setItem(key, value) {
      assert.equal(key, storage.MATCH_STORAGE_KEY)
      state.writes++
      state.value = value
    },
  }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: mock })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  return state
}

test('missing key is empty, selecting creates one persisted match only once', t => {
  const state = archive(t)
  state.value = null
  assert.equal(storage.countMatches(), 0)
  const match = storage.selectMatch()
  assert.deepEqual(storage.loadMatch(match.id), match)
  assert.equal(state.value, encode([match]))
  assert.equal(storage.selectMatch().id, match.id)
  assert.equal(state.writes, 1)
})

test('navigation follows archive order and rejects stale handoffs', t => {
  const done = game('finished', 1, 2)
  const waiting = game('waiting')
  const active = game('first', 1)
  const state = archive(t, [done, waiting, active, game('second', 2)])
  assert.equal(storage.selectMatch().id, 'first')
  state.value = encode([done, waiting])
  assert.equal(storage.loadMatch(active.id), undefined)
  assert.equal(storage.selectMatch().id, 'waiting')
  assert.deepEqual(storage.deleteMatch(waiting.id), [done])
  assert.equal(storage.selectMatch().id, done.id)
  assert.throws(() => storage.updateMatch(waiting))
  assert.equal(state.value, encode([done]))
})

test('legacy IDs survive insertion and deletion, unknown fields and fan IDs survive editing', t => {
  const legacy = { createdAt: 1000, startTime: 1, extra: 'legacy',
    records: [{ fan: 10, winner: 0, discarder: 1, comment: 'test' }] }
  const other = { ...game('other', 1), extension: { value: 1 },
    records: [{ ...emptyRound(), draw: true, fanIds: [999, 61, 61] }] }
  const state = archive(t, [legacy, other])
  const before = state.value
  const match = storage.loadMatch('legacy-0')
  assert.deepEqual(match.records[0].adjustments, [0, 0, 0, 0])
  assert.deepEqual(match.records[0].fanIds, [])
  assert.equal(state.value, before)
  const inserted = storage.createMatch()
  assert.deepEqual(storage.loadMatches().map(item => item.id), [inserted.id, 'legacy-0', 'other'])
  const edited = recordRound(match, 0, { ...emptyRound(), fan: 12, winner: 1, discarder: 3 }, 2)
  storage.updateMatch(recordRound(edited, 1, { ...emptyRound(), draw: true }, 3))
  const remaining = storage.deleteMatch(inserted.id)
  assert.equal(remaining[0].extra, 'legacy')
  assert.equal(remaining[0].records[0].comment, 'test')
  assert.equal(remaining[0].records[0].fan, 12)
  assert.equal(remaining[0].records.length, 2)
  assert.deepEqual(remaining[1], other)
  assert.deepEqual(storage.loadMatches(), remaining)
  assert.equal(state.writes, 3)
})

test('corrupt data, duplicate IDs and failed reads never turn into an empty or overwritten archive', t => {
  const state = archive(t)
  const valid = game('valid')
  for (const raw of ['', encode([valid]).slice(0, -1), 'null', '{}', encode('bad'), encode([valid, null]),
    encode([valid, valid]), encode([{}]), encode([{ ...valid, records: 'bad' }]),
    ...[null, {}, { fan: 10, winner: -1, discarder: 3 }, { draw: true, adjustments: [0, 'oops'] }]
      .map(row => encode([{ ...valid, records: [row] }])),
    encode([valid, { records: [] }, game('legacy-1')])]) {
    state.value = raw
    assert.throws(() => storage.countMatches())
    assert.throws(() => storage.createMatch())
    assert.throws(() => storage.updateMatch(valid))
    assert.throws(() => storage.deleteMatch(valid.id))
    assert.throws(() => storage.saveMatches([valid]))
    assert.equal(state.value, raw)
  }
  localStorage.getItem = () => { throw Error('read failed') }
  assert.throws(() => storage.createMatch(), /read failed/)
  assert.equal(state.writes, 0)
})

test('a failed write cannot leak into subsequent reads or navigation', t => {
  const original = game('a', 1)
  const state = archive(t, [original])
  const selected = storage.selectMatch()
  selected.name = 'unsaved'
  localStorage.setItem = () => { throw Error('quota') }
  assert.throws(() => storage.updateMatch(selected), /quota/)
  assert.throws(() => storage.deleteMatch(original.id), /quota/)
  assert.throws(() => storage.createMatch(), /quota/)
  assert.equal(state.value, encode([original]))
  assert.deepEqual(storage.loadMatch(original.id), original)
})

test('暂存跨页面恢复，重复确认不重复扣分，撤销后旧字段不会被存档合并复活', t => {
  const original = game('test', 1001)
  const state = archive(t, [original])
  const entry = { player: 0, type: 'wrongWin', changes: [-30, 10, 10, 10] }
  const first = stageRound(original, 0, applyPenalty(openRoundDraft(original, 0), entry))
  storage.updateMatch(first)
  const restored = storage.selectMatch()
  assert.equal(restored.records.length, 0)
  const draft = openRoundDraft(restored, 0)
  assert.deepEqual(draft.penalties, [entry])
  const settled = recordRound(restored, 0, { ...draft, winner: 1, discarder: 1 }, 2000)
  storage.updateMatch(settled)
  storage.updateMatch(settled)
  const saved = storage.loadMatch(original.id)
  assert.equal(saved.roundDrafts, undefined)
  assert.equal(saved.records.length, 1)
  assert.deepEqual(scoreSummary(saved.records).totals, [-46, 58, -6, -6])
  storage.updateMatch(stageRound(saved, 0, revokePenalty(openRoundDraft(saved, 0), 0)))
  const editing = storage.loadMatch(original.id)
  assert.deepEqual(editing.records[0].penalties, [entry])
  assert.deepEqual(openRoundDraft(editing, 0).penalties, [])
  storage.updateMatch(recordRound(editing, 0, openRoundDraft(editing, 0), 3000))
  const cleared = storage.loadMatch(original.id)
  assert.equal(cleared.records[0].penalties, undefined)
  assert.deepEqual(scoreSummary(cleared.records).totals, [-16, 48, -16, -16])
  storage.updateMatch(first)
  storage.updateMatch(resetMatchScores(first))
  assert.equal(JSON.parse(state.value).data[0].roundDrafts, undefined)
})

test('损坏的处罚和草稿不能覆盖原始存档', t => {
  const state = archive(t)
  const started = game('a', 1)
  const entry = { player: 0, type: 'wrongWin', changes: [-30, 10, 10, 10] }
  const hand = { ...emptyRound(), fan: 8, winner: 1, discarder: 0, penalties: [entry] }
  for (const row of [
    { records: [{ ...hand, winner: 0 }] },
    { records: [{ ...hand, penalties: [entry, entry] }] },
    { records: [{ ...hand, penalties: [{ ...entry, changes: [1, 2, 3] }] }] },
    { roundDrafts: { 0: { ...hand, penalties: [{ ...entry, type: 'unknown' }] } } },
    { roundDrafts: { 0: { ...hand, winner: 4 } } }, { roundDrafts: { 2: hand } },
    { roundDrafts: { 'x': hand } }, { roundDrafts: null },
  ]) {
    const raw = encode([{ ...started, ...row }])
    state.value = raw
    assert.throws(() => storage.loadMatches())
    assert.throws(() => storage.updateMatch(started))
    assert.equal(state.value, raw)
  }
  assert.equal(state.writes, 0)
})

test('处罚暂存失败仍保留上次确认的分数和草稿', t => {
  const started = game('offline', 1)
  const saved = recordRound(started, 0, { ...emptyRound(), draw: true }, 1234)
  const entry = { player: 2, type: 'falseWin', changes: [1, 1, -3, 1] }
  const pending = stageRound(saved, 1, applyPenalty(emptyRound(), entry))
  const state = archive(t, [pending])
  localStorage.setItem = () => { throw Error('quota') }
  assert.throws(() => storage.updateMatch(stageRound(pending, 1, emptyRound())), /quota/)
  assert.equal(state.value, encode([pending]))
  assert.deepEqual(storage.loadMatch('offline'), pending)
})
