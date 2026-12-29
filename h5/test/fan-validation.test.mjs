import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true }, appType: 'custom',
})
after(() => vite.close())
const {
  emptyRound, newMatchRecord, openRoundDraft, recordRound, roundChanges, stageRound, toggleRoundFan,
  suggestRoundFan, fanName, FAN_OPTIONS: options,
} = await vite.ssrLoadModule('/src/core/matches.ts')
const { validateFanSelection: assess } = await vite.ssrLoadModule('/src/core/fan-validation.ts')
const { fanLabel } = await vite.ssrLoadModule('/src/core/fan-labels.ts')
const { checkedMatch, mergeMatch } = await vite.ssrLoadModule('/src/android/storage.ts')
const { matchReport } = await vite.ssrLoadModule('/src/android/matchReport.ts')

const byName = new Map(options.map(f => [f.name, f]))
const ids = options.map(f => f.id)
const pick = (...tags) => tags.reduce(toggleRoundFan, emptyRound())

// Independent fixture from the user's 37-row comparison (revision 96157720).
// Match aliases 门前清 → 门清, 单钓 → 单钓将 and 同刻 → 双同刻.
const reference = [
  '大四喜 三风刻 圈风刻 门风刻 碰碰和',
  '大三元 双箭刻 箭刻',
  '绿一色 混一色',
  '九莲宝灯 清一色 门清 不求人',
  '四杠 碰碰和 单钓将',
  '连七对 清一色 七对 平和',
  '十三幺 五门齐 门清 不求人 单钓将',
  '清幺九 碰碰和 混幺九 双同刻 无字',
  '小四喜 三风刻',
  '小三元 箭刻',
  '字一色 碰碰和',
  '四暗刻 门清 碰碰和 不求人',
  '一色双龙会 老少副 一般高 清一色 平和 缺一门',
  '一色四同顺 一色三节高 一般高 四归一',
  '一色四节高 一色三同顺 碰碰和',
  '混幺九 碰碰和 幺九刻',
  '七对 门清 不求人 单钓将',
  '七星不靠 五门齐 不求人 单钓将',
  '全双刻 碰碰和 断幺',
  '清一色 无字',
  '一色三同顺 一色三节高 一般高',
  '一色三节高 一色三同顺',
  '全大 大于五',
  '全中 断幺',
  '全小 小于五',
  '三色双龙会 喜相逢 老少副 平和 无字',
  '全带五 断幺',
  '全不靠 五门齐 不求人 单钓将',
  '大于五 无字',
  '小于五 无字',
  '推不倒 缺一门',
  '三色三同顺 喜相逢',
  '妙手回春 自摸',
  '杠上开花 自摸',
  '抢杠和 和绝张',
  '全求人 单钓将',
  '平和 无字',
].flatMap(line => {
  const [parent, ...children] = line.split(' ').map(name => byName.get(name))
  return children.map(child => [parent, child])
})

test('82 个标签同一套编号和中英文名称，73 项基准按正反两种顺序检查小计和回填', () => {
  assert.deepEqual(ids, Array.from({ length: 82 }, (_, i) => i + 1))
  assert.equal(byName.size, 82)
  for (const f of options) assert.doesNotMatch(fanLabel(f.name, 'en'), /[\u4e00-\u9fff]/)
  assert.equal(byName.get('单钓将').id, 79)
  assert.equal(byName.get('明暗杠').fan, 5)
  assert.equal(reference.length, 73)
  for (const [parent, child] of reference) {
    for (const input of [[parent.id, child.id], [child.id, parent.id]]) {
      const result = assess(input)
      const round = pick(...input)
      assert.deepEqual(result.effectiveIds, [parent.fan === child.fan ? input[0] : parent.id])
      assert.equal(result.total, parent.fan)
      assert.equal(round.fan, Math.max(8, parent.fan))
      assert.deepEqual(round.fanIds, input)
      assert.equal(toggleRoundFan(round, parent.id).fan, Math.max(8, child.fan))
    }
  }
})

test('全大与大于五、全小与小于五均只计 24 番，撤去主番恢复 12 番', () => {
  for (const [a, b] of [[25, 36], [27, 37]]) {
    assert.equal(pick(a, b).fan, 24)
    assert.equal(pick(b, a).fan, 24)
    assert.equal(toggleRoundFan(pick(b, a), a).fan, 12)
    assert.equal(pick(a, b, 76).fan, 24)
  }
})

test('3,321 对标签逐一验证，未列明的不误伤，杠、暗刻、听牌各自择一', () => {
  const exclusive = new Set(reference.map(([a, b]) => [a.id, b.id].sort().join('/')))
  const additional = [
    [1, 73], [4, 73], [6, 56, 59, 79], [8, 55, 73], [10, 54], [11, 55, 73],
    [13, 19, 70, 71, 76], [14, 70, 71, 72], [16, 69, 70, 71, 72], [18, 55], [20, 59],
    [25, 76], [27, 76], [29, 69, 71], [34, 59], [53, 64], [54, 67],
  ]
  for (const [parent, ...children] of additional) {
    for (const child of children) exclusive.add([parent, child].sort().join('/'))
  }
  const groups = [[5, 17, 53, 57, 62, 74, 82], [12, 33, 64], [77, 78, 79]]
  let pairs = 0
  for (const a of options) for (const b of options) {
    if (a.id >= b.id) continue
    const group = groups.some(g => g.includes(a.id) && g.includes(b.id))
    const noFan = [a.id, b.id].includes(43) && b.id !== 81
    const one = group || exclusive.has([a.id, b.id].sort().join('/'))
    const expected = noFan ? 8 : one ? Math.max(a.fan, b.fan) : a.fan + b.fan
    for (const input of [[a.id, b.id], [b.id, a.id]]) {
      assert.equal(assess(input).total, expected, a.name + ' + ' + b.name)
    }
    pairs++
  }
  assert.equal(pairs, 3321)
})

test('35,040 次三标签排列，选择顺序不改变小计，移除不计项不改变计分项', () => {
  let checked = 0
  for (const [{ id: a }, { id: b }] of reference) for (const c of ids) {
    if (a === c || b === c) continue
    const expected = assess([a, b, c]).total
    for (const input of [[a,b,c], [a,c,b], [b,a,c], [b,c,a], [c,a,b], [c,b,a]]) {
      const result = assess(input)
      assert.equal(result.total, expected, String(input))
      for (const skip of result.ignoredIds) {
        assert.deepEqual(assess(input.filter(x => x !== skip)).effectiveIds, result.effectiveIds, String(input))
      }
      checked++
    }
  }
  assert.equal(checked, 35040)
})

test('主番已排除的标签不能继续扣分，同值互斥取兼容小计更高的一种', () => {
  assert.equal(pick(1, 38, 65, 66, 48).fan, 88)
  assert.equal(pick(5, 48, 79).fan, 88)
  assert.equal(pick(12, 59, 48).fan, 64)
  assert.equal(pick(6, 19, 60).fan, 88)
  assert.equal(pick(60, 76, 28).fan, 18)
  for (const [a, b, extra, expected] of [
    [1,75,38,89], [4,76,22,89], [5,64,53,90], [6,76,22,89], [9,75,38,65],
    [13,56,19,68], [13,59,19,66], [13,79,19,65], [15,24,23,72], [15,69,23,49], [17,64,53,34],
  ]) {
    assert.equal(assess([a, b]).total, expected)
    assert.equal(assess([extra, b, a]).total, expected)
  }
  assert.equal(assess([23, 24, 69]).total, 25)
  assert.equal(assess([24, 23, 69]).total, 25)
  assert.equal(pick(5, 12, 17, 53, 64, 74).fan, 152)
  assert.equal(pick(17, 12).fan, 96)
  assert.deepEqual(assess([82, 62, 74, 57]).effectiveIds, [82])
  assert.deepEqual(assess([1, 1, 38, 999]).effectiveIds, [1])
})

test('缺一门六个例外、推不倒、清幺九与幺九刻归属', () => {
  for (const id of [2, 10, 38, 14, 15, 16]) assert.equal(assess([id, 75]).total, options[id - 1].fan + 1)
  assert.equal(assess([10, 55, 75]).total, 69)
  assert.equal(assess([40, 75]).total, 8)
  assert.equal(assess([8, 63, 32]).total, 80)
  assert.equal(assess([2, 73, 75]).total, 90)
  assert.equal(assess([2, 73, 75], { terminalInPattern: true }).total, 89)
  assert.equal(assess([4, 73]).total, 88)
  assert.equal(assess([4, 73], { nineGates258: true }).total, 89)
  assert.deepEqual(assess([4], { nineGates258: true }).automaticIds, [73])
  assert.equal(fanName(suggestRoundFan(pick(4), { nineGates258: true })), '九莲宝灯/幺九刻')
})

test('般逢老连按顺子数量限额，ID 50 是三顺子，42 不是；多面听不计单听番', () => {
  assert.equal(assess([50, 69, 70]).total, 7)
  assert.equal(assess([42, 69, 70]).total, 10)
  assert.equal(assess([41, 70, 69]).total, 9)
  assert.equal(assess([69, 70, 71, 72]).total, 3)
  assert.equal(assess([69, 70, 71, 72], { threeChows: true }).total, 2)
  for (const id of [13, 14, 16, 29]) assert.deepEqual(assess([id, 69, 70, 71, 72]).effectiveIds, [id])
  for (const id of [23, 28, 30, 39, 41, 50]) assert.equal(assess([id, 69, 70, 71, 72]).total, options[id - 1].fan + 1)
  assert.equal(assess([77,78,79]).total, 1)
  assert.equal(assess([77,78,79], { multipleWaits: true }).total, 0)
})

test('花牌在起和线外另计，补花成和不误计杠上开花，不重复加自摸', () => {
  assert.equal(pick(43, 81).fan, 9)
  assert.equal(assess([43, 1, 81], { flowerCount: 8 }).total, 16)
  assert.equal(assess([81, 60], { flowerCount: 2 }).suggestedFan, 10)
  assert.equal(assess([28, 46, 81, 80]).total, 25)
  for (const input of [[28, 46, 81], [28, 46, 81, 80]]) {
    assert.equal(assess(input, { flowerWin: true }).total, 18)
    assert.equal(assess(input, { flowerWin: true, flowerCount: 3 }).total, 20)
  }
  assert.equal(assess([44, 46, 81], { flowerWin: true }).total, 9)
  for (const id of [4, 6, 7, 12, 19, 20, 34]) assert.equal(assess([id, 56, 80]).total, options[id - 1].fan + 1)
  assert.throws(() => suggestRoundFan(pick(81), { flowerCount: 9 }))
})

test('不改写旧盘或手填番数；条件可暂存、恢复、撤销，计分与导出共用已确认结果', () => {
  const legacy = { ...emptyRound(), fanIds: [1, 38, 65, 66, 48], fan: 110, winner: 0, discarder: 2 }
  const game = { ...newMatchRecord('old', 1000), startTime: 1100, records: [legacy] }
  assert.equal(openRoundDraft(game, 0).fan, 110)
  assert.equal(recordRound(game, 0, openRoundDraft(game, 0), 1200).records[0].fan, 110)
  assert.equal(suggestRoundFan(legacy).fan, 88)
  const draft = { ...suggestRoundFan(pick(28, 46, 81), { flowerWin: true, flowerCount: 3 }), winner: 1, discarder: 1,
    penalties: [{ player: 0, type: 'wrongWin', changes: [-30, 10, 10, 10] }] }
  const saved = stageRound(game, 1, draft)
  const resumed = openRoundDraft(checkedMatch(JSON.parse(JSON.stringify(saved)), 0), 1)
  assert.throws(() => recordRound(saved, 1, { ...resumed, discarder: 2 }, 1500), /补花成和请选择自摸/)
  assert.throws(() => checkedMatch({ ...saved, records: [{ ...legacy, fanContext: { flowerCount: 9 } }] }, 0))
  assert.equal(resumed.fan, 20)
  assert.deepEqual(resumed.fanContext, draft.fanContext)
  assert.equal(fanName(resumed), '清龙/杠上开花/花牌×3/补花成和')
  const done = recordRound(saved, 1, { ...resumed, fan: 22 }, 1500)
  assert.equal(done.records[1].fan, 22)
  assert.deepEqual(roundChanges(done.records[1]), [-60, 100, -20, -20])
  assert.equal(matchReport([done], 'zh')[1].rows(done, 1)[1][13], 22)
  const revised = toggleRoundFan(openRoundDraft(done, 1), 81)
  assert.equal(revised.fan, 24)
  assert.equal(mergeMatch(done, recordRound(done, 1, revised, 1600)).records[1].fanContext, undefined)
  assert.equal(done.records[1].fanContext.flowerCount, 3)
  assert.equal(toggleRoundFan({ ...resumed, draw: true }, 46).fan, 20)
})
