<script setup lang="ts">
import { computed } from 'vue'
import { useLanguage } from '../../adapters/language'
import { FAN_BY_ID } from '../../core/fans'
import { fanLabel } from '../../core/fan-labels'
import { type FanContext, type validateFanSelection } from '../../core/fan-validation'

const props = defineProps<{ result: ReturnType<typeof validateFanSelection>; current: number }>()
const emit = defineEmits<{ change: [patch: FanContext] }>()
const { language, tr } = useLanguage()
const choices = computed(() => props.result.conditions)
const context = computed(() => props.result.context ?? {})
const flowers = computed(() => context.value.flowerCount ?? 1)
function names(ids: number[]) {
  return ids.map(id => fanLabel(FAN_BY_ID.get(id)!.name, language.value)).join(' / ')
}
const breakdown = computed(() => props.result.effectiveIds.map(id => {
  const tag = FAN_BY_ID.get(id)!
  return fanLabel(tag.name, language.value) + ' ' + (id === 81 ? flowers.value : tag.fan)
}).join(' + '))
</script>

<template>
  <view class="fan-details">
    <view v-if="choices.flowers" class="condition">
      <text>{{ tr('花牌张数', 'Flower count') }}</text>
      <button class="flower-minus" :aria-label="tr('减一花', 'Remove a flower')" :disabled="flowers <= 1" @tap="emit('change', { flowerCount: flowers - 1 })">−</button>
      <text class="flower-count">{{ flowers }}</text>
      <button class="flower-plus" :aria-label="tr('加一花', 'Add a flower')" :disabled="flowers >= 8" @tap="emit('change', { flowerCount: flowers + 1 })">+</button>
    </view>
    <view v-if="choices.flowers && !result.effectiveIds.includes(43)" class="condition">
      <text>{{ tr('补花成和', 'Win on flower replacement') }}</text>
      <button class="flower-win" :aria-pressed="!!context.flowerWin" :class="{ active: context.flowerWin }"
        @tap="emit('change', { flowerWin: !context.flowerWin })">{{ context.flowerWin ? tr('是，计自摸', 'Yes, self-draw') : tr('否', 'No') }}</button>
    </view>
    <view v-if="choices.nineGates" class="condition">
      <text>{{ tr('九莲宝灯和牌张', 'Nine Gates winning tile') }}</text>
      <button class="nine-other" :class="{ active: !context.nineGates258 }" @tap="emit('change', { nineGates258: false })">{{ tr('其他', 'Other') }}</button>
      <button class="nine-258" :class="{ active: context.nineGates258 }" @tap="emit('change', { nineGates258: true })">2 / 5 / 8</button>
    </view>
    <view v-if="choices.terminal" class="condition">
      <text>{{ tr('幺九刻', 'Terminal or honor pung') }}</text>
      <button class="part-of-main" :class="{ active: context.terminalInPattern }" @tap="emit('change', { terminalInPattern: true })">{{ tr('主番内', 'Included') }}</button>
      <button class="independent" :class="{ active: !context.terminalInPattern }" @tap="emit('change', { terminalInPattern: false })">{{ tr('独立一副', 'Separate') }}</button>
    </view>
    <view v-if="choices.chows" class="condition">
      <text>{{ tr('顺子副数', 'Number of chows') }}</text>
      <button class="three-chows" :class="{ active: context.threeChows }" @tap="emit('change', { threeChows: true })">{{ tr('3 副', '3') }}</button>
      <button class="four-chows" :class="{ active: !context.threeChows }" @tap="emit('change', { threeChows: false })">{{ tr('4 副', '4') }}</button>
    </view>
    <view v-if="choices.waits" class="condition">
      <text>{{ tr('听牌种类', 'Winning tiles') }}</text>
      <button class="single-wait" :class="{ active: !context.multipleWaits }" @tap="emit('change', { multipleWaits: false })">{{ tr('单听', 'Single') }}</button>
      <button class="multi-wait" :class="{ active: context.multipleWaits }" @tap="emit('change', { multipleWaits: true })">{{ tr('多面听', 'Multiple') }}</button>
    </view>
    <view class="summary">{{ tr('计入', 'Counted') }} · {{ breakdown || '—' }}</view>
    <view v-if="result.ignoredIds.length" class="omitted">{{ tr('仅作备注', 'Notes only') }} · {{ names(result.ignoredIds) }}</view>
    <view v-if="result.automaticIds.length">{{ tr('按条件加计', 'Added by condition') }} · {{ names(result.automaticIds) }}</view>
    <view class="summary">{{ tr(`建议填写 ${result.suggestedFan} 番`, `Suggested ${result.suggestedFan} fan`) }}</view>
    <view v-if="result.total !== result.suggestedFan" class="omitted">{{ tr('起和至少 8 番，花牌另加。', 'Minimum 8 fan before flowers.') }}</view>
    <button v-if="Number(current) !== result.suggestedFan" class="use-suggestion" @tap="emit('change', {})">
      {{ tr(`采用建议值 ${result.suggestedFan} 番`, `Use ${result.suggestedFan} fan`) }}
    </button>
  </view>
</template>

<style scoped>
.fan-details { font-size: 13px; line-height: 1.55; color: #303030; overflow-wrap: anywhere; padding-bottom: 6px; }
.condition { display: flex; align-items: center; gap: 6px; padding: 5px 0; border-bottom: 1px solid #eee; }
.condition > text:first-child { flex: 1; min-width: 0; }
button { box-sizing: border-box; min-height: 34px; min-width: 42px; margin: 0; padding: 6px 9px; border-radius: 5px; background: #fff; border: 1px solid #ccc; color: #303030; line-height: 1.4; font-size: 13px; }
button.active { background: #303030; color: #fff; border-color: #303030; }
.flower-count { min-width: 22px; text-align: center; }
.summary { font-weight: 700; margin-top: 8px; }
.omitted { color: #626262; }
.use-suggestion { margin-top: 8px; width: 100%; }
</style>
