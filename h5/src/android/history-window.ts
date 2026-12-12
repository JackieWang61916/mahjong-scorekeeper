import {
  computed, getCurrentInstance, nextTick, onActivated, onBeforeUnmount, onDeactivated,
  onMounted, reactive, watch, type CSSProperties, type ShallowRef,
} from 'vue'
import type { MatchRecord } from '../core/matches'

// Every stride includes the following flex gap. The rendered cards already
// supply the gaps between them, so each omitted card needs exactly one stride.
function rowAt(offsets: number[], y: number) {
  let low = 0
  let high = offsets.length - 1
  while (low + 1 < high) {
    const mid = (low + high) >>> 1
    if (offsets[mid] <= y) low = mid
    else high = mid
  }
  return low
}

export function historyRange(offsets: number[], top: number, height: number) {
  const count = offsets.length - 1
  const start = Math.max(0, rowAt(offsets, top) - 3)
  const end = Math.min(count, rowAt(offsets, top + height) + 4)
  return { start, end, before: offsets[start], after: offsets[count] - offsets[end] }
}

export function useHistoryWindow(items: ShallowRef<MatchRecord[]>) {
  const page = getCurrentInstance()
  // styles.css clips html/body, so this WebView scrolls #app, not the window.
  const host = document.getElementById('app') ?? window
  const range = reactive({ start: 0, end: 10, before: 0, after: 0 })
  const visible = computed(() => items.value.slice(range.start, range.end))
  const listStyle = computed<CSSProperties>(() => ({
    paddingTop: range.before + 'px',
    paddingBottom: range.after + 'px',
    overflowAnchor: 'none', // We compensate for measured height changes below.
  }))

  const heights = new Map<string, number>()
  let offsets = [0]
  let stride = 140 // Replaced by a measured estimate on first layout.
  let width = 0
  let active = false
  let keyboard = false
  let full = false
  let observer: ResizeObserver | undefined
  let list: HTMLElement | null = null
  let pendingTop: number | undefined
  let lastTop: number | undefined

  function rebuild() {
    offsets = [0]
    for (const item of items.value) {
      offsets.push(offsets[offsets.length - 1] + (heights.get(item.id) ?? stride))
    }
  }

  function position(top: number) {
    if (full) {
      Object.assign(range, { start: 0, end: items.value.length, before: 0, after: 0 })
    } else {
      Object.assign(range, historyRange(offsets, top, window.innerHeight))
    }
  }

  function scroll() {
    if (!list?.isConnected) return
    lastTop = -list.getBoundingClientRect().top
    if (!full) position(lastTop)
  }

  function restore(top: number) {
    position(top)
    if (pendingTop === undefined && list && Math.abs(top + list.getBoundingClientRect().top) <= 0.5) return
    pendingTop = top
    nextTick(() => {
      if (pendingTop !== top) return
      pendingTop = undefined
      if (!active || !list?.isConnected) return
      const delta = top + list.getBoundingClientRect().top
      if (Math.abs(delta) > 0.5) host.scrollBy(0, delta)
    })
  }

  watch(items, (next, previous) => {
    const top = active && list?.isConnected ? -list.getBoundingClientRect().top : lastTop ?? 0
    const anchor = rowAt(offsets, top)
    const inset = top - offsets[anchor]
    const id = previous?.[anchor]?.id
    const index = id ? next.findIndex(item => item.id === id) : -1
    rebuild()
    if (top > 0 && next.length) {
      lastTop = offsets[index < 0 ? Math.min(anchor, next.length - 1) : index] + inset
      restore(lastTop)
    } else position(top)
  }, { immediate: true, flush: 'sync' })

  function measure() {
    if (full || !list?.isConnected || !list.clientWidth) return
    const cards = Array.from(list.children)
    if (!cards.length || cards.length !== visible.value.length) return
    const top = pendingTop ?? -list.getBoundingClientRect().top
    const first = rowAt(offsets, top)
    const inset = top - offsets[first]
    const gap = parseFloat(getComputedStyle(list).rowGap) || 0
    const sizes = cards.map(card => card.getBoundingClientRect().height + gap)
    let changed = width !== list.clientWidth
    if (changed) {
      heights.clear()
      width = list.clientWidth
      stride = Math.min(...sizes)
    }
    visible.value.forEach(({ id }, i) => {
      if ((heights.get(id) ?? stride) !== sizes[i]) changed = true
      heights.set(id, sizes[i])
    })
    if (changed) {
      rebuild()
      restore(offsets[first] + inset)
    } else position(top)
  }

  function observe() {
    if (!active) return
    observer?.disconnect()
    list = page?.proxy?.$el?.querySelector?.('.match-list') ?? null
    if (full) return
    if (!list) {
      // A different uni-app page host must never strand the user on one slice.
      if (items.value.length) {
        full = true
        position(0)
      }
      return
    }
    observer ??= new ResizeObserver(measure)
    observer.observe(list)
    for (const card of Array.from(list.children)) observer.observe(card)
    measure()
  }
  watch(visible, observe, { flush: 'post' })

  function accessibility() {
    full = keyboard || typeof ResizeObserver === 'undefined'
      || document.documentElement.hasAttribute('data-touch-exploration')
    position(list?.isConnected ? -list.getBoundingClientRect().top : 0)
    observe()
  }

  function keydown(event: KeyboardEvent) {
    if (event.key === 'Tab' && !keyboard) {
      keyboard = true
      accessibility()
    }
  }

  function start() {
    if (active) return
    active = true
    host.addEventListener('scroll', scroll, { passive: true })
    window.addEventListener('resize', measure)
    window.addEventListener('mcr-accessibility', accessibility)
    window.addEventListener('keydown', keydown)
    // uni-app detaches the previous page and resets #app on navigation.
    // Restore after the cached DOM is attached and the new data is available.
    const resume = lastTop
    accessibility()
    if (resume !== undefined) nextTick(() => {
      if (active && list?.isConnected) restore(resume)
    })
  }

  function stop() {
    active = false
    observer?.disconnect()
    host.removeEventListener('scroll', scroll)
    window.removeEventListener('resize', measure)
    window.removeEventListener('mcr-accessibility', accessibility)
    window.removeEventListener('keydown', keydown)
  }

  onMounted(start)
  onActivated(start)
  onDeactivated(stop)
  onBeforeUnmount(stop)
  return { visible, listStyle }
}
