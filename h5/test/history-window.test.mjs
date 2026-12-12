import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { createRenderer, h, nextTick, shallowRef } from 'vue'

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
  appType: 'custom',
})
after(() => vite.close())
const { historyRange, useHistoryWindow } = await vite.ssrLoadModule('/src/android/history-window.ts')

test('历史窗口在任意位置包含所有可见卡片，首尾留白与实际卡片总高度守恒', () => {
  const offsets = [0]
  for (let i = 0; i < 1000; i++) offsets.push(offsets[i] + (i % 4 === 3 ? 182.5 : 140))
  for (let top = -82; top < offsets.at(-1); top += 197) {
    const { start, end, before, after } = historyRange(offsets, top, 956)
    assert.ok(start === 0 || offsets[start] <= top)
    assert.ok(end === 1000 || offsets[end] >= top + 956)
    assert.ok(end - start <= 14)
    assert.equal(before + offsets[end] - offsets[start] + after, offsets.at(-1))
  }
  assert.deepEqual(historyRange([0], 0, 956), { start: 0, end: 0, before: 0, after: 0 })
})

test('变高、删除、跳到底部、无障碍切换和卸载保持窗口一致', async t => {
  const rows = shallowRef(Array.from({ length: 1000 }, (_, id) => ({ id: String(id) })))
  let top = -82, explore = false, ui, resize
  const list = {
    isConnected: true, clientWidth: 400,
    getBoundingClientRect: () => ({ top: -top }),
    get children() {
      return ui.visible.value.map(row => ({
        getBoundingClientRect: () => ({ height: row.height ?? 133 }),
      }))
    },
  }
  globalThis.window = Object.assign(new EventTarget(), { innerHeight: 956 })
  const host = Object.assign(new EventTarget(), {
    scrollBy: (_, dy) => { top += dy },
  })
  globalThis.document = { getElementById: id => id === 'app' ? host : null, documentElement: { hasAttribute: () => explore } }
  globalThis.getComputedStyle = () => ({ rowGap: '7px' })
  globalThis.ResizeObserver = class {
    constructor(callback) { resize = callback }
    observe() {}
    disconnect() {}
  }
  t.after(() => {
    for (const key of ['window', 'document', 'getComputedStyle', 'ResizeObserver']) delete globalThis[key]
  })
  const renderer = createRenderer({
    createElement: () => ({ querySelector: () => list }), insert() {}, remove() {},
  })
  const app = renderer.createApp({ setup() {
    ui = useHistoryWindow(rows)
    return () => h('div')
  } })
  app.mount({})
  assert.equal(ui.visible.value.length, 10)
  top = 14000
  host.dispatchEvent(new Event('scroll'))
  await nextTick()
  assert.equal(ui.visible.value[3].id, '100')
  rows.value[99].height = 163
  resize()
  await nextTick()
  assert.equal(top, 14030)
  rows.value = rows.value.slice(1)
  await nextTick()
  assert.equal(top, 13890)
  assert.equal(ui.visible.value[3].id, '100')
  top = 139100
  host.dispatchEvent(new Event('scroll'))
  assert.equal(ui.visible.value.at(-1).id, '999')
  assert.equal(ui.listStyle.value.paddingBottom, '0px')
  explore = true
  window.dispatchEvent(new Event('mcr-accessibility'))
  assert.equal(ui.visible.value.length, 999)
  explore = false
  window.dispatchEvent(new Event('mcr-accessibility'))
  assert.ok(ui.visible.value.length < 15)
  app.unmount()
  top = 0
  host.dispatchEvent(new Event('scroll'))
  assert.equal(ui.visible.value.at(-1).id, '999')
})
