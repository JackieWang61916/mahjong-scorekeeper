// Shared by the Android tag picker and the tile scorer. Names here are the
// canonical Chinese pattern names, never the localized display strings.
// See the 73 directed relationships and the 2025 supplement, appendix 1.
const covered: ReadonlyMap<string, readonly string[]> = new Map([
  ['大四喜', ['三风刻', '圈风刻', '门风刻', '碰碰和', '幺九刻']],
  ['大三元', ['双箭刻', '箭刻']],
  ['绿一色', ['混一色']],
  ['九莲宝灯', ['清一色', '门清', '不求人']],
  ['四杠', ['碰碰和', '单钓将']],
  ['连七对', ['清一色', '七对', '平和', '门清', '不求人', '单钓将']],
  ['十三幺', ['五门齐', '门清', '不求人', '单钓将']],
  ['清幺九', ['碰碰和', '混幺九', '双同刻', '无字', '全带幺', '幺九刻']],
  ['小四喜', ['三风刻']],
  ['小三元', ['箭刻', '双箭刻']],
  ['字一色', ['碰碰和', '全带幺', '幺九刻']],
  ['四暗刻', ['门清', '碰碰和', '不求人']],
  ['一色双龙会', ['清一色', '平和', '缺一门', '七对', '无字']],
  ['一色四同顺', ['一色三节高', '四归一']],
  ['一色四节高', ['一色三同顺', '碰碰和']],
  ['混幺九', ['碰碰和', '幺九刻', '全带幺']],
  ['七对', ['门清', '不求人', '单钓将']],
  ['七星不靠', ['五门齐', '门清', '不求人', '单钓将']],
  ['全双刻', ['碰碰和', '断幺']],
  ['清一色', ['无字']],
  ['一色三同顺', ['一色三节高', '一般高']],
  ['一色三节高', ['一色三同顺']],
  ['全大', ['大于五', '无字']],
  ['全中', ['断幺']],
  ['全小', ['小于五', '无字']],
  ['三色双龙会', ['平和', '无字']],
  ['全带五', ['断幺']],
  ['全不靠', ['五门齐', '门清', '不求人', '单钓将']],
  ['大于五', ['无字']],
  ['小于五', ['无字']],
  ['推不倒', ['缺一门']],
  ['三色三同顺', ['喜相逢']],
  ['妙手回春', ['自摸']],
  ['杠上开花', ['自摸']],
  ['抢杠和', ['和绝张']],
  ['全求人', ['单钓将']],
  ['双暗杠', ['双暗刻']],
  ['双箭刻', ['箭刻']],
  ['平和', ['无字']],
])

const kongs = ['四杠', '三杠', '双暗杠', '明暗杠', '双明杠', '暗杠', '明杠']
const concealed = ['四暗刻', '三暗刻', '双暗刻']
export const waits = ['边张', '坎张', '单钓将']
export const fourChowPatterns = ['一色双龙会', '一色四同顺', '一色四步高', '三色双龙会']
export const threeChowPatterns = ['一色三同顺', '清龙', '一色三步高', '花龙', '三色三同顺', '三色三步高']
export const chowPairs = ['一般高', '喜相逢', '老少副', '连六']
export const partialTerminalPatterns = ['大三元', '小三元', '小四喜', '三风刻']

type Pattern = { name: string; fan: number }
export type FanConditions = {
  flowerWin?: boolean
  nineGates258?: boolean
  terminalInPattern?: boolean
  threeChows?: boolean
  multipleWaits?: boolean
}

// All non-symmetric exclusions go from a higher value to a lower one. Only
// an accepted pattern can consume a group slot or exclude a later pattern.
function count<T extends Pattern>(ordered: T[], conditions: FanConditions) {
  const blocked = new Set<string>()
  const effective: T[] = []
  let total = 0
  let chowLimit = conditions.threeChows ? 2 : 3
  if (conditions.flowerWin) blocked.add('杠上开花')
  if (conditions.multipleWaits) for (const name of waits) blocked.add(name)
  const noFan = ordered.some(p => p.name === '无番和')
  for (const item of ordered) {
    const name = item.name
    if (blocked.has(name) || (noFan && name !== '无番和' && name !== '花牌')) continue
    if (chowPairs.includes(name)) {
      if (chowLimit === 0) continue
      chowLimit--
    }
    effective.push(item)
    total += item.fan
    for (const child of covered.get(name) ?? []) blocked.add(child)
    for (const group of [kongs, concealed, waits]) {
      if (group.includes(name)) for (const member of group) blocked.add(member)
    }
    if (fourChowPatterns.includes(name)) chowLimit = 0
    if (threeChowPatterns.includes(name)) chowLimit = Math.min(chowLimit, 1)
    if (name === '九莲宝灯' && !conditions.nineGates258) blocked.add('幺九刻')
    if (partialTerminalPatterns.includes(name) && conditions.terminalInPattern) blocked.add('幺九刻')
  }
  return { effective, total }
}

export function resolvePatterns<T extends Pattern>(patterns: readonly T[], conditions: FanConditions = {}) {
  const ordered = [...patterns].sort((a, b) => b.fan - a.fan)
  const result = count(ordered, conditions)
  // Both 24-fan interpretations are legal alternatives. Keep the one with
  // the higher compatible subtotal, breaking equal scores by selection order.
  const a = ordered.findIndex(p => p.name === '一色三同顺')
  const b = ordered.findIndex(p => p.name === '一色三节高')
  if (a < 0 || b < 0) return result
  const temp = ordered[a]
  ordered[a] = ordered[b]
  ordered[b] = temp
  const alternate = count(ordered, conditions)
  return alternate.total > result.total ? alternate : result
}
