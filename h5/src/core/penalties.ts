import type { RoundRecord } from './matches'

export const PENALTY_TYPES = ['wrongWin', 'wrongTile', 'falseWin'] as const
export type PenaltyType = typeof PENALTY_TYPES[number]

export type Penalty = {
  player: number
  type: PenaltyType
  // Always in original player order, independent of current seat rotation and rank.
  changes: number[]
}

export function parsePenaltyAmount(value: string): number {
  const text = value.trim()
  if (!/^[+-]?\d+$/.test(text) || !Number.isSafeInteger(Number(text))) {
    throw new Error('请为四家输入有效的整数')
  }
  return Number(text) || 0
}

export function validatePenalties(value: unknown): asserts value is Penalty[] {
  if (!Array.isArray(value) || value.length > 4) throw new Error('处罚记录无效')
  const seen = new Set<number>()
  for (const item of value) {
    if (!item || !Number.isInteger(item.player) || item.player < 0 || item.player >= 4
      || seen.has(item.player) || !PENALTY_TYPES.includes(item.type)
      || !Array.isArray(item.changes) || item.changes.length !== 4
      || ![0, 1, 2, 3].every(i => Number.isSafeInteger(item.changes[i]))) {
      throw new Error('处罚记录无效')
    }
    seen.add(item.player)
  }
}

export function clonePenalties(entries: Penalty[]): Penalty[] {
  return entries.map(entry => ({ ...entry, changes: [...entry.changes] }))
}

export function isWinBlocked(round: RoundRecord, player: number): boolean {
  return round.penalties?.some(entry => entry.player === player) ?? false
}

export function applyPenalty(round: RoundRecord, entry: Penalty): RoundRecord {
  const penalties = [...(round.penalties ?? [])]
  const index = penalties.findIndex(item => item.player === entry.player)
  if (index === -1) penalties.push(entry)
  else penalties[index] = entry
  validatePenalties(penalties)
  const next = { ...round, penalties: clonePenalties(penalties) }
  if (next.winner === entry.player) {
    if (next.discarder === next.winner) next.discarder = -1
    next.winner = -1
  }
  return next
}

export function revokePenalty(round: RoundRecord, player: number): RoundRecord {
  return { ...round, penalties: clonePenalties((round.penalties ?? []).filter(entry => entry.player !== player)) }
}

export function penaltyTotals(entries: Penalty[]): number[] {
  const sums = [0, 0, 0, 0]
  for (const entry of entries) {
    for (let i = 0; i < 4; i++) {
      sums[i] += entry.changes[i]
      if (!Number.isSafeInteger(sums[i])) throw new Error('处罚分数超出范围')
    }
  }
  return sums
}
