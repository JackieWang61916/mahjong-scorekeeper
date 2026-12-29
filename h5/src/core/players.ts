import type { MatchRecord } from './matches'

export type RosterEntry = Pick<MatchRecord, 'names' | 'playerIds' | 'playerUpdatedAt' | 'createdAt'>
export type Player = { id: string; name: string; aliases: string[]; changed: number }
const normalize = (name: string) => name.trim().normalize('NFC')

// Earlier archives contain only the name. Keep those games untouched and
// let the user split an ambiguous seat by assigning a different ID.
export function playerId(match: RosterEntry, seat: number) {
  const name = normalize(match.names[seat] ?? '')
  return match.playerIds?.[seat] || (name ? 'legacy:' + name : '')
}

export function seatLabel(names: string[], seat: number, wind: string) {
  const name = names[seat] || ''
  return name && names.indexOf(name) !== names.lastIndexOf(name) ? wind + '·' + name : name
}

export function playerCode(id: string) {
  if (id.startsWith('p-')) return id.slice(-8).toUpperCase()
  let h = 0
  for (let i = 0; i < id.length; i++) h = (Math.imul(31, h) + id.charCodeAt(i)) >>> 0
  return h.toString(16).toUpperCase().padStart(8, '0')
}

export function newPlayerId() {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  return 'p-' + Array.from(bytes, x => x.toString(16).padStart(2, '0')).join('')
}

export function rosterOf(matches: readonly RosterEntry[]): Player[] {
  const players = new Map<string, Player>()
  for (const m of matches) m.names.forEach((raw, seat) => {
    const name = normalize(raw)
    if (!name) return
    const id = playerId(m, seat)
    const changed = m.playerUpdatedAt?.[seat] || m.createdAt
    const player = players.get(id)
    if (!player) players.set(id, { id, name, changed, aliases: [name] })
    else {
      if (!player.aliases.includes(name)) player.aliases.push(name)
      if (changed > player.changed) Object.assign(player, { changed, name })
    }
  })
  return [...players.values()].sort((a, b) => b.changed - a.changed || a.id.localeCompare(b.id))
}

export function candidates(roster: Player[], name: string) {
  return roster.filter(p => p.aliases.includes(normalize(name)))
}

export function assignPlayers(match: MatchRecord, names: string[], choices: string[], roster: Player[], now: number): MatchRecord {
  const playerIds = names.map((name, i) => {
    if (choices[i]) return choices[i]
    const current = playerId(match, i)
    if (current) return current
    const known = candidates(roster, name)
    if (known.length > 1) throw new Error('同名选手请先选择编号')
    return known[0]?.id ?? newPlayerId()
  })
  if (new Set(playerIds).size !== 4) throw new Error('同一选手不能占用两个座位')
  const playerUpdatedAt = names.map((name, i) => {
    if (name === match.names[i] && playerIds[i] === playerId(match, i)) return match.playerUpdatedAt?.[i] || match.createdAt
    return now
  })
  return { ...match, names: [...names], playerIds, playerUpdatedAt }
}
