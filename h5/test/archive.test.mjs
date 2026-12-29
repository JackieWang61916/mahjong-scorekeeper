import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
const vite = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true }, appType: 'custom',
})
after(() => vite.close())
const { newMatchRecord, emptyRound } = await vite.ssrLoadModule('/src/core/matches.ts')
const { parseArchive, pickArchive, addArchive, savedCopies } = await vite.ssrLoadModule('/src/android/archive.ts')
const { FileMatches } = await vite.ssrLoadModule('/src/android/matchFiles.ts')
const game = id => ({ ...newMatchRecord(id, 1700000000000), names: ['甲','乙','丙','丁'], startTime: 1700000000001,
  records: [{ ...emptyRound(), fan: 8, winner: 0, discarder: 1 }] })
const folder = matches => JSON.stringify({ format: 'mcr-matches', version: 1, matches })

test('JSON 单场、全部、旧版打包均可读，损坏、未来版本及越界座位整批拒绝', () => {
  const a = game('a')
  for (const s of [JSON.stringify(a), folder([a]), JSON.stringify({ type:'object', data:[a] }), '\uFEFF' + folder([a])]) {
    assert.deepEqual(parseArchive(s).matches, [a])
  }
  for (const input of ['{', '{}', 'null', folder([a,{ id:'bad' }]), folder([{...a,id:''}]),
    folder([{...a,records:[{...a.records[0],winner:5}]}]), folder([{...a,records:Array(17).fill(a.records[0])}]),
    JSON.stringify({ format:'mcr-matches',version:2,matches:[a] })]) assert.throws(() => parseArchive(input))
})

test('流式预览按 ID 去重且不提前写入，中断重试不覆盖已保存场次', async () => {
  const raw = folder([game('a'), game('b'), game('b'), game('c')])
  const disk = new Map([['a','keep-original']])
  let offset = 0, interrupted = true
  const send = async r => {
    if (r.op === 'openJson') { offset = 0; return true }
    if (r.op === 'readJson') { const chunk = raw.slice(offset,offset+21); offset += 21; return chunk || null }
    if (r.op === 'closeJson') return true
    if (r.op === 'existing') return r.ids.map(id => disk.has(id))
    if (r.op === 'put') {
      assert.equal(r.previous, null)
      const { id } = JSON.parse(r.raw)
      if (id === 'b' && interrupted) throw new Error('disk full')
      assert.ok(!disk.has(id))
      disk.set(id,r.raw)
      return true
    }
    assert.fail(r.op)
  }
  const preview = await pickArchive(send)
  assert.equal(preview.duplicates, 2)
  assert.equal(disk.size, 1)
  await assert.rejects(addArchive(send, preview), /disk full/)
  assert.equal(disk.size, 2)
  interrupted = false
  assert.equal(await addArchive(send, await pickArchive(send)), 1)
  assert.equal(disk.get('a'), 'keep-original')
  assert.equal(disk.size,3)
  assert.equal((await pickArchive(send)).matches.length,0)
})

test('回收站跳过坏副本，不允许把其他 ID 的副本当成本场版本', async () => {
  const r = await savedCopies(async () => ({ rows: [game('a'),game('b'),{}].map((row,i) =>
    ({ key:String(i), time:1, raw:JSON.stringify(row) })), total:3 }), 'a')
  assert.deepEqual(r.rows.map(e=>e.match.id), ['a'])
  assert.equal(r.invalid,2)
  assert.equal(r.next,3)
})

test('千场历史首次分页只取 32 份完整 JSON，按编号筛选和继续只取选定记录', async () => {
  const all = Array.from({length:1000},(_,i)=>({...game(String(i)),endTime: i === 988 ? 0 : 1700001000000}))
  const events = []
  const send=async r=>{
    events.push(r)
    if (r.op==='ready') return true
    if (r.op==='page') return all.slice(r.offset,r.offset+r.limit).map(x=>JSON.stringify(x))
    if (r.op==='headers') return all.slice(r.offset,r.offset+256).map(({records,...h})=>h)
    if (r.op==='byIds') return r.ids.map(i=>JSON.stringify(all[i]))
    if (r.op==='get') return JSON.stringify(all[r.id])
    assert.fail(r.op)
  }
  const store = new FileMatches(send, true)
  assert.equal((await store.browse()).matches.length, 32)
  assert.deepEqual(events.map(e=>e.op),['ready','page'])
  assert.deepEqual((await store.browse(0, ['5','12'])).matches.map(m=>m.id),['5','12'])
  events.length=0
  const subset = await store.selectedHistory(Array.from({ length:67 }, (_,i)=>String(i*2)))
  assert.equal(subset.matches.length,67)
  assert.deepEqual(events.map(e=>[e.op,e.ids.length]),[['byIds',32],['byIds',32],['byIds',3]])
  events.length=0
  assert.equal((await store.selectMatch()).id,'988')
  assert.deepEqual(events.map(e=>e.op),['headers','headers','headers','headers','get'])
})
