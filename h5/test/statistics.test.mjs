import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
const vite = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true }, appType: 'custom',
})
after(() => vite.close())
const { emptyRound, newMatchRecord, recordRound, startMatchRecord, validateNames } = await vite.ssrLoadModule('/src/core/matches.ts')
const { personalStats, headToHead, frequentFans, percent } = await vite.ssrLoadModule('/src/core/statistics.ts')
const { playerId, rosterOf, assignPlayers, seatLabel } = await vite.ssrLoadModule('/src/core/players.ts')
const { matchReport } = await vite.ssrLoadModule('/src/android/matchReport.ts')
const { historyFilter, emptyFilters } = await vite.ssrLoadModule('/src/core/history.ts')

const start = Date.parse('2026-12-28T16:00:00Z')
const sample = n => ({ ...newMatchRecord('g' + n, start + n), names: ['小林', '小许', '甲', '乙'],
  startTime: start + 5, endTime: start + 1000 + n, playerIds: ['lin', 'xu', 'a', 'b'] })
const draw = { ...emptyRound(), draw: true }
const win = { ...emptyRound(), winner: 0, discarder: 1, fan: 24, fanIds: [25,36] }
const penalty = { player: 0, type: 'wrongWin', changes: [-30,10,10,10] }
const g1 = { ...sample(1), records: [win, draw] }
const g2 = { ...sample(2), records: [draw], names: ['林一','小许','甲','乙'] }
const g3 = { ...sample(3), records: [{ ...win, winner: 1, discarder: 1, fan: 8, fanIds: [], penalties: [penalty] }] }
const g4 = { ...sample(4), endTime: 0, records: [{ ...win, discarder: 0 }], roundDrafts: { 1: win } }
test('按编号跨场归集，按结束时间统计并列第一、最高连冠和均分，分母排除草稿', () => {
  const p = personalStats([g4, g2, g3, g1, sample(5)]).find(p => p.id === 'lin')
  assert.deepEqual([p.matches,p.completed,p.points,p.firsts,p.bestStreak,p.streak], [4,3,2,2,2,0])
  assert.deepEqual([p.high,p.low,p.wins,p.hands,p.selfDraws,p.dealIns], [48,-46,2,5,1,0])
  assert.deepEqual([p.penalties,p.deductions,p.netPenalty,p.fanSum,p.topFan],[1,-30,-30,48,24])
  assert.deepEqual(frequentFans(p), [[25,2]])
  assert.equal(percent(p.selfDraws,p.wins), '50.0%')
  assert.equal(percent(0,0), '—')
  assert.deepEqual(headToHead([g1,g2,g3,g4],'lin','xu'), {
    matches:3,wins:1,ties:1,losses:1,difference:-24,wonFrom:1,lostTo:0,
  })
})

test('老对局按姓名回溯，改名沿用原号，明确指定新编号可区分重名，冲突不静默合并', () => {
  const old = { ...g1, playerIds: undefined }
  const fresh = newMatchRecord('new', start + 10)
  const roster = rosterOf([old])
  const same = assignPlayers(fresh, old.names, [], roster, start + 11)
  assert.equal(same.playerIds[0], playerId(old,0))
  const renamed = assignPlayers(same,['林一',...same.names.slice(1)],[],roster,start + 12)
  const split = assignPlayers(fresh,old.names,['p-different'],roster,start + 13)
  const people = rosterOf([old,renamed,split])
  assert.equal(people.length,5)
  assert.equal(people.find(p=>p.id===same.playerIds[0]).name,'林一')
  assert.throws(()=>assignPlayers(fresh,old.names,[],people,start+14), /同名/)
  assert.throws(()=>assignPlayers(fresh,old.names,['a','a'],people,start+14), /两个座位/)
})

test('逐盘保留手动值并分离实际计入与排除番种，新工作表与战绩同源', () => {
  const game = recordRound({ ...g1, endTime:0, records:[] }, 0, { ...win, fan:30 }, start + 5000)
  const sheets = matchReport([game,g2,g3,g4],'zh')
  const row = sheets[1].rows(game,1)[0]
  assert.deepEqual(row.slice(13,19), [30,'全大/大于五','全大','大于五',24,'MCR-2025/1'])
  assert.deepEqual(sheets.slice(-3).map(s=>s.name), ['个人战绩','赛事汇总','番种统计'])
  const players = sheets.at(-3).rows(game,1)
  assert.equal(players.length,4)
  assert.equal(sheets.at(-3).rows(g2,2).length,0)
  assert.equal(sheets.at(-2).rows(g3,3)[0][9], 1)
  assert.equal(sheets.at(-1).rows(game,1).some(r=>r[2]==='大于五'),false)
})

test('创建日期按北京时间整日筛选，姓名、状态和日期可组合', () => {
  const f=historyFilter({ ...emptyFilters(), term:'小林', from:'2026-12-29', to:'2026-12-29',status:'done' })
  assert.equal(f(g1),true)
  assert.equal(f(g2),false)
  assert.equal(f(g4),false)
  assert.equal(f({ ...g1,createdAt:start-1 }),false)
  assert.equal(f({ ...g1,createdAt:start+86400000 }),false)
  assert.throws(()=>historyFilter({ ...emptyFilters(),from:'2026-12-30',to:'2026-12-29' }))
})

test('同桌同名必须明确区分编号，统计、导出和计分区分开局座位', () => {
  const names = ['小周','小周','甲','乙']
  assert.ok(validateNames(names))
  assert.ok(validateNames(names, ['a','a','c','d']))
  assert.ok(validateNames(names, ['a','','c','d']))
  const game = startMatchRecord({ ...newMatchRecord('dupe',start), names, playerIds:['a','b','c','d'] },start+1)
  assert.equal(seatLabel(names,0,'东'),'东·小周')
  assert.equal(seatLabel(names,1,'南'),'南·小周')
  assert.equal(seatLabel(names,2,'西'),'甲')
  const done = recordRound(game,0,win,start+2)
  const stats = personalStats([done])
  assert.equal(stats.filter(p=>p.name==='小周').length,2)
  assert.equal(stats.find(p=>p.id==='a').wins,1)
  assert.equal(stats.find(p=>p.id==='b').dealIns,1)
  assert.deepEqual(matchReport([done],'zh')[1].rows(done,1)[0].slice(11,13),['东·小周','南·小周'])
})
