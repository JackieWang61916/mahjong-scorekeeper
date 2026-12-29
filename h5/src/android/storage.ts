import { ROUND_COUNT, playerIndexes, readMatchRecord, roundChanges, type MatchRecord, type RoundRecord } from '../core/matches'
import { validFanContext } from '../core/fan-validation'
import { isWinBlocked, penaltyTotals, validatePenalties } from '../core/penalties'
import { emptyMatch, MATCH_STORAGE_KEY } from '../adapters/storage'

export { emptyMatch, MATCH_STORAGE_KEY, loadNavCollapsed, saveNavCollapsed } from '../adapters/storage'

function invalid(): never {
  throw new Error('Invalid match archive')
}

function numeric(value: unknown): boolean {
  return Number.isFinite(value)
    || (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)))
}

function currentRound(row: RoundRecord, draft = false): boolean {
  if (!row || typeof row !== 'object' || Array.isArray(row)) invalid()
  const { draw, fan, winner, discarder, fanIds, adjustments } = row
  if ((draw !== undefined && typeof draw !== 'boolean')
    || (fan === undefined ? !draw : !numeric(fan))
    || (winner !== undefined && !numeric(winner))
    || (discarder !== undefined && !numeric(discarder))
    || (fanIds !== undefined && (!Array.isArray(fanIds) || !fanIds.every(Number.isFinite)))
    || (row.fanContext !== undefined && !validFanContext(row.fanContext))
    || (adjustments !== undefined && (!Array.isArray(adjustments) || adjustments.length > 4))) invalid()
  if (row.penalties !== undefined) {
    validatePenalties(row.penalties)
    if (!draw && isWinBlocked(row, Number(winner))) invalid()
    if (draft) penaltyTotals(row.penalties)
    else roundChanges(row)
  }
  if (row.fanText !== undefined && (!draft || typeof row.fanText !== 'string' || row.fanText.length > 140)) invalid()
  if (row.fanResult !== undefined) {
    const r = row.fanResult
    if (!r || typeof r.version !== 'string' || !Number.isSafeInteger(r.suggested)
      || ![r.counted, r.ignored].every(ids => Array.isArray(ids) && ids.every(Number.isSafeInteger))) invalid()
  }
  if (draft) {
    if (![winner, discarder].every(seat => seat === -1 || playerIndexes.includes(seat))) invalid()
  } else if (!draw && fan > 0 && (!playerIndexes.includes(Number(winner))
    || !playerIndexes.includes(Number(discarder)))) invalid()
  if (adjustments && !adjustments.every(Number.isFinite)) {
    if (!adjustments.every(numeric)) invalid()
    return false
  }
  return !!fanIds && adjustments?.length === 4 && draw !== undefined
    && typeof fan === 'number' && typeof winner === 'number' && typeof discarder === 'number'
}

// Only allocate normalized copies for legacy games. Current JSON is already a
// detached snapshot. Reject malformed fields before readMatchRecord can default them.
export function checkedMatch(match: MatchRecord, index: number): MatchRecord {
  if (!match || typeof match !== 'object' || Array.isArray(match)
    || (!match.id && !match.name && match.createdAt === undefined && !match.records)
    || (match.id !== undefined && typeof match.id !== 'string')
    || (match.name !== undefined && typeof match.name !== 'string')
    || (match.records !== undefined && !Array.isArray(match.records))
    || (match.names !== undefined && (!Array.isArray(match.names) || match.names.length > 4
      || !match.names.every(name => typeof name === 'string')))) invalid()

  if (match.playerIds !== undefined && (!Array.isArray(match.playerIds) || match.playerIds.length !== 4
    || match.playerIds.some(id => typeof id !== 'string' || !id || id.length > 256)
    || new Set(match.playerIds).size !== 4)) invalid()
  if (match.playerUpdatedAt !== undefined && (!Array.isArray(match.playerUpdatedAt)
    || match.playerUpdatedAt.length !== 4 || !match.playerUpdatedAt.every(Number.isFinite))) invalid()
  let legacy = !match.id || match.name === undefined || match.names?.length !== 4 || !match.records
  for (const time of [match.createdAt, match.startTime, match.endTime]) {
    if (time !== undefined && !numeric(time)) invalid()
    if (typeof time !== 'number') legacy = true
  }
  for (const row of match.records ?? []) if (!currentRound(row)) legacy = true
  if (match.roundDrafts !== undefined) {
    if (!match.startTime || !match.roundDrafts || typeof match.roundDrafts !== 'object'
      || Array.isArray(match.roundDrafts)) invalid()
    const count = match.records?.length ?? 0
    for (const [key, draft] of Object.entries(match.roundDrafts)) {
      const index = Number(key)
      if (!Number.isInteger(index) || String(index) !== key || index < 0 || index >= ROUND_COUNT
        || index > count || (match.endTime && index === count) || !currentRound(draft, true)) invalid()
    }
  }
  return legacy ? readMatchRecord(match, `legacy-${index}`) ?? invalid() : match
}

function checkedList(matches: MatchRecord[]): MatchRecord[] {
  const ids = new Set<string>()
  for (let index = 0; index < matches.length; index++) {
    const match = checkedMatch(matches[index], index)
    if (ids.has(match.id)) invalid()
    ids.add(match.id)
    matches[index] = match
  }
  return matches
}

// uni.getStorageSync collapses read failures into the same value as a missing
// key. Keep uni-h5's exact envelope but let parsing, quota and I/O errors escape.
export function decode(raw: string | null): MatchRecord[] {
  if (raw === null) return []
  const value = JSON.parse(raw)
  if (value?.type !== 'object' || !Array.isArray(value.data) || Object.keys(value).length !== 2) invalid()
  return checkedList(value.data)
}

export function loadMatches(): MatchRecord[] {
  return decode(localStorage.getItem(MATCH_STORAGE_KEY))
}

export function countMatches(): number {
  return loadMatches().length
}

// Reuse just the selected match on the next page if the underlying string is
// unchanged. A failed route must not leave a full archive in memory.
let pending: { raw: string; match: MatchRecord; timer: ReturnType<typeof setTimeout> } | undefined

function takePending() {
  const entry = pending
  if (entry) clearTimeout(entry.timer)
  pending = undefined
  return entry
}

function handoff(raw: string, match: MatchRecord) {
  takePending()
  pending = { raw, match, timer: setTimeout(takePending, 1000) }
  return readMatchRecord(match, match.id)!
}

export function loadMatch(id: string): MatchRecord | undefined {
  const entry = takePending()
  const raw = localStorage.getItem(MATCH_STORAGE_KEY)
  if (entry && entry.match.id === id && entry.raw === raw) return entry.match
  return decode(raw).find(match => match.id === id)
}

function write(matches: MatchRecord[]) {
  takePending()
  const raw = JSON.stringify({ type: 'object', data: matches })
  localStorage.setItem(MATCH_STORAGE_KEY, raw)
  return raw
}

export function saveMatches(matches: MatchRecord[]): void {
  loadMatches() // Do not replace an unreadable archive.
  write(checkedList([...matches]))
}

function insert(matches: MatchRecord[]) {
  const match = emptyMatch()
  if (matches.some(item => item.id === match.id)) invalid()
  matches.unshift(match)
  return handoff(write(matches), match)
}

export function createMatch(): MatchRecord {
  return insert(loadMatches())
}

export function selectMatch(): MatchRecord {
  const raw = localStorage.getItem(MATCH_STORAGE_KEY)
  const matches = decode(raw)
  const selected = matches.find(item => item.startTime > 0 && !item.endTime)
    ?? matches.find(item => !item.endTime)
    ?? matches[0]
  return selected ? handoff(raw!, selected) : insert(matches)
}

export function mergeMatch(previous: MatchRecord, match: MatchRecord): MatchRecord {
  if (previous.id !== match.id) invalid()
  const next = checkedMatch(match, 0)
  // Keep unknown annotations but never merge a revoked penalty or a consumed draft back in.
  return {
    ...previous, ...next,
    roundDrafts: next.roundDrafts,
    records: next.records.map((row, i) => ({
      ...previous.records[i], ...row, penalties: row.penalties, fanContext: row.fanContext, fanResult: row.fanResult,
    })),
  }
}

// Browser preview only. The APK uses the per-match file repository.
export function updateMatch(match: MatchRecord): void {
  const matches = loadMatches()
  const index = matches.findIndex(item => item.id === match.id)
  if (index < 0) throw new Error('Match no longer exists')
  matches[index] = mergeMatch(matches[index], match)
  write(matches)
}

export function deleteMatch(id: string): MatchRecord[] {
  const matches = loadMatches()
  const index = matches.findIndex(item => item.id === id)
  if (index < 0) throw new Error('Match no longer exists')
  matches.splice(index, 1)
  write(matches)
  return matches
}
