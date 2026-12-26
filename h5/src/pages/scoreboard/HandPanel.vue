<script setup lang="ts">
import { computed, ref } from 'vue'
import { useLanguage } from '../../adapters/language'
import { hideKeyboard } from '../../adapters/feedback'
import ScoreInput from '../../android/ScoreInput'
import { playerIndexes, roundBreakdown, type RoundRecord } from '../../core/matches'
import { PENALTY_TYPES, parsePenaltyAmount, type Penalty, type PenaltyType } from '../../core/penalties'

const props = defineProps<{
  mode: 'penalty' | 'detail'
  hand: RoundRecord
  names: string[]
  winds: string[]
  hasDraft: boolean
  canEdit: boolean
}>()
const emit = defineEmits<{
  penalty: [change: Penalty | number]
  back: []
  edit: []
}>()
const { tr } = useLanguage()
const editing = computed(() => props.mode === 'penalty')
const entries = computed(() => props.hand.penalties ?? [])
const breakdown = computed(() => roundBreakdown(props.hand))
const labels = computed(() => ({
  wrongWin: tr('错和', 'Wrong win'),
  wrongTile: tr('和错牌', 'Wrong tile'),
  falseWin: tr('诈和', 'False win'),
}))

const selectedType = ref<PenaltyType>()
const player = ref(-1)
const amounts = ref(['0', '0', '0', '0'])
const error = ref('')
let revising = false
const replacing = computed(() => entries.value.some(entry => entry.player === player.value))
const name = (i: number) => props.names[i] || props.winds[i]
const signed = (n: number) => n > 0 ? '+' + n : String(n)

function selectPlayer(i: number) {
  if (!selectedType.value) return
  if (revising) {
    amounts.value = ['0', '0', '0', '0']
    error.value = ''
    revising = false
  }
  player.value = player.value === i ? -1 : i
}

function changeSign(i: number) {
  const current = amounts.value[i].trim() || '0'
  amounts.value[i] = current.startsWith('-') ? current.slice(1) || '0' : '-' + current.replace(/^\+/, '')
  error.value = ''
}

function revise(entry: Penalty) {
  hideKeyboard()
  revising = true
  selectedType.value = entry.type
  player.value = entry.player
  amounts.value = entry.changes.map(String)
  error.value = ''
  document.querySelector('.hand-panel')?.scrollTo(0, 0)
}

function save() {
  if (!selectedType.value || player.value < 0) return
  let changes: number[]
  try {
    changes = amounts.value.map(parsePenaltyAmount)
  } catch {
    error.value = tr('请为四家输入有效的整数', 'Enter a valid integer for each player.')
    return
  }
  emit('penalty', { player: player.value, type: selectedType.value, changes })
}
</script>

<template>
  <view class="hand-content">
    <template v-if="editing">
      <view class="penalty-types">
        <button v-for="type in PENALTY_TYPES" :key="type" class="type-button"
          :aria-pressed="selectedType === type" :class="{ active: selectedType === type }"
          @tap="selectedType = type">{{ labels[type] }}</button>
      </view>
      <view class="help">
        {{ tr('每笔勾选一名受罚人。本盘停和，仍可点炮。', 'Select one player per penalty. They cannot win this hand but can still deal in.') }}
      </view>
      <view class="penalty-grid">
        <view v-for="i in playerIndexes" :key="i" class="penalty-player">
          <text class="seat-name">{{ name(i) }}</text>
          <button class="offender" role="checkbox" :aria-checked="player === i"
            :aria-label="name(i) + tr('受罚', ' penalized')" :disabled="!selectedType"
            :class="{ checked: player === i }" @tap="selectPlayer(i)">
            <text class="check-box">{{ player === i ? '✓' : '' }}</text>{{ tr('受罚', 'Pen.') }}
          </button>
          <ScoreInput v-model="amounts[i]" signed-integer class="change-input" :class="{ deduction: Number(amounts[i]) < 0 }"
            :label="name(i) + tr('本次分数变动', ' point change')" @update:model-value="error = ''" />
          <button class="sign" :aria-label="name(i) + tr('切换正负', ' change sign')" @tap="changeSign(i)">+/−</button>
        </view>
      </view>
      <view class="help">{{ tr('手填四家变动，无需合计为零。全为 0 时只记停和。', 'Enter each change. The sum can be nonzero. All zeros only bar the win.') }}</view>
      <view v-if="error" class="input-error" role="alert">{{ error }}</view>
      <view class="actions">
        <button class="secondary" @tap="emit('back')">{{ tr('返回计分', 'Back') }}</button>
        <button class="primary save-penalty" :disabled="!selectedType || player < 0" @tap="save">
          {{ replacing ? tr('暂存改判', 'Update draft') : tr('暂存本笔', 'Save draft') }}
        </button>
      </view>
    </template>
    <template v-else>
      <view v-if="hasDraft" class="notice">{{ tr('另有暂存内容，以下为已确认的分数。', 'A draft exists. These are the confirmed scores.') }}</view>
      <view class="breakdown">
        <view class="detail-row headings">
          <text>{{ tr('选手', 'Player') }}</text><text>{{ tr('牌分', 'Play') }}</text>
          <text>{{ tr('调整', 'Adj.') }}</text><text>{{ tr('处罚', 'Pen.') }}</text><text>{{ tr('本盘', 'Total') }}</text>
        </view>
        <view v-for="i in playerIndexes" :key="i" class="detail-row">
          <text>{{ name(i) }}</text><text>{{ signed(breakdown.hand[i]) }}</text>
          <text>{{ signed(breakdown.adjustments[i]) }}</text>
          <text :class="{ deduction: breakdown.penalties[i] < 0 }">{{ signed(breakdown.penalties[i]) }}</text>
          <text class="detail-total">{{ signed(breakdown.total[i]) }}</text>
        </view>
      </view>
    </template>

    <view v-if="entries.length" class="entry-list">
      <view class="entry-heading">{{ tr('处罚记录', 'Penalties') }} · {{ entries.length }}</view>
      <view v-for="entry in entries" :key="entry.player" class="entry">
        <view class="entry-head">
          <text class="entry-title">{{ name(entry.player) }} · {{ labels[entry.type] }}</text>
          <button v-if="editing" class="entry-action revise" @tap="revise(entry)">{{ tr('改判', 'Edit') }}</button>
          <button v-if="editing" class="entry-action revoke" @tap="emit('penalty', entry.player)">{{ tr('撤销', 'Undo') }}</button>
          <text v-else class="blocked">{{ tr('本盘停和', 'No win') }}</text>
        </view>
        <view class="entry-values">
          <view v-for="i in playerIndexes" :key="i" class="entry-value">
            <text class="entry-name">{{ name(i) }}</text>
            <text :class="{ deduction: entry.changes[i] < 0 }">{{ signed(entry.changes[i]) }}</text>
          </view>
        </view>
      </view>
    </view>
    <view v-else-if="!editing" class="no-penalties">{{ tr('本盘无处罚', 'No penalties this hand') }}</view>
    <view v-if="!editing" class="actions">
      <button class="secondary" @tap="emit('back')">{{ tr('关闭', 'Close') }}</button>
      <button v-if="canEdit" class="primary edit-hand" @tap="emit('edit')">
        {{ hasDraft ? tr('继续编辑', 'Resume') : tr('修改本盘', 'Edit hand') }}
      </button>
    </view>
  </view>
</template>

<style scoped>
.hand-content { font-size: 13px; line-height: 1.4; font-variant-numeric: tabular-nums; }
button {
  display: flex; align-items: center; justify-content: center; box-sizing: border-box;
  min-width: 0; min-height: 32px; margin: 0; padding: 0 4px; border: 1px solid #d5d5d5;
  border-radius: 5px; background: #fff; color: #2c2c2c; font-size: 12px; font-weight: 600; line-height: 1.15;
}
button[disabled] { border-color: #ddd; background: #f5f5f5; color: #888; }
.penalty-types, .penalty-grid, .entry-values { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }
.penalty-types { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.type-button { min-height: 36px; font-size: 13px; }
.type-button.active, .checked .check-box { background: #303030; border-color: #303030; color: white; }
.help, .no-penalties, .notice { margin: 9px 0; font-size: 12px; color: #555; }
.penalty-player {
  display: flex; flex-direction: column; min-width: 0; padding: 6px 3px 4px;
  gap: 5px; background: #fafafa; border: 1px solid #dedede; border-radius: 7px;
}
.seat-name, .entry-name {
  overflow: hidden; white-space: nowrap; text-overflow: ellipsis; text-align: center;
  font-weight: 700; font-size: 12px;
}
.offender { gap: 3px; background: transparent; padding: 0; }
.offender.checked { color: #161616; background: #e2e2e2; border-color: #bdbdbd; }
.check-box { display: grid; place-items: center; width: 14px; height: 14px; border: 1px solid #888; border-radius: 3px; font-size: 11px; }
.change-input { box-sizing: border-box; width: 100%; height: 34px; border-radius: 5px; border: 1px solid #ccc; background: white; font-size: 16px; text-align: center; }
.change-input:focus-within { border-color: #303030; }
.sign { font-size: 14px; }
.actions { display: flex; gap: 8px; margin-top: 12px; }
.primary, .secondary { flex: 1; min-height: 44px; border-radius: 6px; font-size: 15px; font-weight: 650; }
.secondary { border-color: #bdbdbd; }
.primary { border-color: #292929; background: #292929; color: white; }
.entry-list { margin-top: 14px; }
.entry-heading { padding: 5px 7px; background: #eee; font-size: 12px; font-weight: 700; border-radius: 5px; }
.entry { padding: 8px 0; border-bottom: 1px solid #e2e5e8; }
.entry-head { display: flex; align-items: center; gap: 6px; }
.entry-title { flex: 1; min-width: 0; font-weight: 700; overflow-wrap: anywhere; }
.entry-action { min-width: 44px; }
.revoke, .blocked, .input-error { color: #a63830; }
.deduction, .deduction :deep(input) { color: #b42318; }
.blocked { font-size: 12px; }
.entry-values { margin-top: 5px; }
.entry-value { display: flex; flex-direction: column; text-align: center; overflow-wrap: anywhere; font-size: 14px; }
.entry-name { font-size: 11px; font-weight: 500; color: #666; }
.breakdown { border: 1px solid #ddd; border-radius: 6px; overflow: hidden; }
.detail-row { display: grid; grid-template-columns: minmax(0, 1.25fr) repeat(4, minmax(0, 1fr)); align-items: center; text-align: center; }
.detail-row + .detail-row { border-top: 1px solid #e2e5e8; }
.detail-row > text { padding: 8px 2px; overflow-wrap: anywhere; }
.headings { background: #f5f5f5; font-weight: 700; }
.detail-total { font-weight: 750; }
/* Keep the four fields, sign switches and save action visible above a tall IME. */
@container penalties (max-height: 384px) {
  .type-button { min-height: 32px; }
  .help { display: none; }
  .penalty-player { padding: 3px 2px; gap: 3px; }
  .penalty-grid, .actions { margin-top: 5px; }
  .primary, .secondary { min-height: 40px; }
}
</style>
