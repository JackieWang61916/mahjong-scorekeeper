<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useLanguage } from '../../adapters/language'
import { playerIndexes, roundLabels, scoreSummary, type MatchRecord } from '../../core/matches'
import { seatLabel } from '../../core/players'

const props = defineProps<{ game: MatchRecord }>()
const { tr } = useLanguage()
const focus = ref(-1)
const hand = ref(props.game.records.length)
watch(() => props.game, game => {
  focus.value = -1
  hand.value = game.records.length
})
const colors = ['#20252c', '#44698d', '#94503b', '#74608a']
const dash = ['', '7 3', '3 3', '10 3 2 3']
const points = computed(() => [[0, 0, 0, 0], ...scoreSummary(props.game.records).cumulativeScores])
const series = computed(() => {
  const values = points.value.flat()
  const high = Math.max(1, ...values), low = Math.min(-1, ...values)
  const label = (n: number) => Math.abs(n) > 99999 ? n.toExponential(1) : String(n)
  const max = Math.max(1, points.value.length - 1)
  const x = (i: number) => 46 + 275 * i / max
  const y = (v: number) => 13 + 143 * (high - v) / (high - low)
  const parts = ['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 336 184" width="672" height="368" font-family="serif" font-size="11" fill="#555e69">']
  for (const v of [high, 0, low]) {
    const py = y(v)
    parts.push(`<path d="M46 ${py}H321" stroke="${v === 0 ? '#aab1b9' : '#e5e7eb'}"/>`)
    if (v === 0 || Math.abs(py - y(0)) > 13) parts.push(`<text x="40" y="${py + 4}" text-anchor="end">${label(v)}</text>`)
  }
  for (let i = 0; i <= max; i++) {
    if (max > 9 && i !== max && (i % 2 || i === max - 1)) continue
    parts.push(`<text x="${x(i)}" y="176" text-anchor="middle">${i}</text>`)
  }
  parts.push(`<path d="M${x(hand.value)} 10V159" stroke="#c6cbd1" stroke-dasharray="3 3"/>`)
  const order = playerIndexes.filter(i => i !== focus.value)
  if (focus.value >= 0) order.push(focus.value)
  for (const i of order) {
    const line = points.value.map((row, n) => x(n) + ',' + y(row[i])).join(' ')
    const opacity = focus.value < 0 || focus.value === i ? '1' : '0.16'
    parts.push(`<g opacity="${opacity}"><polyline points="${line}" fill="none" stroke="${colors[i]}" stroke-linejoin="round" stroke-width="2" stroke-dasharray="${dash[i] || 'none'}"/>`)
    parts.push(`<circle cx="${x(hand.value)}" cy="${y(points.value[hand.value][i])}" r="3.3" fill="${colors[i]}" stroke="white"/></g>`)
  }
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(parts.join('') + '</svg>')
})
</script>

<template>
  <view class="paper trend-panel">
    <view class="line">
      <text class="section-title">{{ tr('累计分走势', 'Running totals') }}</text>
      <text class="muted">{{ game.name }}</text>
    </view>
    <view v-if="game.records.length">
      <image class="trend-chart" mode="widthFix" :src="series" :aria-label="tr('四家逐盘累计分', 'Four players’ cumulative points')" />
      <view class="line gap">
        <button :disabled="hand === 0" class="previous-hand" @tap="hand--">−</button>
        <text>{{ hand ? tr(roundLabels[hand - 1], 'Hand ' + hand) : tr('开局', 'Start') }} · {{ hand }} / {{ game.records.length }}</text>
        <button :disabled="hand === game.records.length" class="next-hand" @tap="hand++">+</button>
      </view>
      <view class="names">
        <button v-for="i in playerIndexes" :key="i" class="trend-seat" :class="{ chosen: focus === i }" :style="{borderTopColor: colors[i]}"
          :aria-pressed="focus === i" @tap="focus = i === focus ? -1 : i">
          <text>{{ seatLabel(game.names, i, tr('东南西北'[i], 'ESWN'[i])) || '—' }}</text><text class="seat-score">{{ points[hand][i] }}</text>
        </button>
      </view>
      <view class="muted center divider">{{ tr('点选姓名突出单条曲线，再点显示四家。', 'Tap a name to isolate a line. Tap again to show all.') }}</view>
    </view>
    <view v-else class="muted divider">{{ tr('确认第一盘后显示走势。', 'The chart appears after the first confirmed hand.') }}</view>
  </view>
</template>

<style scoped>
@import '../records.css';
.trend-chart { width: 100%; display: block; margin: 10px 0; }
.trend-panel .names .trend-seat { display: flex; flex-direction: column; gap: 3px; padding: 6px 2px; border-top-width: 3px; }
.trend-panel .names .chosen { background: #e9ebee; }
.trend-panel .seat-score { font-size: 16px; font-weight: 700; }
.trend-panel .line button { width: 40px; font-size: 18px; }
</style>
