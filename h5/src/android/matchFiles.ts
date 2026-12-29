import type { MatchRecord } from '../core/matches'
import type { RosterEntry } from '../core/players'
import { onDevice, requestFile, type FileRequest } from './native'
import * as legacy from './storage'

const BATCH = 64
export type History = { matches: MatchRecord[]; unreadable: number }
export type MatchHeader = RosterEntry & Pick<MatchRecord, 'id' | 'name' | 'startTime' | 'endTime'>
export const HISTORY_SIZE = 32
type FirstPage = (matches: MatchRecord[]) => void

function parseMatch(raw: unknown, id?: string): MatchRecord {
  if (typeof raw !== 'string') throw new Error('Unreadable match')
  const item = JSON.parse(raw)
  if (!item?.id || (id !== undefined && item.id !== id)) throw new Error('Unexpected match ID')
  return legacy.checkedMatch(item, 0)
}

export class FileMatches {
  private initialization?: Promise<void>

  constructor(private readonly send: FileRequest, private readonly indexed = onDevice) {}

  private async migrate() {
    if (await this.send({ op: 'ready' })) return
    // Validate the entire old archive before writing anything. The original
    // remains a read-only recovery copy, never merged after activation.
    const raw = localStorage.getItem(legacy.MATCH_STORAGE_KEY)
    const matches = legacy.decode(raw)
    const version = await this.send({ op: 'importStart', count: matches.length })
    for (let i = 0; i < matches.length; i += BATCH) {
      const rows = matches.slice(i, i + BATCH).map(match => JSON.stringify(match))
      await this.send({ op: 'importBatch', version, rows, remaining: matches.length - i })
    }
    if (localStorage.getItem(legacy.MATCH_STORAGE_KEY) !== raw) throw new Error('Archive changed during migration')
    await this.send({ op: 'importFinish', version })
  }

  private ready() {
    return this.initialization ??= this.migrate().catch(error => {
      this.initialization = undefined
      throw error
    })
  }

  async countMatches(): Promise<number> {
    await this.ready()
    const count = await this.send({ op: 'count' })
    if (typeof count !== 'number') throw new Error('Cannot count matches')
    return count
  }

  async browse(offset = 0, ids?: readonly string[]): Promise<History> {
    await this.ready()
    const rows = await this.send(ids ? { op: 'byIds', ids: ids.slice(offset, offset + HISTORY_SIZE) }
      : { op: 'page', offset, limit: HISTORY_SIZE })
    if (!Array.isArray(rows)) throw new Error('Could not read history')
    const matches: MatchRecord[] = []
    rows.forEach((raw, n) => {
      try { matches.push(parseMatch(raw, ids?.[offset + n])) } catch { /* Isolated on disk. */ }
    })
    return { matches, unreadable: rows.length - matches.length }
  }

  private async *headerPages() {
    await this.ready()
    for (let offset = 0; ; offset += 256) {
      const rows = await this.send({ op: 'headers', offset })
      if (!Array.isArray(rows)) throw new Error('Cannot read index')
      const matches = rows.filter((m): m is MatchHeader => !!m && typeof m.id === 'string' &&
        Array.isArray(m.names) && m.names.length === 4 && m.names.every((s: unknown) => typeof s === 'string'))
      yield { matches, unreadable: rows.length - matches.length }
      if (rows.length < 256) return
    }
  }

  async headers() {
    const matches: MatchHeader[] = []
    let unreadable = 0
    for await (const page of this.headerPages()) {
      matches.push(...page.matches)
      unreadable += page.unreadable
    }
    return { matches, unreadable }
  }

  private async *pages() {
    await this.ready()
    for (let offset = 0; ; offset += BATCH) {
      const rows = await this.send({ op: 'page', offset, limit: BATCH })
      if (!Array.isArray(rows)) throw new Error('Cannot read match files')
      const matches: MatchRecord[] = []
      for (const raw of rows) {
        try { matches.push(parseMatch(raw)) } catch { /* Leave invalid files untouched. */ }
      }
      yield { matches, unreadable: rows.length - matches.length }
      if (rows.length < BATCH) return
    }
  }

  async history(firstPage?: FirstPage, active?: () => boolean): Promise<History> {
    const result: History = { matches: [], unreadable: 0 }
    for await (const page of this.pages()) {
      if (active && !active()) break
      if (!result.matches.length && page.matches.length) firstPage?.(page.matches)
      result.matches.push(...page.matches)
      result.unreadable += page.unreadable
    }
    return result
  }

  async selectedHistory(ids: readonly string[]): Promise<History> {
    const result: History = { matches: [], unreadable: 0 }
    for (let i = 0; i < ids.length; i += HISTORY_SIZE) {
      const page = await this.browse(i, ids)
      result.matches.push(...page.matches)
      result.unreadable += page.unreadable
    }
    if (result.matches.length + result.unreadable !== ids.length) throw new Error('History changed')
    return result
  }

  async loadMatch(id: string): Promise<MatchRecord | undefined> {
    await this.ready()
    const raw = await this.send({ op: 'get', id })
    return raw === null ? undefined : parseMatch(raw, id)
  }

  async createMatch() {
    await this.ready()
    const match = legacy.emptyMatch()
    await this.send({ op: 'put', raw: JSON.stringify(match), previous: null })
    return match
  }

  async selectMatch() {
    if (this.indexed) {
      let firstId: string | undefined
      let waitingId: string | undefined
      for await (const { matches } of this.headerPages()) {
        firstId ??= matches[0]?.id
        waitingId ??= matches.find(m => !m.endTime)?.id
        const current = matches.find(m => m.startTime > 0 && !m.endTime)
        if (current) { waitingId = current.id; break }
      }
      const id = waitingId ?? firstId
      // Corrupt or stale cache entries never replace the authoritative files.
      const game = id && await this.loadMatch(id).catch(() => undefined)
      if (game) return game
    }
    let first: MatchRecord | undefined
    let waiting: MatchRecord | undefined
    let errors = 0
    for await (const { matches, unreadable } of this.pages()) {
      errors += unreadable
      const ongoing = matches.find(match => match.startTime > 0 && !match.endTime)
      if (ongoing) return ongoing
      first ??= matches[0]
      waiting ??= matches.find(match => !match.endTime)
    }
    if (!first && errors) throw new Error('No readable matches')
    return waiting ?? first ?? this.createMatch()
  }

  private async previous(id: string, expected: MatchRecord) {
    await this.ready()
    const raw = await this.send({ op: 'get', id })
    const saved = parseMatch(raw, id)
    if (JSON.stringify(saved) !== JSON.stringify(expected)) throw new Error('Stale match')
    return { saved, raw }
  }

  async updateMatch(next: MatchRecord, expected: MatchRecord, checkpoint = true) {
    const { saved, raw } = await this.previous(next.id, expected)
    const updated = legacy.mergeMatch(saved, next)
    const text = JSON.stringify(updated)
    if (text !== raw) await this.send({ op: 'put', raw: text, previous: raw, checkpoint })
    return updated
  }

  async deleteMatch(match: MatchRecord) {
    const { raw } = await this.previous(match.id, match)
    await this.send({ op: 'remove', id: match.id, previous: raw })
  }
}

// Browser development has no Android file API and uses its own isolated storage.
const preview = {
  ...legacy,
  history(_firstPage?: FirstPage): History { return { matches: legacy.loadMatches(), unreadable: 0 } },
  selectedHistory(ids: readonly string[]): History {
    const keep = new Set(ids)
    return { matches: legacy.loadMatches().filter(m => keep.has(m.id)), unreadable: 0 }
  },
  headers() { return { matches: legacy.loadMatches(), unreadable: 0 } },
  browse(offset: number, ids?: readonly string[]) {
    const all = legacy.loadMatches()
    const items = ids ? all.filter(m => ids.includes(m.id)) : all
    return { matches: items.slice(offset, offset + HISTORY_SIZE), unreadable: 0 }
  },
  updateMatch(match: MatchRecord, _expected?: MatchRecord, _checkpoint?: boolean) {
    legacy.updateMatch(match)
    return match
  },
  deleteMatch(match: MatchRecord) { legacy.deleteMatch(match.id) },
}
export const matchStore = onDevice ? new FileMatches(requestFile) : preview
