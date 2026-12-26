import { defineComponent, h, ref, vModelText, withDirectives } from 'vue'
import '@dcloudio/uni-components/style/input.css'

// Keep uni-input's layout, but let the WebView update the draft in the same
// input event. The H5 component delays both input and button-driven changes.
export default defineComponent({
  name: 'ScoreInput',
  props: {
    modelValue: { type: [Number, String], required: true },
    type: { type: String, default: 'text' },
    maxlength: { type: [Number, String], default: 140 },
    disabled: Boolean,
    placeholder: String,
    signedInteger: Boolean,
    label: String,
  },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    const composing = ref(false)

    function limitNumber(event: InputEvent) {
      const field = event.currentTarget as HTMLInputElement
      const max = Number(props.maxlength)
      // Android ignores maxlength on number inputs. Apply it before v-model.
      if (max > 0 && field.value.length > max) {
        field.value = event.inputType === 'insertFromPaste'
          ? field.value.slice(0, max) : String(props.modelValue)
      }
    }

    function focusAmount(event: FocusEvent) {
      // Leave the sign in place. Selecting the zero opens Android's copy menu.
      const field = event.currentTarget as HTMLInputElement
      if (/^[+-]?0$/.test(field.value)) field.value = field.value.slice(0, -1)
    }

    function finishComposition(event: FocusEvent) {
      // Some keyboards blur before sending compositionend. Vue also commits
      // pending composition on change and ignores the later compositionend.
      if (composing.value) {
        composing.value = false
        event.currentTarget?.dispatchEvent(new Event('change'))
      }
      const field = event.currentTarget as HTMLInputElement
      if (props.signedInteger && /^[+-]?0$/.test(String(props.modelValue)) && /^[+-]?$/.test(field.value)) {
        field.value = String(props.modelValue)
      }
    }

    return () => {
      const numeric = props.type === 'number'
      const input = h('input', {
        class: 'uni-input-input',
        type: props.type,
        maxlength: props.maxlength,
        disabled: props.disabled,
        inputmode: props.signedInteger ? 'numeric' : numeric ? undefined : 'text',
        'aria-label': props.label,
        onFocus: props.signedInteger ? focusAmount : undefined,
        step: numeric ? '0.000000000000000001' : '',
        pattern: numeric ? '[0-9]*' : undefined,
        autocomplete: 'off',
        enterkeyhint: 'done',
        onInputCapture: numeric ? limitNumber : undefined,
        onCompositionstart: () => { composing.value = true },
        onCompositionend: () => { composing.value = false },
        onBlur: finishComposition,
        onKeyup(event: KeyboardEvent) {
          if (event.key === 'Enter' && !event.isComposing) {
            event.stopPropagation()
            const field = event.currentTarget as HTMLInputElement
            field.blur()
          }
        },
        'onUpdate:modelValue': (value: string | number) => emit('update:modelValue', value),
      })
      return h('uni-input', [
        h('div', { class: 'uni-input-wrapper' }, [
          h('div', {
            class: 'uni-input-placeholder input-placeholder',
            style: { display: composing.value || props.modelValue !== '' ? 'none' : '' },
          }, props.placeholder),
          withDirectives(input, [[vModelText, props.modelValue]]),
        ]),
      ])
    }
  },
})
