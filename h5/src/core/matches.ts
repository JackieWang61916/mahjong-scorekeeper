import { FAN_BY_ID } from './fans'
import { MIN_FAN, fanContextFor, validateFanSelection, type FanContext } from './fan-validation'
import { clonePenalties, isWinBlocked, penaltyTotals, validatePenalties, type Penalty } from './penalties'
export { FAN_OPTIONS, FAN_GROUPS } from './fans'
export { MIN_FAN } from './fan-validation'

export const WINDS = ['东', '南', '西', '北']
const RANKS = ['一', '二', '三', '四']
export const playerIndexes = [0, 1, 2, 3]
export const ROUND_COUNT = 16
export const roundLabels = Array.from({ length: ROUND_COUNT }, (_, index) =>
  `${WINDS[Math.floor(index / 4)]}风${WINDS[index % 4]}`)

export type RoundRecord = {
  adjustments: number[]
  fan: number
  winner: number
  discarder: number
  draw: boolean
  fanIds: number[]
  // Incomplete input is kept only in an unconfirmed draft.
  fanText?: string
  fanResult?: { version: string; counted: number[]; ignored: number[]; suggested: number }
  fanContext?: FanContext
  penalties?: Penalty[]
}

export type MatchRecord = {
  id: string
  name: string
  createdAt: number
  startTime: number
  endTime: number
  names: string[]
  playerIds?: string[]
  playerUpdatedAt?: number[]
  records: RoundRecord[]
  // Pending edits never participate in totals or the count of confirmed hands.
  roundDrafts?: Record<number, RoundRecord>
}

export function emptyRound(): RoundRecord {
  return { adjustments: [0, 0, 0, 0], fan: 0, winner: -1, discarder: -1, draw: false, fanIds: [] }
}

export function cloneRecord(record: RoundRecord): RoundRecord {
  const copy = { ...record, adjustments: [...record.adjustments], fanIds: [...record.fanIds] }
  if (record.fanContext) copy.fanContext = { ...record.fanContext }
  if (record.fanResult) copy.fanResult = {
    ...record.fanResult, counted: [...record.fanResult.counted], ignored: [...record.fanResult.ignored],
  }
  if (record.penalties) copy.penalties = clonePenalties(record.penalties)
  return copy
}

function beijingDateTime(timestamp: number) {
  const date = new Date(timestamp + 8 * 60 * 60 * 1000)
  const pad = (value: number) => String(value).padStart(2, '0')
  return {
    day: [date.getUTCFullYear(), pad(date.getUTCMonth() + 1), pad(date.getUTCDate())],
    time: [pad(date.getUTCHours()), pad(date.getUTCMinutes()), pad(date.getUTCSeconds())],
  }
}

export function formatTimestamp(timestamp: number): string {
  const { day, time } = beijingDateTime(timestamp)
  return `${day.join('-')} ${time.join(':')}`
}

export function formatMatchName(timestamp: number): string {
  const { day, time } = beijingDateTime(timestamp)
  return `${day.join('')}-${time[0]}${time[1]}`
}

export function newMatchRecord(id: string, now: number): MatchRecord {
  return { id, name: formatMatchName(now), createdAt: now, startTime: 0, endTime: 0, names: ['', '', '', ''], records: [] }
}

export function validateNames(names: string[], ids?: string[]): string {
  const trimmed = names.map((name) => name.trim())
  if (trimmed.length !== playerIndexes.length || trimmed.some((name) => !name)) return '请输入四名参赛选手姓名'
  if (new Set(trimmed).size !== trimmed.length) {
    if (!ids) return '参赛选手姓名不能相同'
    const repeated = trimmed.map((n, i) => trimmed.indexOf(n) !== trimmed.lastIndexOf(n) ? ids[i] : null)
      .filter(id => id !== null)
    if (repeated.some(id => !id) || new Set(repeated).size !== repeated.length) return '同名选手请先选择编号'
  }
  return ''
}

export function startMatchRecord(match: MatchRecord, now: number): MatchRecord {
  if (match.startTime) return match
  const error = validateNames(match.names, match.playerIds)
  if (error) throw new Error(error)
  return { ...match, names: match.names.map((name) => name.trim()), startTime: now, endTime: 0, records: [] }
}

export function toggleRoundFan(record: RoundRecord, id: number): RoundRecord {
  if (record.draw || !FAN_BY_ID.has(id)) return record
  const fanIds = record.fanIds.includes(id) ? record.fanIds.filter((value) => value !== id) : [...record.fanIds, id]
  return suggestRoundFan({ ...record, fanIds }, {}, record)
}

export function enterFan(record: RoundRecord, value: string | number): RoundRecord {
  const text = String(value)
  const next = { ...record, fan: 0 }
  if (/^\d+$/.test(text) && Number.isSafeInteger(Number(text))) {
    next.fan = Number(text)
    delete next.fanText
  } else next.fanText = text
  return next
}

// Changing a note without changing the subtotal must not erase manual input.
// Calling with no change is the explicit "Use suggestion" action.
export function suggestRoundFan(record: RoundRecord, change: FanContext = {}, before?: RoundRecord): RoundRecord {
  if (record.draw) return record
  const next = { ...record.fanContext, ...change }
  const { context, suggestedFan, total } = validateFanSelection(record.fanIds, next)
  const prior = before ?? (Object.keys(change).length ? record : undefined)
  const previous = prior && validateFanSelection(prior.fanIds, prior.fanContext)
  const result = previous && previous.total === total && previous.suggestedFan === suggestedFan
    ? { ...record } : enterFan(record, suggestedFan)
  delete result.fanResult
  if (context) result.fanContext = context
  else delete result.fanContext
  return result
}

export function fanName(record: RoundRecord, draft = false): string {
  if (record.draw || (!draft && record.fan <= 0)) return '荒庄'
  const names = record.fanIds.map(id => {
    const name = FAN_BY_ID.get(id)?.name
    if (id === 81 && record.fanContext?.flowerCount) return name + '×' + record.fanContext.flowerCount
    return name
  })
  if (record.fanContext?.flowerWin) names.push('补花成和')
  if (record.fanContext?.nineGates258 && !record.fanIds.includes(73)) names.push('幺九刻')
  return names.filter(Boolean).join('/') || '未标记番种'
}

function finiteNumber(value: unknown, fallback = 0): number {
  const number = Number(value)
  return Number.isFinite(number) ? number : fallback
}

function adjustments(values: unknown): number[] {
  return playerIndexes.map((index) => Array.isArray(values) ? finiteNumber(values[index]) : 0)
}

function checkHandIndex(match: MatchRecord, index: number) {
  if (!match.startTime || (match.endTime && !match.records[index])) throw new Error('请在进行中的对局里计分')
  if (!Number.isInteger(index) || index < 0 || index >= ROUND_COUNT || index > match.records.length) {
    throw new Error('请按盘序计分')
  }
}

export function openRoundDraft(match: MatchRecord, index: number): RoundRecord {
  checkHandIndex(match, index)
  const saved = match.roundDrafts?.[index] ?? match.records[index]
  const draft = saved ? cloneRecord(saved) : { ...emptyRound(), fan: MIN_FAN }
  delete draft.fanResult
  return draft
}

export function stageRound(match: MatchRecord, index: number, draft: RoundRecord): MatchRecord {
  checkHandIndex(match, index)
  if (draft.penalties !== undefined) {
    validatePenalties(draft.penalties)
    penaltyTotals(draft.penalties)
    if (isWinBlocked(draft, draft.winner)) throw new Error('受罚选手本盘停和')
  }
  const snapshot = cloneRecord(draft)
  delete snapshot.fanResult
  snapshot.adjustments = adjustments(draft.adjustments)
  snapshot.fan = finiteNumber(draft.fan, MIN_FAN)
  return { ...match, roundDrafts: { ...match.roundDrafts, [index]: snapshot } }
}

export function discardRoundDraft(match: MatchRecord, index: number): MatchRecord {
  if (!match.roundDrafts?.[index]) return match
  const next = { ...match }
  const drafts = { ...match.roundDrafts }
  delete drafts[index]
  if (Object.keys(drafts).length) next.roundDrafts = drafts
  else delete next.roundDrafts
  return next
}

export function scoringError(draft: RoundRecord): string {
  if (draft.draw) return ''
  if (draft.fanText !== undefined || !Number.isSafeInteger(draft.fan) || draft.fan < MIN_FAN) return '请输入至少 8 番的整数'
  if (!Number.isSafeInteger((draft.fan + 8) * 3)) return '番数超出范围'
  if (!playerIndexes.includes(draft.winner) || !playerIndexes.includes(draft.discarder)) return '请选择和牌者与点炮者，或勾选荒庄'
  const self = draft.winner === draft.discarder
  const selection = validateFanSelection(draft.fanIds, draft.fanContext)
  if (selection.context?.flowerWin && !self) return '补花成和请选择自摸'
  if (selection.effectiveIds.some(id => [44, 46, 56, 80].includes(id)) && !self) return '所选番种要求自摸，请检查点炮者'
  if (selection.effectiveIds.some(id => [43, 45, 47, 52, 59].includes(id)) && self) return '所选番种要求点和，请检查点炮者'
  return ''
}

export function reviewFans(record: RoundRecord) {
  if (record.draw) return { version: '', counted: [], ignored: [], suggested: 0 }
  if (record.fanResult) return record.fanResult
  const result = validateFanSelection(record.fanIds, record.fanContext)
  return { version: '', counted: result.effectiveIds, ignored: result.ignoredIds, suggested: result.suggestedFan }
}

export function recordRound(match: MatchRecord, index: number, draft: RoundRecord, now: number): MatchRecord {
  checkHandIndex(match, index)
  if (draft.penalties !== undefined) validatePenalties(draft.penalties)
  if (!draft.draw && isWinBlocked(draft, draft.winner)) throw new Error('受罚选手本盘停和')
  const error = scoringError(draft)
  if (error) throw new Error(error)
  const record: RoundRecord = {
    adjustments: adjustments(draft.adjustments),
    fan: draft.draw ? 0 : draft.fan,
    winner: draft.draw ? -1 : draft.winner,
    discarder: draft.draw ? -1 : draft.discarder,
    draw: draft.draw,
    fanIds: [...draft.fanIds],
  }
  const context = fanContextFor(record.fanIds, draft.fanContext)
  if (context) record.fanContext = context
  if (!record.draw && record.fanIds.length) record.fanResult = { ...reviewFans(record), version: 'MCR-2025/1' }
  if (draft.penalties?.length) {
    record.penalties = clonePenalties(draft.penalties)
    roundChanges(record) // Reject out-of-range amounts before touching a saved hand.
  }
  const records = [...match.records]
  records[index] = record
  const endTime = match.endTime || (index === ROUND_COUNT - 1 ? now : 0)
  return { ...discardRoundDraft(match, index), records, endTime }
}

export function resetMatchScores(match: MatchRecord): MatchRecord {
  const cleared: MatchRecord = { ...match, records: [], endTime: 0 }
  delete cleared.roundDrafts
  return cleared
}

export function undoLastRound(match: MatchRecord): MatchRecord {
  if (!match.records.length) return match
  const cleared = discardRoundDraft(discardRoundDraft(match, match.records.length), match.records.length - 1)
  return { ...cleared, records: match.records.slice(0, -1), endTime: 0 }
}

function addHandPoints(record: RoundRecord, points: number[]): number[] {
  if (record.draw || record.fan <= 0) return points
  const fan = Math.max(MIN_FAN, finiteNumber(record.fan))
  const selfDraw = record.winner === record.discarder
  return points.map((value, index) => {
    if (index === record.winner) return value + (selfDraw ? (fan + 8) * 3 : fan + 24)
    if (selfDraw || index === record.discarder) return value - fan - 8
    return value - 8
  })
}

function combinePoints(base: number[], penalties: number[]) {
  return base.map((value, index) => {
    const sum = value + penalties[index]
    if (Math.abs(sum) > Number.MAX_SAFE_INTEGER) throw new Error('处罚分数超出范围')
    return sum
  })
}

export function roundChanges(record: RoundRecord): number[] {
  const base = addHandPoints(record, adjustments(record.adjustments))
  return record.penalties?.length ? combinePoints(base, penaltyTotals(record.penalties)) : base
}

export function roundBreakdown(record: RoundRecord) {
  return {
    hand: addHandPoints(record, [0, 0, 0, 0]),
    adjustments: adjustments(record.adjustments),
    penalties: penaltyTotals(record.penalties ?? []),
    total: roundChanges(record),
  }
}

export function scoreSummary(records: RoundRecord[]) {
  const roundScores = records.map(roundChanges)
  const totals = [0, 0, 0, 0]
  const cumulativeScores = roundScores.map((changes) => changes.map((value, index) => {
    totals[index] += value
    return totals[index]
  }))
  const rankings = totals.map((score) => RANKS[totals.filter((other) => other > score).length])
  return { roundScores, cumulativeScores, totals, rankings }
}

function seatsByScore(totals: number[]) {
  return [...playerIndexes].sort((a, b) => totals[b] - totals[a] || a - b)
}

export function rankedPlayers(match: MatchRecord) {
  const { totals, rankings } = scoreSummary(match.records)
  return seatsByScore(totals).map((seat) => ({
    seat, name: match.names[seat] || WINDS[seat], score: totals[seat], rank: rankings[seat],
  }))
}

export function chaseTable(names: string[], totals: number[]) {
  const order = seatsByScore(totals)
  const rows: Array<{ chaser: string; target: string; diff: number; selfDraw: number; against: number; outside: number }> = []
  for (const [position, chaser] of order.entries()) {
    for (const target of order.slice(0, position)) {
      const diff = totals[target] - totals[chaser]
      const afterBase = Math.max(diff - 32, 0)
      rows.push({
        chaser: names[chaser] || WINDS[chaser], target: names[target] || WINDS[target], diff,
        selfDraw: Math.max(Math.floor(afterBase / 4) + 1, MIN_FAN),
        against: Math.max(Math.floor(afterBase / 2) + 1, MIN_FAN),
        outside: Math.max(afterBase + 1, MIN_FAN),
      })
    }
  }
  return rows
}

// Older scoreboards may omit names, adjustments or selected fan IDs.
export function readMatchRecord(value: unknown, fallbackId: string): MatchRecord | undefined {
  if (typeof value !== 'object' || !value || Array.isArray(value)) return
  const saved = value as Partial<MatchRecord>
  const createdAt = finiteNumber(saved.createdAt)
  const id = typeof saved.id === 'string' && saved.id ? saved.id : fallbackId
  const names = Array.isArray(saved.names) ? saved.names : []
  const records = Array.isArray(saved.records) ? saved.records.map((row) => {
    const record = row && typeof row === 'object' ? row : emptyRound()
    return {
      ...record, adjustments: adjustments(record.adjustments), fan: finiteNumber(record.fan),
      winner: finiteNumber(record.winner, -1), discarder: finiteNumber(record.discarder, -1),
      draw: record.draw === true, fanIds: Array.isArray(record.fanIds) ? [...record.fanIds] : [],
      ...(record.penalties ? { penalties: clonePenalties(record.penalties) } : {}),
    }
  }) : []
  return {
    ...saved, id, createdAt, name: typeof saved.name === 'string' ? saved.name : formatTimestamp(createdAt),
    startTime: finiteNumber(saved.startTime), endTime: finiteNumber(saved.endTime),
    names: playerIndexes.map((index) => typeof names[index] === 'string' ? names[index] : ''),
    records,
    ...(saved.roundDrafts ? { roundDrafts: Object.fromEntries(
      Object.entries(saved.roundDrafts).map(([index, draft]) => [index, cloneRecord(draft)]),
    ) } : {}),
  }
}
