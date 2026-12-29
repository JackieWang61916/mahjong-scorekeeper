<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { onHide, onLoad, onShow, onUnload } from '@dcloudio/uni-app'
import BottomNav from '../../components/BottomNav.vue'
import {
  FAN_GROUPS, MIN_FAN, ROUND_COUNT, WINDS, chaseTable, cloneRecord, discardRoundDraft, emptyRound, enterFan, fanName, formatTimestamp,
  newMatchRecord, openRoundDraft, playerIndexes, recordRound, resetMatchScores, roundLabels, scoreSummary,
  stageRound, startMatchRecord, suggestRoundFan, toggleRoundFan, validateNames,
  type MatchRecord, type RoundRecord,
} from '../../core/matches'
import { hideKeyboard, observeInputViewport, showMessage } from '../../adapters/feedback'
import { goHome, setPageTitle } from '../../adapters/navigation'
import { useLanguage } from '../../adapters/language'
import { fanLabel } from '../../core/fan-labels'
import { validateFanSelection, type FanContext } from '../../core/fan-validation'
import { applyPenalty, isWinBlocked, revokePenalty, type Penalty } from '../../core/penalties'
import HandPanel from './HandPanel.vue'
import FanDetails from './FanDetails.vue'
import ScoreInput from '../../android/ScoreInput'
import { matchStore } from '../../android/matchFiles'
import { assignPlayers, candidates, newPlayerId, playerCode, playerId, rosterOf, seatLabel, type Player } from '../../core/players'

const { language, tr } = useLanguage()

const state = ref<MatchRecord>(newMatchRecord('', 0))
const saving = ref(false)
let readVersion = 0
let matchId = ''
const nameDraft = ref(['', '', '', ''])
const roster = ref<Player[]>([])
const chosenIds = ref<string[]>([])
const identitySeat = ref(-1)
const readingRoster = ref(false)
const identityChoices = computed(() => {
  const seat = identitySeat.value
  if (seat < 0) return []
  const name = nameDraft.value[seat].trim().toLowerCase()
  const current = playerId(state.value, seat)
  return roster.value.filter(p => p.id === current || p.aliases.some(a => a.toLowerCase().includes(name)))
})
const nameError = ref('')
const showNameModal = ref(false)
const lockedScoreStyle = ref<{ height: string; '--score-vh': string }>()
const nameModalStyle = ref<{ top: string; bottom: string }>()
let releaseNameLayout: ReturnType<typeof setTimeout> | undefined

watch(showNameModal, (isOpen, _previous, onCleanup) => {
  if (!isOpen) return
  onCleanup(observeInputViewport(({ top, bottom }) => {
    nameModalStyle.value = { top: `${top}px`, bottom: `${bottom}px` }
  }))
})
onUnload(() => clearTimeout(releaseNameLayout))
const handDialog = ref<'score' | 'penalty' | 'detail'>()
const showChaseModal = ref(false)
const showResetModal = ref(false)
const draft = ref<RoundRecord>(emptyRound())
const fanDetails = ref(false)
const selection = computed(() => validateFanSelection(draft.value.fanIds, draft.value.fanContext))
const hasConditions = computed(() => Object.values(selection.value.conditions).some(Boolean))
const roundIndex = ref(0)
const confirmedHand = computed(() => state.value.records[roundIndex.value])
const hasDraft = computed(() => !!state.value.roundDrafts?.[roundIndex.value])
const resumed = ref(false)

const windClasses = ['wind-east', 'wind-south', 'wind-west', 'wind-north']
const windLabels = computed(() => language.value === 'en' ? ['E', 'S', 'W', 'N'] : WINDS)
const seatOrder = computed(() => language.value === 'en'
  ? ['E-S-N-W', 'S-E-W-N', 'W-N-E-S', 'N-W-S-E']
  : ['东-南-北-西', '南-东-西-北', '西-北-东-南', '北-西-南-东'])
const displayRounds = computed(() => language.value === 'en'
  ? roundLabels.map((_, index) => `${windLabels.value[Math.floor(index / 4)]}${index % 4 + 1}`)
  : roundLabels)
const isStarted = computed(() => state.value.startTime > 0)
const isFinished = computed(() => state.value.endTime > 0)
const namesReady = computed(() => !validateNames(state.value.names, state.value.playerIds))
const displayNames = computed(() => windLabels.value.map((wind, seat) => seatLabel(state.value.names, seat, wind)))
const startTimeLabel = computed(() => isStarted.value ? formatTimestamp(state.value.startTime) : tr('未开始', 'Not started'))
const endTimeLabel = computed(() => isFinished.value ? formatTimestamp(state.value.endTime) : tr('未结束', 'Not ended'))
const scores = computed(() => scoreSummary(state.value.records))
const rankLabels = computed(() => scores.value.rankings.map((rank) =>
  tr(rank, String(['一', '二', '三', '四'].indexOf(rank) + 1))))
const remarkLines = computed(() => state.value.records.map((record) =>
  fanName(record).split('/').map((label) => fanLabel(label, language.value))))
// All lines in a cell share the same width budget, including the separator.
const remarkSizes = computed(() => remarkLines.value.map(lines => {
  const units = lines.reduce((widest, label, index) => {
    const width = label.length + (index < lines.length - 1 ? 0.5 : 0)
    return Math.max(widest, width)
  }, 1)
  return { '--remark-units': units, '--remark-rows': lines.length === 3 ? 3 : 2 }
}))
const chaseRows = computed(() => chaseTable(displayNames.value.map((name, index) => name || windLabels.value[index]), scores.value.totals))

const errorLabels: Record<string, string> = {
  '请输入四名参赛选手姓名': 'Enter all four player names.',
  '参赛选手姓名不能相同': 'Player names must be different.',
  '同名选手请先选择编号': 'Choose an ID for players with the same name.',
  '同一选手不能占用两个座位': 'Use a separate player ID for each seat.',
  '请输入至少 8 番的整数': 'Enter a whole number of at least 8 fan.',
  '番数超出范围': 'Fan total is too large.',
  '所选番种要求自摸，请检查点炮者': 'This pattern requires a self-draw. Check who dealt in.',
  '所选番种要求点和，请检查点炮者': 'This pattern requires a discard win. Check who dealt in.',
  '请在进行中的对局里计分': 'Start the match before entering scores.',
  '请按盘序计分': 'Enter the hands in order.',
  '请选择和牌者与点炮者，或勾选荒庄': 'Choose a winner and discarder, or mark a draw.',
  '受罚选手本盘停和': 'The penalized player cannot win this hand.',
  '补花成和请选择自摸': 'Select self-draw for a win on a replacement flower.',
  '番种条件无效': 'Invalid fan conditions.',
  '处罚记录无效': 'Invalid penalty entry.',
  '处罚分数超出范围': 'Penalty total is out of range.',
}

function translateError(message: string, fallback: string) {
  return tr(message, errorLabels[message] || fallback)
}

onLoad((options) => { matchId = options?.id ? decodeURIComponent(options.id) : '' })
async function currentMatch() {
  try {
    return await matchStore.loadMatch(matchId)
  } catch {
    showMessage(tr('无法读取对局，请重试', 'Could not read match. Try again.'))
    // A failed foreground refresh must not discard an open editor.
    return state.value.id === matchId && matchId ? state.value : undefined
  }
}

onHide(() => { if (!saving.value) void flushDraft() })
onUnload(() => {
  readVersion++
  if (!saving.value) void flushDraft()
  window.removeEventListener('mcr-back', handleBack)
  document.removeEventListener('visibilitychange', background)
})
onLoad(() => {
  window.addEventListener('mcr-back', handleBack)
  document.addEventListener('visibilitychange', background)
})
onShow(async () => {
  if (saving.value || handDialog.value === 'score' || handDialog.value === 'penalty') return
  const version = ++readVersion
  const saved = await currentMatch()
  if (readVersion !== version) return
  if (!saved) return goHome()
  state.value = saved
  const title = tr('赛事计分', 'Match Score')
  setPageTitle(saved.name ? `${title} · ${saved.name}` : title)
})

// Autosaves are serialized with one another and drained before any explicit
// save. A late draft can never put a just-confirmed hand back in roundDrafts.
let timer: ReturnType<typeof setTimeout> | undefined
let queued: Promise<boolean> | undefined
let lastDraft = ''

function background() {
  if (document.hidden && !saving.value) void flushDraft()
}
function handleBack(event: Event) {
  if (!showNameModal.value && !handDialog.value && !showResetModal.value && !showChaseModal.value) return
  event.preventDefault()
  if (saving.value) return
  if (identitySeat.value >= 0) identitySeat.value = -1
  else if (showNameModal.value) closeNameEditor()
  else if (showResetModal.value) showResetModal.value = false
  else if (showChaseModal.value) showChaseModal.value = false
  else if (handDialog.value !== 'score') closeHandPanel()
  else if (fanDetails.value) fanDetails.value = false
  else void closeScoreEditor()
}

function flushDraft(): Promise<boolean> {
  clearTimeout(timer)
  if (handDialog.value !== 'score' && handDialog.value !== 'penalty') return Promise.resolve(true)
  const index = roundIndex.value
  const copy = cloneRecord(draft.value)
  const key = JSON.stringify(copy)
  if (!queued && key === lastDraft) return Promise.resolve(true)
  const write = async () => {
    if (key === lastDraft) return true
    try {
      const saved = state.value
      const clean = discardRoundDraft(saved, index)
      const next = JSON.stringify(openRoundDraft(clean, index)) === key ? clean : stageRound(saved, index, copy)
      state.value = await matchStore.updateMatch(next, saved, false)
      lastDraft = key
      return true
    } catch {
      showMessage(tr('暂存失败，请保留当前页面重试', 'Draft not saved. Stay here and retry.'))
      return false
    }
  }
  const task = (queued ?? Promise.resolve(true)).then(write)
  queued = task
  return task.finally(() => { if (queued === task) queued = undefined })
}

watch(draft, () => {
  clearTimeout(timer)
  if (!saving.value && handDialog.value === 'score') timer = setTimeout(() => void flushDraft(), 300)
}, { deep: true })

async function persist(next: MatchRecord, errorMessage: string, checkpoint = true) {
  if (saving.value || !state.value.id) return false
  clearTimeout(timer)
  saving.value = true
  readVersion++
  try {
    await queued
    state.value = await matchStore.updateMatch(next, state.value, checkpoint)
    return true
  } catch {
    showMessage(errorMessage)
    return false
  } finally {
    saving.value = false
  }
}

async function saveCurrentMatch() {
  if (await persist(state.value, tr('对局保存失败，请重试', 'Could not save match. Try again.'))) {
    showMessage(tr('对局已保存', 'Match saved'))
  }
}

async function confirmScoreReset() {
  if (await persist(resetMatchScores(state.value), tr('重置失败，请重试', 'Could not reset scores. Try again.'))) {
    showResetModal.value = false
    showMessage(tr('本局分数已重置', 'Scores reset'))
  }
}

function openNameEditor() {
  uni.createSelectorQuery().select('.score-card').boundingClientRect((rect) => {
    if (showNameModal.value) return
    clearTimeout(releaseNameLayout)
    if (rect && !Array.isArray(rect) && rect.height) {
      const { windowHeight, windowTop = 0, windowBottom = 0 } = uni.getWindowInfo()
      lockedScoreStyle.value = {
        height: `${rect.height}px`,
        '--score-vh': `${(windowHeight + windowTop + windowBottom) / 100}px`,
      }
    }
    nameDraft.value = [...state.value.names]
    chosenIds.value = ['', '', '', '']
    identitySeat.value = -1
    nameError.value = ''
    showNameModal.value = true
    readingRoster.value = true
    Promise.resolve(matchStore.headers()).then(rows => { roster.value = rosterOf(rows.matches) })
      .catch(() => { nameError.value = tr('无法读取历史选手，请检查存档', 'Could not read the player list.') })
      .finally(() => { readingRoster.value = false })
  }).exec()
}

function closeNameEditor() {
  identitySeat.value = -1
  hideKeyboard()
  showNameModal.value = false
  // Keep the table pinned while the keyboard dismissal animation finishes.
  releaseNameLayout = setTimeout(() => { lockedScoreStyle.value = undefined }, 350)
}

function identityFor(i: number) {
  const known = candidates(roster.value, nameDraft.value[i])
  return chosenIds.value[i] || playerId(state.value, i) || (known.length === 1 ? known[0].id : '')
}
function identityLabel(i: number) {
  const id = identityFor(i)
  return id ? '#' + playerCode(id) : tr('编号', 'ID')
}
function chooseIdentity(player?: Player) {
  const i = identitySeat.value
  nameError.value = ''
  chosenIds.value[i] = player?.id ?? newPlayerId()
  if (player && player.id !== playerId(state.value, i)) nameDraft.value[i] = player.name
  identitySeat.value = -1
}

async function confirmNames() {
  const names = nameDraft.value.map((name) => name.trim())
  const error = validateNames(names, names.map((_, i) => identityFor(i)))
  nameError.value = error ? translateError(error, 'Check the player names.') : ''
  if (nameError.value || readingRoster.value) return
  try {
    const next = assignPlayers(state.value, names, chosenIds.value, roster.value, Date.now())
    if (await persist(next, tr('姓名保存失败，请重试', 'Could not save names. Try again.'))) closeNameEditor()
  } catch (error) {
    nameError.value = translateError(error instanceof Error ? error.message : '姓名保存失败', 'Check player IDs.')
  }
}

async function startMatch() {
  const fallback = 'Could not start match. Try again.'
  const message = '未能开始对局，请重试'
  try {
    await persist(startMatchRecord(state.value, Date.now()), tr(message, fallback))
  } catch (error) {
    showMessage(translateError(error instanceof Error ? error.message : message, fallback))
  }
}

// Approximate the advance in em, including a narrower minus sign.
// Short values already fit at the normal size.
function scoreWidth(value: number | undefined) {
  if (value === undefined || (value > -10 && value < 100 && Number.isInteger(value))) return
  return { '--digits': String(Math.abs(value)).length, '--sign': value < 0 ? 0.38 : 0 }
}

function roundScoreClass(row: number, player: number) {
  const score = scores.value.roundScores[row]?.[player]
  if (!score) return ''
  if (score > 0) return 'positive'

  const record = state.value.records[row]
  if (!record || record.draw || record.fan <= 0 || record.winner === player) return 'negative'
  if (record.winner === record.discarder && playerIndexes.includes(record.winner)) return 'self-draw-loss'
  if (record.discarder === player) return 'discard-loss'
  return 'negative'
}

function canEditRow(index: number) {
  return isStarted.value && !isFinished.value && index <= state.value.records.length
}

function openScoreEditor(index: number) {
  if (!isStarted.value || (!canEditRow(index) && !state.value.records[index])) return
  draft.value = openRoundDraft(state.value, index)
  lastDraft = JSON.stringify(draft.value)
  resumed.value = !!state.value.roundDrafts?.[index]
  fanDetails.value = false
  roundIndex.value = index
  handDialog.value = 'score'
}

function openHandDetail(index: number) {
  if (!state.value.records[index]) return
  roundIndex.value = index
  handDialog.value = 'detail'
}

function dismissEditor() {
  clearTimeout(timer)
  handDialog.value = undefined
  hideKeyboard()
}

async function closeScoreEditor() {
  if (saving.value) return
  saving.value = true
  try {
    if (await flushDraft()) dismissEditor()
  } finally { saving.value = false }
}

function invalidNumber() {
  const fields = document.querySelectorAll<HTMLInputElement>('.score-modal input:enabled')
  if (!Array.from(fields).some(field => field.validity.badInput)) return false
  showMessage(tr('请检查输入的数字', 'Check the numbers you entered.'))
  return true
}

function openPenalties() {
  if (invalidNumber()) return
  hideKeyboard()
  handDialog.value = 'penalty'
}

function closeHandPanel() {
  if (handDialog.value === 'detail') return closeScoreEditor()
  hideKeyboard()
  handDialog.value = 'score'
}

async function updatePenalty(change: Penalty | number) {
  const message = tr('处罚暂存失败，请重试', 'Could not save this penalty. Try again.')
  try {
    const updated = typeof change === 'number'
      ? revokePenalty(draft.value, change)
      : applyPenalty(draft.value, change)
    const next = stageRound(state.value, roundIndex.value, updated)
    if (!await persist(next, message, false)) return
    openScoreEditor(roundIndex.value)
    hideKeyboard()
  } catch (error) {
    showMessage(error instanceof Error && errorLabels[error.message]
      ? translateError(error.message, message) : message)
  }
}

async function discardTemporaryEdit() {
  const next = discardRoundDraft(state.value, roundIndex.value)
  if (await persist(next, tr('未能清除暂存，请重试', 'Could not discard the draft. Try again.'), false)) {
    openScoreEditor(roundIndex.value)
  }
}

function adjustFan(delta: number) {
  draft.value = enterFan(draft.value, Math.max(MIN_FAN, (Number(draft.value.fan) || MIN_FAN) + delta))
}

function selectWinner(index: number) {
  const record = draft.value
  if (isWinBlocked(record, index) || record.winner === index) return
  if (record.discarder === record.winner || record.discarder === index) record.discarder = -1
  record.winner = index
}

function changeDraw(event: { detail: { value: string[] } }) {
  fanDetails.value = false
  draft.value.draw = event.detail.value.includes('draw')
}

function toggleFan(id: number) {
  draft.value = toggleRoundFan(draft.value, id)
}

function setFanContext(change: FanContext) {
  const keys = Object.keys(change) as (keyof FanContext)[]
  if (keys.length && keys.every(key => (draft.value.fanContext?.[key] ?? false) === change[key])) return
  draft.value = suggestRoundFan(draft.value, change)
}

async function saveScoreRecord() {
  if (handDialog.value !== 'score' || invalidNumber()) return
  const fallback = 'Could not save this hand. Try again.'
  const message = '本盘计分保存失败，请重试'
  try {
    const next = recordRound(state.value, roundIndex.value, draft.value, Date.now())
    if (await persist(next, tr(message, fallback))) dismissEditor()
  } catch (error) {
    showMessage(translateError(error instanceof Error ? error.message : message, fallback))
  }
}
</script>

<template>
  <view v-if="state.id" class="page-shell score-page" :class="{ 'is-english': language === 'en', saving }" :aria-busy="saving">
    <view class="score-card" :style="lockedScoreStyle">
      <view class="score-table">
        <view class="info-row info-dark">
          <view class="info-label fit-cell"><text class="fit-text">{{ tr('选手姓名', 'Players') }}</text></view>
          <view v-for="(wind, index) in windLabels" :key="wind">{{ displayNames[index] || tr('未设置', 'Not set') }}</view>
          <button class="info-action" @tap="openNameEditor">{{ tr('编辑', 'Edit') }}</button>
        </view>
        <view class="info-row">
          <view class="info-label fit-cell"><text class="fit-text">{{ tr('开局座位', 'Seats') }}</text></view>
          <view v-for="wind in windLabels" :key="wind" class="seat-cell fit-cell">
            <text class="fit-text">{{ wind }}</text>
          </view>
          <text></text>
        </view>
        <view class="info-row">
          <view class="info-label fit-cell"><text class="fit-text">{{ tr('每圈座位', 'Rotation') }}</text></view>
          <view v-for="order in seatOrder" :key="order" class="rotation-cell fit-cell">
            <text class="fit-text">{{ order }}</text>
          </view>
          <button v-if="!isStarted" class="info-action start-action" :disabled="!namesReady" @tap="startMatch">{{ tr('开始', 'Start') }}</button>
          <text v-else class="info-status">{{ isFinished ? tr('已结束', 'Finished') : tr('进行中', 'In play') }}</text>
        </view>

        <view class="score-header">
          <text class="round-cell">{{ tr('盘序', 'Hand') }}</text>
          <template v-for="player in playerIndexes" :key="player"><text class="header-sub">{{ tr('得分', 'Pts') }}</text><text class="header-sub">{{ tr('累计', 'Total') }}</text></template>
          <view class="remark-cell fit-cell"><text class="fit-text">{{ tr('番种备注', 'Fan notes') }}</text></view>
        </view>
        <view class="score-row total-row">
          <text class="round-cell">{{ tr('合计', 'Total') }}</text>
          <template v-for="player in playerIndexes" :key="player"><text></text><text class="total-value" :style="scoreWidth(scores.totals[player])">{{ scores.totals[player] }}</text></template>
          <button class="row-button chase-button fit-cell" @tap="showChaseModal = true"><text class="fit-text">{{ tr('追分策略', 'Chase') }}</text></button>
        </view>
        <view class="score-row rank-row">
          <text class="round-cell">{{ tr('名次', 'Rank') }}</text>
          <template v-for="player in playerIndexes" :key="player"><text></text><text class="rank-value">{{ rankLabels[player] }}</text></template>
          <button class="row-button reset-button" :disabled="!state.records.length" @tap="showResetModal = true">{{ tr('重置', 'Reset') }}</button>
        </view>

        <view v-for="(label, row) in displayRounds" :key="label" class="score-row" @tap="openHandDetail(row)">
          <button v-if="state.records[row]" class="round-cell detail-link"
            :class="[windClasses[Math.floor(row / 4)], { 'has-penalty': state.records[row].penalties?.length, 'has-draft': state.roundDrafts?.[row] }]"
            :aria-label="label + tr('，查看本盘明细', ', view hand details')"
            @tap.stop="openHandDetail(row)">{{ label }}</button>
          <text v-else class="round-cell" :class="windClasses[Math.floor(row / 4)]">{{ label }}</text>
          <template v-for="player in playerIndexes" :key="player">
            <text class="score-value" :style="scoreWidth(scores.roundScores[row]?.[player])" :class="roundScoreClass(row, player)">{{ scores.roundScores[row]?.[player] ?? '' }}</text>
            <text class="cumulative" :style="scoreWidth(scores.cumulativeScores[row]?.[player])">{{ scores.cumulativeScores[row]?.[player] ?? '' }}</text>
          </template>
          <view
            class="remark-cell fit-cell"
            :class="{ 'short-remark': remarkLines[row]?.[0].length === 2 || remarkLines[row]?.[0].length === 3 }"
            :style="{ '--fit-chars': remarkLines[row]?.[0].length || 0 }"
          >
            <scroll-view v-if="remarkLines[row] && (language === 'en' || remarkLines[row].length > 1)" class="remark-scroll" scroll-y>
              <button v-if="canEditRow(row)" class="multi-remark" @tap.stop="openScoreEditor(row)">
                <text v-for="(label, index) in remarkLines[row]" :key="index" class="remark-line"
                  :style="remarkSizes[row]">{{ label }}{{ index < remarkLines[row].length - 1 ? '/' : '' }}</text>
              </button>
              <view v-else class="multi-remark">
                <text v-for="(label, index) in remarkLines[row]" :key="index" class="remark-line"
                  :style="remarkSizes[row]">{{ label }}{{ index < remarkLines[row].length - 1 ? '/' : '' }}</text>
              </view>
            </scroll-view>
            <button v-else-if="canEditRow(row)" class="row-button" @tap.stop="openScoreEditor(row)">
              <text v-if="remarkLines[row]" class="fit-text">{{ remarkLines[row][0] }}</text>
              <text v-else-if="state.roundDrafts?.[row]" class="score-entry-label pending-label">{{ tr('继续', 'Resume') }}</text>
              <text v-else class="score-entry-label">{{ tr('计分', 'Score') }}</text>
            </button>
            <text v-else-if="remarkLines[row]" class="fit-text">{{ remarkLines[row][0] }}</text>
          </view>
        </view>
      </view>

      <view class="match-footer">
        <button class="save-match" hover-class="save-pressed" @tap="saveCurrentMatch">{{ tr('保存对局', 'Save match') }}</button>
        <view class="match-times">
          <view class="time-line"><text>{{ tr('开始时间', 'Started') }}</text><text class="time-value">{{ startTimeLabel }}</text></view>
          <view class="time-line"><text>{{ tr('结束时间', 'Ended') }}</text><text class="time-value">{{ endTimeLabel }}</text></view>
        </view>
        <text class="round-progress">{{ state.records.length }}/{{ ROUND_COUNT }}{{ tr('盘已记录', ' hands') }}</text>
      </view>
    </view>

    <BottomNav active="score" />

    <view v-if="showNameModal" class="modal-mask name-modal-mask" :style="nameModalStyle">
      <view class="modal-card small-modal">
        <template v-if="identitySeat >= 0">
          <view class="modal-title">{{ tr('选择选手编号', 'Choose player ID') }}</view>
          <view class="identity-note">{{ tr('改名时沿用原编号。同名不同人请选择新编号。', 'Keep the ID when renaming. Use a new ID for a different person.') }}</view>
          <scroll-view class="identity-list" scroll-y>
            <button v-for="p in identityChoices" :key="p.id" class="identity-choice" @tap="chooseIdentity(p)">{{ p.name }} · #{{ playerCode(p.id) }}</button>
          </scroll-view>
          <view class="modal-actions">
            <button class="ghost-button" @tap="identitySeat = -1">{{ tr('返回', 'Back') }}</button>
            <button class="primary-button new-identity" @tap="chooseIdentity()">{{ tr('新建编号', 'New ID') }}</button>
          </view>
        </template>
        <template v-else>
        <view class="modal-title">{{ tr('编辑选手姓名', 'Edit player names') }}</view>
        <view v-for="(wind, index) in windLabels" :key="wind" class="name-input-row">
          <text class="name-wind">{{ wind }}</text>
          <ScoreInput v-model="nameDraft[index]" class="name-input" maxlength="12" :placeholder="tr('输入姓名', 'Enter name')"
            @update:model-value="nameError = ''" />
          <button class="identity-link" :disabled="readingRoster" @tap="hideKeyboard(); identitySeat = index">{{ identityLabel(index) }}</button>
        </view>
        <view class="identity-note">{{ tr('同名默认沿用编号，点编号可区分不同选手。', 'Same name uses the same ID. Tap an ID to choose another player.') }}</view>
        <view v-if="nameError" class="name-error">{{ nameError }}</view>
        <view class="modal-actions">
          <button class="ghost-button" @tap.stop="closeNameEditor">{{ tr('取消', 'Cancel') }}</button>
          <button class="primary-button" :disabled="readingRoster" @tap.stop="confirmNames">{{ tr('保存', 'Save') }}</button>
        </view>
        </template>
      </view>
    </view>

    <view v-if="handDialog === 'score'" class="modal-mask hand-mask">
      <view class="modal-card score-modal">
        <view class="modal-title score-title">
          <text>{{ displayRounds[roundIndex] }} · {{ tr('计分', 'Score') }}</text>
          <button class="penalty-link" @tap="openPenalties">
            {{ tr('本盘处罚', 'Penalties') }}{{ draft.penalties?.length ? ' · ' + draft.penalties.length : '' }}
          </button>
        </view>
        <view v-if="hasDraft && resumed" class="draft-notice">
          <text>{{ tr('已暂存，确定后结算', 'Saved draft. Confirm to score.') }}</text>
          <button class="discard-draft" @tap="discardTemporaryEdit">{{ tr('还原本盘', 'Revert hand') }}</button>
        </view>
        <view class="fan-control">
          <button v-for="delta in [-10, -5, -1]" :key="delta" class="step-button" :disabled="draft.draw" @tap="adjustFan(delta)">{{ delta }}</button>
          <ScoreInput :model-value="draft.fanText ?? draft.fan" signed-integer class="fan-input" maxlength="16" :label="tr('番数', 'Fan')" :disabled="draft.draw"
            @update:model-value="draft = enterFan(draft, $event)" />
          <text>{{ tr('番', 'fan') }}</text>
          <button v-for="delta in [1, 5, 10]" :key="delta" class="step-button" :disabled="draft.draw" @tap="adjustFan(delta)">+{{ delta }}</button>
          <checkbox-group @change="changeDraw"><label class="draw-label"><checkbox value="draw" :checked="draft.draw" color="#303030" />{{ tr('荒庄', 'Draw') }}</label></checkbox-group>
        </view>

        <view class="player-grid">
          <view v-for="(name, index) in displayNames" :key="index" class="form-player">
            <text class="player-name">{{ name || windLabels[index] }}</text>
            <button v-if="!draft.draw" class="player-choice win-choice"
              :class="{ selected: draft.winner === index }" :disabled="isWinBlocked(draft, index)" @tap="selectWinner(index)">
              <text v-if="isWinBlocked(draft, index)">{{ tr('停和', 'No win') }}</text>
              <template v-else><text class="choice-mark">{{ draft.winner === index ? '✓' : '' }}</text>{{ tr('和牌', 'Win') }}</template>
            </button>
            <button v-if="!draft.draw" class="player-choice" :class="{ selected: draft.discarder === index }" @tap="draft.discarder = index">
              <text class="choice-mark">{{ draft.discarder === index ? '✓' : '' }}</text>{{ draft.winner === index && draft.discarder === index ? tr('自摸', 'Self-draw') : tr('点炮', 'Deal-in') }}
            </button>
            <label class="adjust-label">{{ tr('调整', 'Adj.') }}<ScoreInput v-model="draft.adjustments[index]" class="adjust-input" type="number" /></label>
          </view>
        </view>
        <view v-if="draft.draw" class="draw-hint">{{ tr('荒庄不计牌分，仍结算调整和处罚。', 'A draw still counts adjustments and penalties.') }}</view>

        <view class="fan-heading">
          <template v-if="!draft.draw && selection.normalizedIds.length">
            <text>{{ tr(`已选 ${selection.normalizedIds.length} 项 · 小计 ${selection.total} 番`, `${selection.normalizedIds.length} selected · ${selection.total} fan`) }}</text>
            <button class="fan-details-link" :aria-expanded="fanDetails" @tap="fanDetails = !fanDetails">
              <text v-if="fanDetails">{{ tr('返回番种', 'Back to tags') }}</text>
              <template v-else>
                <text v-if="selection.ignoredIds.length">{{ tr(`${selection.ignoredIds.length} 项不计 · `, `${selection.ignoredIds.length} skipped · `) }}</text>
                <text>{{ hasConditions ? tr('计番条件', 'Options') : tr('计番详情', 'Details') }} ›</text>
              </template>
            </button>
          </template>
          <template v-else><text>{{ tr('标记番种', 'Fan patterns') }}</text><text>{{ tr(`已选 ${draft.fanIds.length} 项`, `${draft.fanIds.length} selected`) }}</text></template>
        </view>
        <scroll-view v-if="fanDetails" class="fan-table" scroll-y>
          <FanDetails :result="selection" :current="draft.fan" @change="setFanContext" />
        </scroll-view>
        <scroll-view v-show="!fanDetails" class="fan-table" scroll-y>
          <view v-for="group in FAN_GROUPS" :key="group.fan" class="fan-group">
            <text class="fan-group-label">{{ group.fan }}{{ tr('番', ' fan') }}</text>
            <view class="fan-group-grid">
              <button v-for="fan in group.items" :key="fan.id" class="fan-option"
                :class="['fan-length-' + fan.name.length, { selected: draft.fanIds.includes(fan.id), excluded: selection.ignoredIds.includes(fan.id) }]"
                :aria-pressed="draft.fanIds.includes(fan.id)"
                :aria-label="fanLabel(fan.name, language) + (selection.ignoredIds.includes(fan.id) ? tr('，仅作备注', ', notes only') : '')"
                :disabled="draft.draw" @tap="toggleFan(fan.id)">
                {{ fanLabel(fan.name, language) }}
              </button>
            </view>
          </view>
        </scroll-view>
        <view class="modal-actions">
          <button class="ghost-button" @tap.stop="closeScoreEditor">{{ tr('暂存关闭', 'Save draft') }}</button>
          <button class="primary-button" @tap.stop="saveScoreRecord">{{ tr('确定', 'OK') }}</button>
        </view>
      </view>
    </view>

    <view v-if="handDialog === 'penalty' || handDialog === 'detail'" class="modal-mask hand-mask" :class="{ 'penalty-mask': handDialog === 'penalty' }">
      <view class="modal-card hand-panel">
        <view class="modal-title">{{ displayRounds[roundIndex] }} · {{ handDialog === 'penalty' ? tr('本盘处罚', 'Penalties') : tr('本盘明细', 'Hand details') }}</view>
        <HandPanel :key="handDialog" :mode="handDialog" :names="displayNames" :winds="windLabels"
          :hand="handDialog === 'penalty' ? draft : confirmedHand" :has-draft="hasDraft"
          :can-edit="isStarted" @penalty="updatePenalty" @edit="openScoreEditor(roundIndex)"
          @back="closeHandPanel" />
      </view>
    </view>

    <view v-if="showResetModal" class="modal-mask">
      <view class="modal-card small-modal">
        <view class="modal-title">{{ tr('重置本局分数？', 'Reset match scores?') }}</view>
        <text class="reset-message">{{ tr(`将清空本局已记录的 ${state.records.length} 盘计分和番种备注，保留四位选手姓名。`, 'This clears all scores and fan notes for this match. Player names are kept.') }}</text>
        <view class="modal-actions">
          <button class="ghost-button" @tap.stop="showResetModal = false">{{ tr('取消', 'Cancel') }}</button>
          <button class="primary-button" @tap.stop="confirmScoreReset">{{ tr('确认重置', 'Reset') }}</button>
        </view>
      </view>
    </view>

    <view v-if="showChaseModal" class="modal-mask">
      <view class="modal-card chase-modal">
        <view class="modal-title">{{ tr('追分策略', 'Chase strategy') }}</view>
        <view v-if="chaseRows.length" class="chase-table">
          <view class="chase-header"><text>{{ tr('追者', 'Behind') }}</text><text>{{ tr('被追', 'Ahead') }}</text><text>{{ tr('分差', 'Gap') }}</text><text>{{ tr('自摸', 'Self') }}</text><text>{{ tr('对点', 'Direct') }}</text><text>{{ tr('旁点', 'Other') }}</text></view>
          <view v-for="row in chaseRows" :key="`${row.chaser}-${row.target}`" class="chase-row">
            <text>{{ row.chaser }}</text><text>{{ row.target }}</text><text>{{ row.diff }}</text><text>{{ row.selfDraw }}</text><text>{{ row.against }}</text><text>{{ row.outside }}</text>
          </view>
        </view>
        <view v-else class="empty-state">{{ tr('至少完成一盘并产生累计分后显示追分策略。', 'Record a hand to see the chase strategy.') }}</view>
        <view class="modal-actions"><button class="primary-button" @tap="showChaseModal = false">{{ tr('确定', 'OK') }}</button></view>
      </view>
    </view>
  </view>
</template>

<style scoped>
.score-page.saving { pointer-events: none; }
.score-page {
  box-sizing: border-box;
  padding: 6px 8px 0;
  background: var(--ui-bg, #f7f8fa);
  color: #171a1e;
}
.score-page::after {
  /* Keep the footer scrollable above the fixed navigation on short screens. */
  content: '';
  display: block;
  height: var(--bottom-nav-space);
}
.score-card {
  display: grid;
  grid-template-rows: minmax(0, 1fr) auto;
  gap: 6px;
  min-height: 540px;
  height: calc(100vh - 6px - var(--bottom-nav-space));
}
.score-table {
  --score-columns: minmax(40px, 1.25fr) repeat(8, minmax(0, 1fr)) minmax(56px, 1.45fr);
  --label-size: clamp(9px, calc(var(--score-vh, 1vh) * 1.55), 12px);
  --score-size: clamp(11px, min(3.75vw, calc(var(--score-vh, 1vh) * 1.8)), 15px);
  display: grid;
  grid-template-rows: repeat(3, minmax(0, .8fr)) repeat(19, minmax(0, 1fr));
  box-sizing: border-box;
  min-width: 0;
  overflow: hidden;
  border: 1px solid #d9dde1;
  border-radius: 6px;
  background: #fff;
  font-size: var(--label-size);
  text-align: center;
  line-height: 1.15;
}
.info-row, .score-row, .score-header { display: grid; grid-template-columns: var(--score-columns); min-height: 0; }
.info-row > text, .info-row > view, .info-row > button, .score-row > text, .score-row > view, .score-row > button,
.score-header > text, .score-header > view {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  border-right: 1px solid #e2e5e8;
  border-bottom: 1px solid #e2e5e8;
}
.info-row > view { grid-column: span 2; }
.info-row > .info-label { grid-column: 1; --fit-width: max(39px, 11vw); --fit-height: calc(var(--score-vh, 1vh) * 2); }
.seat-cell { --fit-chars: 1; --fit-width: 16vw; --fit-height: calc(var(--score-vh, 1vh) * 2); --fit-max: 14px; }
.rotation-cell {
  /* Four winds and three hyphens. Use the existing cell size as the limit. */
  --fit-chars: 5.2;
  --fit-width: min(16vw, calc((100vw - 114px) / 4));
  --fit-height: calc(var(--score-vh, 1vh) * 2);
  --fit-max: var(--label-size);
}
.is-english .rotation-cell { --fit-chars: 4.8; }
.fit-cell { container-type: size; }
.fit-text {
  line-height: 1.1;
  white-space: nowrap;
  font-size: min(var(--fit-max, 22px), var(--fit-height), calc((var(--fit-width) - 3px) / var(--fit-chars, 4)));
}
@supports (container-type: size) and (font-size: 1cqh) {
  .fit-text {
    font-size: min(var(--fit-max, 22px), 68cqh, calc((100cqw - 3px) / var(--fit-chars, 4)));
  }
}
.info-dark, .total-row, .rank-row { color: #fff; background: #6b7280; }
.info-label, .info-dark, .info-status, .score-header, .round-cell, .total-row, .rank-row { font-weight: 700; }
.info-status { color: #0f766e; }
.info-action, .row-button { box-sizing: border-box; width: 100%; height: 100%; margin: 0; padding: 0 1px; border-radius: 0; background: transparent; color: inherit; font-size: inherit; line-height: 1.1; }
.info-action { font-weight: 700; text-decoration: underline; }
.start-action { color: #30343a; }
.start-action[disabled] { background: #f8f8f8; color: #808080; }
.score-header { background: #f9fafb; }
.header-sub { color: #606773; font-size: min(3.15vw, var(--label-size)); line-height: 1.1; white-space: nowrap; }
.score-value, .cumulative, .total-value {
  font-size: var(--score-size);
  font-variant-numeric: lining-nums tabular-nums;
  line-height: 1.1;
  padding-bottom: 1px; /* Optically center the digits between the horizontal rules. */
}
@supports (font-size: 1cqw) {
  .score-value, .cumulative, .total-value { container-type: inline-size; }
  .score-value :deep(span), .cumulative :deep(span), .total-value :deep(span) {
    /* Keep a common size through -999, then fit longer values individually. */
    --score-units: max(2.12, var(--digits, 1) * .58 + var(--sign, 0));
    white-space: nowrap;
    font-size: min(1em, calc((100cqw - 3px) / var(--score-units)));
    /* Allow a little tighter spacing only at the WebView minimum font size. */
    letter-spacing: clamp(-.65px, (100cqw - 2px - 8px * var(--score-units)) / (var(--digits, 1) + 1), 0px);
  }
}
.cumulative { background: #fafafa; color: #646b75; font-weight: 700; }
.positive { color: #13785f; }
.negative { color: #646b75; }
.discard-loss { color: #a63830; }
.self-draw-loss { color: #6539a6; }
.wind-east { color: #fff; background: #eaaa40; }
.wind-south { color: #fff; background: #56b879; }
.wind-west { color: #fff; background: #6393ed; }
.wind-north { color: #fff; background: #9a78e8; }
.remark-cell, .chase-button { --fit-width: max(55px, 13vw); --fit-height: calc(var(--score-vh, 1vh) * 2.5); }
.remark-cell { color: #0f766e; font-weight: 700; }
.short-remark { --fit-max: 13px; }
.row-button { display: flex; align-items: center; justify-content: center; font-weight: 700; }
.score-entry-label, .reset-button { font-size: 14px; }
.score-entry-label { color: #30343a; }
.pending-label { font-size: 12px; }
.detail-link { position: relative; width: 100%; height: 100%; padding: 0; margin: 0; border: 0; border-radius: 0; font-size: inherit; line-height: inherit; }
.detail-link.has-penalty::before, .detail-link.has-draft::before {
  content: ''; position: absolute; top: 2px; right: 2px; width: 4px; height: 4px; border-radius: 50%; background: white;
}
.detail-link.has-draft::before { background: transparent; border: 1px solid white; }
.reset-button[disabled] { color: #dadee3; background: transparent; }
.remark-scroll { width: 100%; height: 100%; }
.multi-remark {
  display: flex;
  box-sizing: border-box;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 100%;
  margin: 0;
  padding: 1px 2px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: inherit;
  font-size: clamp(9px, calc(var(--score-vh, 1vh) * 1.4), 13px);
  font-weight: 700;
  line-height: 1.15;
  text-align: center;
}
.remark-line {
  display: block;
  max-width: 100%;
  white-space: normal;
  overflow-wrap: anywhere;
}
@supports (container-type: size) and (font-size: 1cqh) {
  .multi-remark { font-size: clamp(9px, 36cqh, 13px); }
}
/* Keep the existing scroll area for longer lists. Allow for padding and line height. */
.score-page:not(.is-english) .remark-line {
  white-space: nowrap;
  font-size: min(1em, calc((var(--fit-width) - 5px) / var(--remark-units)), var(--remark-height-limit, 1em));
}
@supports (container-type: size) and (font-size: 1cqh) {
  .remark-scroll { --fit-width: 100cqw; }
  .score-page:not(.is-english) .remark-line {
    --remark-height-limit: calc((100cqh - 2px) / 1.15 / var(--remark-rows));
    /* WebView floors text at 8px. Fit short rows without changing the cell. */
    zoom: min(1, calc(var(--remark-height-limit) / 8px));
  }
}
.reset-message { color: #444; font-size: 14px; line-height: 1.5; }
.match-footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 40px; }
.save-match { box-sizing: border-box; flex: 0 0 auto; height: 32px; margin: 0; padding: 0 10px; border: 1px solid #c9c9c9; border-radius: 7px; background: rgba(255,255,255,.72); color: #121212; font-size: 13px; font-weight: 700; line-height: 30px; }
.save-pressed { background: #ededed; }
.match-times, .round-progress { font-size: clamp(10px, 2.6vw, 12px); font-variant-numeric: tabular-nums; }
.match-times { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: 3px; color: #5d626a; }
.time-line { display: flex; flex-wrap: wrap; gap: 0 5px; }
.time-value, .round-progress { color: #35393e; }
.round-progress { flex: 0 0 auto; font-weight: 700; }

.modal-mask { position: fixed; z-index: 20; inset: 0; display: flex; align-items: center; justify-content: center; box-sizing: border-box; padding: 12px; background: rgba(0,0,0,.42); }
.modal-card { box-sizing: border-box; width: 100%; max-height: 90vh; overflow-y: auto; padding: 14px; border: 1px solid #d6d6d6; border-radius: 14px; background: #fff; color: #202020; box-shadow: 0 8px 26px rgba(0,0,0,.18); }
.modal-title { margin-bottom: 10px; color: #171717; font-size: 18px; line-height: 1.25; font-weight: 750; }
.small-modal { max-width: 304px; }
.name-modal-mask .small-modal { max-height: 100%; }
.identity-note { color: #666; font-size: 12px; line-height: 1.5; }
.identity-list { max-height: 38vh; }
.identity-link, .identity-choice { margin: 0; background: #f5f5f5; color: #35393e; font-size: 12px; border-radius: 5px; line-height: 36px; padding: 0 5px; }
.identity-link { min-width: 74px; font-size: 11px; }
.identity-choice { width: 100%; margin: 6px 0; }
.score-modal, .chase-modal, .hand-panel { max-width: 440px; }
.hand-mask { padding-top: calc(var(--window-top, 44px) + 6px); padding-bottom: max(20px, env(safe-area-inset-bottom)); }
.hand-mask .modal-card { max-height: min(90vh, 100%); }
.score-modal { display: flex; flex-direction: column; }
.score-modal > :not(.fan-table) { flex-shrink: 0; }
.score-modal .fan-table { min-height: 88px; }
.penalty-mask { height: min(100%, var(--ime-viewport, 100%)); padding-bottom: 6px; container: penalties / size; }
@container penalties (max-height: 384px) {
  .hand-panel { padding: 8px 12px; }
  .hand-panel .modal-title { font-size: 16px; margin-bottom: 5px; }
}
.score-title, .draft-notice { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.penalty-link, .discard-draft {
  display: flex; align-items: center; justify-content: center; margin: 0; padding: 0 10px;
  min-height: 32px; color: #292929; border: 1px solid #c9c9c9; background: #fff;
  border-radius: 6px; line-height: 1.2; font-size: 13px; font-weight: 650;
}
.draft-notice { margin: -4px 0 6px; color: #0f766e; font-size: 12px; }
.discard-draft { flex-shrink: 0; border: 0; padding: 0 4px; font-size: 12px; text-decoration: underline; }
.win-choice[disabled] { color: #a63830; background: #f7efed; font-weight: 650; }
.name-input-row { display: flex; align-items: center; gap: 8px; margin: 8px 0; }
.name-wind { display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 6px; color: #343434; background: #ededed; font-size: 14px; font-weight: 700; }
.name-input, .fan-input, .adjust-input { box-sizing: border-box; min-width: 0; border: 1px solid #ccc; border-radius: 5px; background: #fff; color: #202020; text-align: center; }
.name-input { flex: 1; height: 40px; padding: 5px 8px; font-size: 15px; font-weight: 700; }
.name-error, .draw-hint { padding: 6px 8px; border-left: 2px solid #555; color: #363636; background: #f3f3f3; font-size: 12px; }
.modal-actions { display: flex; gap: 8px; margin-top: 12px; }
.primary-button, .ghost-button { display: flex; align-items: center; justify-content: center; flex: 1; min-height: 44px; margin: 0; padding: 5px 10px; border: 1px solid #292929; border-radius: 6px; color: #fff; background: #292929; font-size: 15px; font-weight: 650; line-height: 1.2; }
.ghost-button { border-color: #bdbdbd; color: #363636; background: #fff; }
.fan-control { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; padding-bottom: 8px; border-bottom: 1px solid #ddd; font-size: 12px; }
.step-button, .fan-option, .player-choice { display: flex; align-items: center; justify-content: center; box-sizing: border-box; min-width: 0; margin: 0; padding: 0 3px; border-radius: 5px; color: #2c2c2c; font-size: 12px; line-height: 1.15; }
.step-button { min-width: 28px; min-height: 32px; border: 1px solid #ccc; background: #f7f7f7; }
.fan-input { width: 38px; height: 32px; font-size: 14px; }
.draw-label { display: flex; align-items: center; min-height: 32px; white-space: nowrap; }
.player-grid, .fan-group-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }
.player-grid { margin-top: 8px; }
.form-player { display: flex; min-width: 0; flex-direction: column; gap: 3px; padding: 5px 2px; border: 1px solid #dedede; border-radius: 7px; background: #fafafa; }
.player-name { overflow: hidden; color: #222; font-size: 12px; font-weight: 700; text-align: center; text-overflow: ellipsis; white-space: nowrap; }
.player-choice { gap: 4px; min-height: 30px; background: transparent; }
.player-choice.selected { color: #161616; background: #e2e2e2; font-weight: 700; }
.choice-mark { display: flex; align-items: center; justify-content: center; box-sizing: border-box; width: 15px; height: 15px; border: 1px solid #8a8a8a; border-radius: 50%; font-size: 11px; }
.selected .choice-mark { border-color: #303030; color: #fff; background: #303030; }
.adjust-label { display: flex; align-items: center; justify-content: center; gap: 3px; color: #555; font-size: 11px; }
.adjust-input { width: 50%; height: 26px; font-size: 12px; }
.draw-hint { margin-top: 8px; }
.fan-heading { display: flex; align-items: center; justify-content: space-between; gap: 4px; margin: 10px 0 6px; color: #555; font-size: 12px; }
.fan-details-link { flex-shrink: 0; max-width: 52%; margin: -6px 0; padding: 6px 0 6px 4px; color: #303030; background: transparent; font-size: 12px; font-weight: 700; line-height: 1.4; text-align: right; }
.fan-table { height: 38vh; max-height: 400px; }
.fan-group { margin-bottom: 7px; }
.fan-group-label { display: block; margin-bottom: 4px; padding: 4px 7px; border-radius: 5px; color: #393939; background: #eee; font-size: 12px; font-weight: 700; }
.fan-option {
  min-height: 34px;
  border: 1px solid #d5d5d5;
  background: #fff;
  font-weight: 700;
}
.fan-option.fan-length-2 { font-size: 14px; }
.fan-option.fan-length-3 { font-size: 13px; }
.fan-option.fan-length-4 { font-size: 12px; }
.fan-option.fan-length-5 { font-size: 10px; }
.fan-option.selected { border-color: #303030; color: #fff; background: #303030; }
.fan-option.excluded { color: #565656; background: #eee; border: 1px dashed #858585; text-decoration: line-through; }
.fan-option[disabled], .step-button[disabled] { border-color: #ddd; color: #888; background: #f5f5f5; }
.chase-table { border: 1px solid #ddd; text-align: center; }
.chase-header, .chase-row { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); }
.chase-header { background: #f4f4f4; font-weight: 700; }
.chase-header > text, .chase-row > text { padding: 6px 1px; border-bottom: 1px solid #ddd; font-size: 12px; }
.empty-state { padding: 12px; color: #636363; font-size: 13px; }
.is-english .info-label, .is-english .score-header .remark-cell { --fit-max: 10px; }
.is-english .header-sub { font-size: 9px; }
.is-english .player-choice { gap: 2px; font-size: 10px; }
.is-english .fan-option { font-size: 10px; white-space: normal; overflow-wrap: anywhere; }
@media (max-height: 580px) { .fan-table { height: 25vh; } }
</style>
