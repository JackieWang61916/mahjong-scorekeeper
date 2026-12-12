import { newMatchRecord, type MatchRecord } from '../core/matches'

export const MATCH_STORAGE_KEY = 'mcr-scoreboard-matches'
const NAV_COLLAPSED_KEY = 'mcr-bottom-nav-collapsed'

export function emptyMatch(now = Date.now()): MatchRecord {
  const id = `${now}-${Math.random().toString(36).slice(2, 8)}`
  return newMatchRecord(id, now)
}

export function loadNavCollapsed(): boolean {
  return uni.getStorageSync(NAV_COLLAPSED_KEY) === true
}

export function saveNavCollapsed(value: boolean): void {
  uni.setStorageSync(NAV_COLLAPSED_KEY, value)
}
