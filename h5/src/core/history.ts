import { rankedPlayers, type MatchRecord } from './matches'

export type Filters = { term: string; status: 'all' | 'open' | 'done' | 'waiting'; from: string; to: string }
export const emptyFilters = (): Filters => ({ term: '', status: 'all', from: '', to: '' })
export const filtering = (f: Filters) => Boolean(f.term.trim() || f.from || f.to || f.status !== 'all')

export function historyFilter(f: Filters) {
  const term = f.term.trim().toLowerCase()
  const from = f.from ? Date.parse(f.from + 'T00:00:00+08:00') : -Infinity
  const until = f.to ? Date.parse(f.to + 'T00:00:00+08:00') + 86400000 : Infinity
  if (!(from < until)) throw new Error('Invalid date range')
  return (m: Pick<MatchRecord, 'name' | 'names' | 'createdAt' | 'endTime' | 'startTime'>) => {
    if (m.createdAt < from || m.createdAt >= until) return false
    const status = m.endTime ? 'done' : m.startTime ? 'open' : 'waiting'
    if (f.status !== 'all' && status !== f.status) return false
    return !term || [m.name, ...m.names].some(n => n?.toLowerCase().includes(term))
  }
}

// Keep only the rendered summary on the list, never the 16-hand payload.
export function historyCard(m: MatchRecord) {
  return {
    id: m.id, name: m.name, names: m.names, createdAt: m.createdAt, startTime: m.startTime, endTime: m.endTime,
    players: rankedPlayers(m),
  }
}
export type HistoryCard = ReturnType<typeof historyCard>
