import { ROUND_COUNT, scoreSummary, type MatchRecord } from '../core/matches'
import { checkedMatch } from './storage'
import type { FileRequest } from './native'

export type Archive = { matches: MatchRecord[]; duplicates: number }
export type SavedCopy = { key: string; time: number; raw: string; match: MatchRecord }
export type CopyPage = { rows: SavedCopy[]; total: number; invalid: number; next: number }

// A single exported game, a versioned backup, or the pre-v0.1.6 envelope.
// Parse and validate all games before making the first change to local storage.
export function parseArchive(text: string): Archive {
  const value = JSON.parse(text.replace(/^\uFEFF/, ''), (key, item) => {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw new Error('Invalid field')
    return item
  })
  const data = Array.isArray(value) ? value
    : value?.format === 'mcr-matches' && value.version === 1 ? value.matches
    : value?.type === 'object' ? value.data : [value]
  if (!Array.isArray(data) || data.length === 0) throw new Error('No games')
  const matches: MatchRecord[] = []
  const unique = new Set<string>()
  for (const row of data) {
    if (!row || typeof row.id !== 'string' || !row.id.trim() || row.id.length > 256
      || !Array.isArray(row.records) || row.records.length > ROUND_COUNT
      || !Array.isArray(row.names) || row.names.length !== 4 || !Number.isFinite(row.createdAt)
      || row.createdAt < 0 || row.createdAt >= 253402272000000
      || row.names.some((s: unknown) => typeof s !== 'string' || s.length > 256)) throw new Error('Invalid match')
    const item = checkedMatch(row, matches.length)
    if (item.records.some(r => !r.draw && r.fan <= 0 || r.fanIds.length > 1024)
      || !scoreSummary(item.records).totals.every(Number.isFinite)) throw new Error('Invalid hand')
    if (!unique.has(item.id)) matches.push(item)
    unique.add(item.id)
  }
  return { matches, duplicates: data.length - matches.length }
}

export async function pickArchive(send: FileRequest) {
  if (!await send({ op: 'openJson' })) return
  const chunks: string[] = []
  let length = 0
  try {
    while (true) {
      const part = await send({ op: 'readJson' })
      if (part === null) break
      if (typeof part !== 'string' || !part) throw new Error('Cannot read backup')
      length += part.length
      if (length > 32 * 1024 * 1024) throw new Error('Archive too large')
      chunks.push(part)
    }
  } finally {
    await send({ op: 'closeJson' }).catch(() => {})
  }
  const archive = parseArchive(chunks.join(''))
  const matches: MatchRecord[] = []
  for (let i = 0; i < archive.matches.length; i += 256) {
    const batch = archive.matches.slice(i, i + 256)
    const existing = await send({ op: 'existing', ids: batch.map(m => m.id) })
    if (!Array.isArray(existing) || existing.length !== batch.length
      || existing.some(v => typeof v !== 'boolean')) throw new Error('Could not check duplicates')
    matches.push(...batch.filter((_, j) => !existing[j]))
  }
  return { matches, duplicates: archive.duplicates + archive.matches.length - matches.length }
}

export async function addArchive(send: FileRequest, archive: Archive, progress?: (count: number) => void) {
  let added = 0
  // Native put(previous = null) is create-only even if a second activity
  // changed the catalog after preview. A retry skips all completed writes.
  for (let i = archive.matches.length - 1; i >= 0; i--) {
    await send({ op: 'put', previous: null, raw: JSON.stringify(archive.matches[i]) })
    added++
    progress?.(added)
  }
  return added
}

export async function savedCopies(send: FileRequest, id: string, offset = 0): Promise<CopyPage> {
  const page = await send({ op: 'snapshots', id, offset }) as { rows: Omit<SavedCopy, 'match'>[]; total: number }
  const rows: SavedCopy[] = []
  for (const entry of page.rows) {
    try {
      const match = checkedMatch(JSON.parse(entry.raw), 0)
      if (match.id && (!id || id === match.id)) rows.push({ ...entry, match })
    } catch { /* Retain unreadable copies without enabling their restore action. */ }
  }
  return { rows, total: page.total, invalid: page.rows.length - rows.length, next: offset + page.rows.length }
}
