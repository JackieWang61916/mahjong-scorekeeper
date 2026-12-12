import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { createRenderer, h, nextTick, ref } from 'vue'

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
  appType: 'custom',
})
after(() => vite.close())
const { default: ScoreInput } = await vite.ssrLoadModule('/src/android/ScoreInput.ts')

// Run the real Vue input directive with a minimal event target, without a browser.
function mountField(t, initial, props) {
  const draft = ref(initial)
  let field
  const renderer = createRenderer({
    createElement(tag) {
      const el = new EventTarget()
      if (tag === 'input') field = el
      return el
    },
    patchProp(el, key, _prev, value) {
      if (/^on[A-Z]/.test(key) && value) el.addEventListener(key.slice(2).toLowerCase(), value)
      else el[key] = value
    },
    insert() {}, remove() {}, setElementText() {}, parentNode() {}, nextSibling() {},
  })
  const app = renderer.createApp(() => h(ScoreInput, {
    ...props, modelValue: draft.value, 'onUpdate:modelValue': value => { draft.value = value },
  }))
  globalThis.document = {}
  app.mount({})
  t.after(() => {
    app.unmount()
    delete globalThis.document
  })
  function type(value) {
    field.value = value
    field.dispatchEvent(new Event('input'))
  }
  return { draft, field, type }
}

test('连续输入后立即确认可读到最后一位，加番与选番回填不依赖计时器', async t => {
  const { draft, field, type } = mountField(t, 8, { type: 'number' })
  type('2')
  type('23')
  assert.equal(draft.value, 23)
  draft.value += 1
  await nextTick()
  assert.equal(Number(field.value), 24)
  type('-3')
  assert.equal(draft.value, -3)
  type('')
  assert.equal(draft.value, '')
  draft.value = 88
  await nextTick()
  assert.equal(Number(field.value), 88)
})

test('姓名组合输入在完成或失焦时提交，过程中不覆盖草稿', t => {
  const { draft, field, type } = mountField(t, '', { maxlength: '12' })
  assert.equal(field.maxlength, '12')
  field.dispatchEvent(new Event('compositionstart'))
  type('zhang')
  assert.equal(draft.value, '')
  type('张')
  field.dispatchEvent(new Event('compositionend'))
  assert.equal(draft.value, '张')
  field.dispatchEvent(new Event('compositionstart'))
  type('张三')
  field.dispatchEvent(new Event('blur'))
  assert.equal(draft.value, '张三')
})
