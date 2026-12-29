import { playerIndexes, reviewFans, scoreSummary, type MatchRecord } from './matches'
import { playerId, rosterOf, type Player } from './players'

export type PlayerStats = Player & {
  matches: number; completed: number; firsts: number; streak: number; bestStreak: number
  points: number; high: number | null; low: number | null
  hands: number; wins: number; selfDraws: number; dealIns: number
  fanSum: number; topFan: number | null; fans: Map<number, number>
  penalties: number; deductions: number; netPenalty: number
}

export const ratio = (n: number, d: number) => d > 0 ? n / d : null
export const mean = (n: number, d: number) => d > 0 ? Math.round(n / d * 100) / 100 : null
export const percent = (n: number, d: number) => d > 0 ? (100 * n / d).toFixed(1) + '%' : '—'
export const frequentFans = (player: PlayerStats) =>
  [...player.fans].sort((a, b) => b[1] - a[1] || a[0] - b[0])

// Match records and win streaks use finished games only. Hand rates include
// confirmed hands in ongoing matches. A draft is never a second hand.
export function personalStats(matches: readonly MatchRecord[]): PlayerStats[] {
  const players = new Map<string, PlayerStats>()
  for (const p of rosterOf(matches)) players.set(p.id, {
    ...p, matches: 0, completed: 0, firsts: 0, streak: 0, bestStreak: 0, points: 0, high: null, low: null,
    hands: 0, wins: 0, selfDraws: 0, dealIns: 0, fanSum: 0, topFan: null, fans: new Map(),
    penalties: 0, deductions: 0, netPenalty: 0,
  })
  const games = matches.filter(m => m.records.length).sort((a, b) =>
    (a.endTime || a.createdAt) - (b.endTime || b.createdAt) || a.createdAt - b.createdAt || a.id.localeCompare(b.id))
  for (const game of games) {
    const seats = playerIndexes.map(seat => players.get(playerId(game, seat)))
    const { totals, rankings } = scoreSummary(game.records)
    seats.forEach((p, i) => {
      if (!p) return
      p.matches++
      p.hands += game.records.length
      if (!game.endTime) return
      p.completed++
      p.points += totals[i]
      p.high = Math.max(p.high ?? totals[i], totals[i])
      p.low = Math.min(p.low ?? totals[i], totals[i])
      if (rankings[i] === '一') {
        p.firsts++
        p.bestStreak = Math.max(p.bestStreak, ++p.streak)
      } else p.streak = 0
    })
    for (const hand of game.records) {
      for (const entry of hand.penalties ?? []) {
        const offender = seats[entry.player]
        if (offender) offender.penalties++
        seats.forEach((p, i) => {
          if (!p) return
          p.deductions += Math.min(0, entry.changes[i])
          p.netPenalty += entry.changes[i]
        })
      }
      if (hand.draw || hand.fan <= 0) continue
      const winner = seats[hand.winner]
      const payer = seats[hand.discarder]
      if (payer && hand.winner !== hand.discarder) payer.dealIns++
      if (!winner) continue
      winner.wins++
      if (hand.winner === hand.discarder) winner.selfDraws++
      winner.fanSum += hand.fan
      winner.topFan = Math.max(winner.topFan ?? 0, hand.fan)
      for (const id of new Set(reviewFans(hand).counted)) winner.fans.set(id, (winner.fans.get(id) ?? 0) + 1)
    }
  }
  return [...players.values()].filter(p => p.matches)
    .sort((a, b) => Number(!!b.completed) - Number(!!a.completed)
      || b.points - a.points || b.firsts - a.firsts || b.hands - a.hands || a.name.localeCompare(b.name))
}

export function headToHead(matches: MatchRecord[], left: string, right: string) {
  const result = { matches: 0, wins: 0, ties: 0, losses: 0, difference: 0, wonFrom: 0, lostTo: 0 }
  if (!left || !right || left === right) return result
  for (const m of matches) {
    if (!m.endTime || !m.records.length) continue
    const a = playerIndexes.find(i => playerId(m, i) === left)
    const b = playerIndexes.find(i => playerId(m, i) === right)
    if (a === undefined || b === undefined) continue
    const { totals } = scoreSummary(m.records)
    const diff = totals[a] - totals[b]
    result.matches++
    result.difference += diff
    if (diff > 0) result.wins++
    else if (diff < 0) result.losses++
    else result.ties++
    for (const hand of m.records) {
      if (hand.draw || hand.fan <= 0) continue
      if (hand.winner === a && hand.discarder === b) result.wonFrom++
      if (hand.winner === b && hand.discarder === a) result.lostTo++
    }
  }
  return result
}
