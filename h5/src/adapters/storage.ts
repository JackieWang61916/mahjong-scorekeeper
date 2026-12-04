import { newMatchRecord, readMatchRecord, type MatchRecord } from '../core/matches'

export const MATCH_STORAGE_KEY = 'mcr-scoreboard-matches'
const NAV_COLLAPSED_KEY = 'mcr-bottom-nav-collapsed'

export function emptyMatch(now = Date.now()): MatchRecord {
  const id = `${now}-${Math.random().toString(36).slice(2, 8)}`
  return newMatchRecord(id, now)
}

export function loadMatches(): MatchRecord[] {
  const saved: unknown = uni.getStorageSync(MATCH_STORAGE_KEY)
  if (!Array.isArray(saved)) return []
  return saved.flatMap((value, index) => {
    const record = readMatchRecord(value, `legacy-${index}`)
    return record ? [record] : []
  })
}

export function saveMatches(matches: MatchRecord[]): void {
  uni.setStorageSync(MATCH_STORAGE_KEY, JSON.parse(JSON.stringify(matches)))
}

export function createMatch(): MatchRecord {
  const match = emptyMatch()
  updateMatch(match)
  return match
}

export function updateMatch(match: MatchRecord): void {
  const matches = loadMatches()
  const index = matches.findIndex((item) => item.id === match.id)
  if (index >= 0) matches[index] = match
  else matches.unshift(match)
  saveMatches(matches)
}

export function deleteMatch(id: string): void {
  saveMatches(loadMatches().filter((match) => match.id !== id))
}

export function loadNavCollapsed(): boolean {
  return uni.getStorageSync(NAV_COLLAPSED_KEY) === true
}

export function saveNavCollapsed(value: boolean): void {
  uni.setStorageSync(NAV_COLLAPSED_KEY, value)
}
