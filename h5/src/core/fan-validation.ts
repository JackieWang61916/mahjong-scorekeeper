import {
  chowPairs, fourChowPatterns, partialTerminalPatterns, resolvePatterns, threeChowPatterns, waits,
  type FanConditions,
} from '../../packages/rules-core/src/fan-rules'
import { FAN_BY_ID } from './fans'

export const MIN_FAN = 8
export type FanContext = FanConditions & { flowerCount?: number }

export function validFanContext(value: unknown): value is FanContext {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const context = value as FanContext
  const count = context.flowerCount
  if (count !== undefined && (!Number.isInteger(count) || count < 1 || count > 8)) return false
  return [context.flowerWin, context.nineGates258, context.terminalInPattern, context.threeChows, context.multipleWaits]
    .every(flag => flag === undefined || typeof flag === 'boolean')
}

// Forget answers when the corresponding label is removed. Never infer the
// winning tile, the number of chows, or a flower replacement from other tags.
export function fanContextFor(ids: readonly number[], input: FanContext = {}): FanContext | undefined {
  if (!validFanContext(input)) throw new Error('番种条件无效')
  const context: FanContext = {}
  if (ids.includes(81)) {
    if (input.flowerCount && input.flowerCount > 1) context.flowerCount = input.flowerCount
    if (input.flowerWin && !ids.includes(43)) context.flowerWin = true
  }
  if (input.nineGates258 && ids.includes(4)) context.nineGates258 = true
  const has = (group: string[]) => ids.some(id => group.includes(FAN_BY_ID.get(id)?.name ?? ''))
  if (input.terminalInPattern && ids.includes(73) && has(partialTerminalPatterns)) context.terminalInPattern = true
  if (input.threeChows && has(chowPairs)) context.threeChows = true
  if (input.multipleWaits && has(waits)) context.multipleWaits = true
  return Object.keys(context).length ? context : undefined
}

export function validateFanSelection(ids: readonly number[], input?: FanContext) {
  const normalizedIds = [...new Set(ids)].filter(id => FAN_BY_ID.has(id))
  const context = fanContextFor(normalizedIds, input)
  const candidates = [...normalizedIds]
  if (context?.flowerWin && !candidates.includes(80)) candidates.push(80)
  if (context?.nineGates258 && !candidates.includes(73)) candidates.push(73)
  const items = candidates.map(id => {
    const option = FAN_BY_ID.get(id)!
    return id === 81 && context?.flowerCount ? { ...option, fan: context.flowerCount } : option
  })
  const { effective, total } = resolvePatterns(items, context)
  const counted = new Set(effective.map(item => item.id))
  const effectiveIds = candidates.filter(id => counted.has(id))
  const ignoredIds = normalizedIds.filter(id => !counted.has(id))
  const automaticIds = effectiveIds.filter(id => !normalizedIds.includes(id))
  const has = (group: string[]) => effective.some(item => group.includes(item.name))
  // Flowers are bonus points, never part of the minimum for a winning hand.
  const flowers = effective.find(item => item.id === 81)?.fan ?? 0
  return {
    normalizedIds, effectiveIds, ignoredIds, automaticIds, total, context,
    suggestedFan: Math.max(MIN_FAN, total - flowers) + flowers,
    conditions: {
      flowers: flowers > 0,
      nineGates: counted.has(4),
      terminal: normalizedIds.includes(73) && has(partialTerminalPatterns)
        && !counted.has(4) && ![1, 8, 11, 18].some(id => counted.has(id)),
      chows: !counted.has(43) && !has(fourChowPatterns) && !has(threeChowPatterns)
        && items.filter(item => chowPairs.includes(item.name)).length >= 3,
      waits: !counted.has(43) && items.some(item => waits.includes(item.name)),
    },
  }
}
