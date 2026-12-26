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
const { FileMatches } = await vite.ssrLoadModule('/src/android/matchFiles.ts')
const { newMatchRecord, emptyRound } = await vite.ssrLoadModule('/src/core/matches.ts')

function store(t, old) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const state = { old: JSON.stringify({ type: 'object', data: old }), files: null, ops: [], fail: '' }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem(key) {
      assert.equal(key, 'mcr-scoreboard-matches')
      return state.old
    },
    setItem() { assert.fail('The old archive must stay read-only') },
  } })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  let staged = []
  async function send(req) {
    state.ops.push(req.op)
    if (req.op === state.fail) throw new Error('disk full')
    switch (req.op) {
      case 'ready': return state.files !== null
      case 'importStart': staged = []; return 42
      case 'importBatch':
        assert.equal(req.version, 42)
        staged.push(...req.rows)
        return true
      case 'importFinish':
        assert.equal(req.version, 42)
        state.files = new Map(staged.map(raw => [JSON.parse(raw).id, raw]).reverse())
        return true
      case 'count': return state.files.size
      case 'page': return [...state.files.values()].reverse().slice(req.offset, req.offset + req.limit)
      case 'get': return state.files.get(req.id) ?? null
      case 'put': {
        const { id } = JSON.parse(req.raw)
        assert.equal(req.previous, state.files.get(id) ?? null)
        state.files.set(id, req.raw)
        return true
      }
      case 'remove':
        assert.equal(req.previous, state.files.get(req.id))
        return state.files.delete(req.id)
      default: assert.fail(req.op)
    }
  }
  return { state, repo: new FileMatches(send), restart: () => new FileMatches(send) }
}

const game = id => ({ ...newMatchRecord(id, 1000), names: ['东甲', '南乙', '西丙', '北丁'], startTime: 1200 })

test('首次迁移只运行一次，保留同分钟对局、旧 ID、扩展字段、处罚与暂存', async t => {
  const draft = { ...emptyRound(), penalties: [{ player: 1, type: 'wrongWin', changes: [1, -8, 2, 3] }] }
  const sample = Array.from({ length: 135 }, (_, i) => game('same-minute-' + i))
  sample[1] = { ...sample[1], records: [{ ...draft, draw: true }], roundDrafts: { 1: draft }, note: 'preserved' }
  delete sample[3].id
  const { state, repo, restart } = store(t, sample)
  const old = state.old
  const [count, selected] = await Promise.all([repo.countMatches(), repo.selectMatch()])
  assert.equal(count, 135)
  assert.equal(selected.id, sample[0].id)
  assert.equal(state.ops.filter(op => op === 'importStart').length, 1)
  assert.equal(state.ops.filter(op => op === 'importBatch').length, 3)
  assert.deepEqual(await restart().loadMatch(sample[1].id), sample[1])
  const pages = []
  const { matches } = await repo.history(first => pages.push(first.length))
  assert.deepEqual(pages, [64])
  assert.deepEqual(matches.map(m => m.id), sample.map((m, i) => m.id ?? 'legacy-' + i))
  assert.equal(state.old, old)
})

test('离开历史页后停止读取剩余批次，再次进入时仍可完整读取', async t => {
  const { state, repo } = store(t, Array.from({ length: 150 }, (_, i) => game('match-' + i)))
  let active = true
  await repo.history(() => { active = false }, () => active)
  assert.ok(state.ops.filter(op => op === 'page').length < 3)
  assert.equal((await repo.history()).matches.length, 150)
})

test('导入写失败不发布半份数据，重试从原存档恢复；损坏旧档不创建空目录', async t => {
  const { state, repo } = store(t, [game('a'), game('b')])
  const raw = state.old
  state.fail = 'importFinish'
  await assert.rejects(repo.createMatch(), /disk full/)
  assert.equal(state.files, null)
  assert.equal(state.old, raw)
  state.old = raw.slice(0, -1)
  state.fail = ''
  await assert.rejects(repo.countMatches())
  assert.equal(state.files, null)
  state.old = raw
  assert.equal(await repo.countMatches(), 2)
})

test('更新和删除只访问指定文件，保留其他局原文，不复活已删除的最后一局', async t => {
  const a = game('a'), b = game('b')
  const { state, repo, restart } = store(t, [a, b])
  await repo.countMatches()
  const original = state.files.get('b')
  state.ops.length = 0
  const updated = await repo.updateMatch({ ...a, name: 'changed' }, a)
  assert.deepEqual(state.ops, ['get', 'put'])
  assert.equal(state.files.get('b'), original)
  await assert.rejects(repo.updateMatch(a, a), /Stale/)
  assert.equal((await repo.loadMatch('a')).name, 'changed')
  await repo.deleteMatch(updated)
  await repo.deleteMatch(b)
  assert.equal(await restart().countMatches(), 0)
  assert.equal(await repo.loadMatch('b'), undefined)
  await assert.rejects(repo.updateMatch(b, b))
  assert.equal(state.files.size, 0)
})

test('坏文件被隔离，正常对局仍可打开，失败写入不改变旧值', async t => {
  const good = game('b')
  const { state, repo } = store(t, [game('a'), good])
  await repo.countMatches()
  state.files.set('a', '{')
  assert.deepEqual(await repo.history(), { matches: [good], unreadable: 1 })
  assert.deepEqual(await repo.selectMatch(), good)
  await assert.rejects(repo.updateMatch(game('a'), game('a')))
  state.fail = 'put'
  await assert.rejects(repo.updateMatch({ ...good, name: 'not saved' }, good))
  assert.deepEqual(await repo.loadMatch('b'), good)
  assert.equal(state.files.get('a'), '{')
})
