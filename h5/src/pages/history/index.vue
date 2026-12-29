<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { onShow, onHide, onUnload } from '@dcloudio/uni-app'
import { hideActionSheet, useI18n } from '@dcloudio/uni-h5'
import BottomNav from '../../components/BottomNav.vue'
import { openMatch } from '../../adapters/navigation'
import { showMessage } from '../../adapters/feedback'
import { useLanguage } from '../../adapters/language'
import { formatMatchName, formatTimestamp } from '../../core/matches'
import { seatLabel } from '../../core/players'
import { emptyFilters, filtering, historyCard, historyFilter, type HistoryCard } from '../../core/history'
import { useHistoryWindow } from '../../android/history-window'
import { matchStore } from '../../android/matchFiles'
import { onDevice, requestFile } from '../../android/native'
import { saveWorkbook } from '../../android/xlsx'

const { language, tr } = useLanguage()
const englishSeats = ['East', 'South', 'West', 'North']
const englishRanks: Record<string, string> = { 一: '1st', 二: '2nd', 三: '3rd', 四: '4th' }

function historyTime(match: HistoryCard) {
  if (!match.createdAt) return match.name || tr('未记录', 'Not recorded')
  const time = formatMatchName(match.createdAt)
  if (!match.name || match.name === time) return time
  if (match.name === formatTimestamp(match.createdAt)) return match.name
  return `${time} · ${match.name}`
}

const snapshot = shallowRef<HistoryCard[]>([])
const { visible, listStyle } = useHistoryWindow(snapshot)
const busy = ref(false)
const loading = ref(true)
const failed = ref(false)
const unreadable = ref(0)
const total = ref(0)
const offset = ref(0)
const applied = ref(emptyFilters())
const filters = ref(emptyFilters())
const activeFilter = computed(() => filtering(applied.value))
const showFilters = ref(false)
const more = computed(() => offset.value < total.value)
const moreButton = ref<{ $el: Element }>()
const statuses = computed(() => [
  ['all', tr('全部', 'All')], ['open', tr('进行中', 'In play')],
  ['done', tr('已结束', 'Finished')], ['waiting', tr('未开始', 'Waiting')],
] as const)
let ids: string[] | undefined
let revision = 0
let openedId = ''
let observer: IntersectionObserver | undefined
let active = false

function loadIfVisible() {
  observer?.disconnect()
  const el = moreButton.value?.$el
  if (!active || !el || typeof IntersectionObserver === 'undefined') return
  observer = new IntersectionObserver(entries => {
    if (entries.some(e => e.isIntersecting) && active && !busy.value && !failed.value) void loadNext()
  }, { rootMargin: '240px 0px' })
  observer.observe(el)
}
watch([moreButton, loading], loadIfVisible, { flush: 'post' })
function leave() {
  active = false
  revision++
  observer?.disconnect()
  window.removeEventListener('mcr-back', cancelFormat)
}
onHide(leave)
onUnload(leave)

async function readPage(ticket: number) {
  const page = await matchStore.browse(offset.value, ids)
  if (ticket !== revision) return
  const size = page.matches.length + page.unreadable
  if (!size && more.value) throw new Error('History changed')
  offset.value += size
  unreadable.value += page.unreadable
  snapshot.value = [...snapshot.value, ...page.matches.map(historyCard)]
}
async function loadNext() {
  if (!active || busy.value || loading.value || !more.value) return
  const ticket = revision
  loading.value = true
  try { await readPage(ticket) }
  catch { if (ticket === revision) failed.value = true }
  finally { if (ticket === revision) loading.value = false }
}

async function refresh() {
  if (busy.value) return
  const ticket = ++revision
  loading.value = true
  failed.value = false
  try {
    // A normal return from editing one match needs only that match.
    const id = openedId
    openedId = ''
    if (id && !activeFilter.value && snapshot.value.some(m => m.id === id)) {
      const game = await matchStore.loadMatch(id)
      if (ticket !== revision) return
      if (game) {
        snapshot.value = snapshot.value.map(m => m.id === id ? historyCard(game) : m)
        return
      }
    }
    const count = await matchStore.countMatches()
    if (ticket !== revision) return
    ids = undefined
    unreadable.value = 0
    if (activeFilter.value) {
      const headers = await matchStore.headers()
      if (ticket !== revision) return
      ids = headers.matches.filter(historyFilter(applied.value)).map(m => m.id)
      unreadable.value = headers.unreadable
    }
    offset.value = 0
    total.value = ids ? ids.length : count
    snapshot.value = []
    if (total.value) await readPage(ticket)
  } catch {
    if (ticket === revision) failed.value = true
  } finally {
    if (ticket === revision) loading.value = false
  }
}
onShow(() => { active = true; void refresh() })

function applyFilters(clear = false) {
  if (clear) filters.value = emptyFilters()
  try { historyFilter(filters.value) } catch {
    showMessage(tr('结束日期不能早于开始日期', 'Check the date range.'))
    return
  }
  applied.value = { ...filters.value }
  showFilters.value = false
  void refresh()
}

function visitMatch(id: string) {
  openedId = id
  openMatch(id)
}

function jump(section: 'stats' | 'data', id = '') {
  if (busy.value) return
  uni.navigateTo({ url: '/pages/' + section + '/index' + (id ? '?id=' + encodeURIComponent(id) : '') })
}
const matches = computed(() => visible.value.map(match => ({
  id: match.id,
  finished: Boolean(match.endTime),
  time: historyTime(match),
  players: match.players.map(player => ({
    ...player,
    name: seatLabel(match.names, player.seat, tr(['东', '南', '西', '北'][player.seat], 'ESWN'[player.seat]))
      || tr(player.name, englishSeats[player.seat]),
    rank: tr(`第${player.rank}名`, englishRanks[player.rank] ?? '—'),
  })),
})))

async function removeMatch(id: string) {
  if (busy.value || loading.value || failed.value) return
  const match = snapshot.value.find(m => m.id === id)
  if (!match) return
  busy.value = true
  try {
    const choice = await uni.showModal({
      title: tr('移入回收站？', 'Move to recycle bin?'),
      content: historyTime(match) + '\n' + tr('可在数据管理中恢复。', 'You can restore it from Data.'),
      cancelText: tr('取消', 'Cancel'),
      confirmText: tr('移入', 'Move'),
      confirmColor: '#a63830',
    })
    if (!choice.confirm) return
    const saved = await matchStore.loadMatch(id)
    if (!saved) throw new Error('Missing match')
    await matchStore.deleteMatch(saved)
    snapshot.value = snapshot.value.filter(m => m.id !== id)
    if (ids) ids = ids.filter(key => key !== id)
    offset.value--
    total.value--
    showMessage(tr('已移入回收站', 'Moved to recycle bin'))
  } catch {
    showMessage(tr('删除失败，请重试', 'Could not delete the match. Try again.'))
  } finally {
    busy.value = false
  }
}

function cancelFormat(event: Event) {
  event.preventDefault()
  hideActionSheet()
}

function moreActions(id: string) {
  if (busy.value || failed.value || loading.value) return
  useI18n().setLocale(language.value === 'en' ? 'en' : 'zh-Hans')
  window.addEventListener('mcr-back', cancelFormat, { once: true })
  uni.showActionSheet({
    itemColor: '#30343a',
    itemList: [tr('本场分数走势', 'Score trend'), tr('历史备份', 'Saved versions'), tr('移入回收站', 'Move to recycle bin')],
    success: ({ tapIndex }) => {
      if (tapIndex === 0) jump('stats', id)
      else if (tapIndex === 1) jump('data', id)
      else if (tapIndex === 2) void removeMatch(id)
    },
    complete: () => window.removeEventListener('mcr-back', cancelFormat),
  })
}

function chooseFormat(id: string) {
  if (busy.value || loading.value || failed.value) return
  // The action sheet supplies its own Cancel label. Follow the chosen app
  // language even when Android is using a different system language.
  useI18n().setLocale(language.value === 'en' ? 'en' : 'zh-Hans')
  window.addEventListener('mcr-back', cancelFormat, { once: true })
  uni.showActionSheet({
    itemColor: '#30343a',
    itemList: [tr('本局 Excel 表格 (.xlsx)', 'This match · Excel (.xlsx)'), tr('本局 JSON 存档', 'This match · JSON')],
    success: ({ tapIndex }) => exportHistory(id, tapIndex === 1),
    complete: () => window.removeEventListener('mcr-back', cancelFormat),
  })
}

async function exportHistory(id?: string, json = false) {
  if (busy.value || loading.value || failed.value || (!id && unreadable.value)) return
  busy.value = true
  let message = ''
  uni.showLoading({ title: tr('正在导出…', 'Exporting…'), mask: true })
  try {
    const one = id ? await matchStore.loadMatch(id) : undefined
    if (id && !one) throw new Error('Match not found')
    const all = one ? { matches: [one], unreadable: 0 } : await (ids ? matchStore.selectedHistory(ids) : matchStore.history())
    if (all.unreadable) {
      message = tr('存在不可读对局，已取消整表导出。请单独导出可读对局。', 'Unreadable game found. Export readable games individually.')
    } else {
      const title = one
        ? tr('国标麻将-', 'MCR-') + formatMatchName(one.createdAt) + '-' + one.id.slice(-6)
        : (activeFilter.value ? tr('国标麻将-筛选结果-', 'MCR-Filtered-') : tr('国标麻将-全部对局-', 'MCR-All-')) + formatMatchName(Date.now())
      const saved = json
        ? await requestFile({ op: 'saveJson', id, title })
        : await saveWorkbook(all.matches, language.value, title)
      if (saved) message = tr('文件已保存', 'File saved')
    }
  } catch {
    message = tr('导出失败，请检查保存位置和可用空间', 'Could not export. Check the destination and free space.')
  } finally {
    uni.hideLoading()
    busy.value = false
  }
  if (message) showMessage(message)
}
</script>

<template>
  <view class="history-page">
    <view class="history-tools">
      <button class="stats-link" :disabled="busy" @tap="jump('stats')">{{ tr('个人战绩', 'Stats') }}</button>
      <button class="filter-link" :class="{ active: activeFilter || showFilters }" :disabled="busy" @tap="showFilters = !showFilters">{{ tr('筛选', 'Filter') }}{{ activeFilter ? ' ·' : '' }}</button>
      <button v-if="onDevice" class="data-link" :disabled="busy" @tap="jump('data')">{{ tr('数据管理', 'Data') }}</button>
    </view>
    <view v-if="showFilters" class="filters">
      <input v-model="filters.term" class="filter-name" :placeholder="tr('选手姓名或对局名称', 'Player or match name')" @confirm="applyFilters()" />
      <view class="filter-buttons">
        <button v-for="[value, name] in statuses" :key="value" :class="{ active: filters.status === value }" @tap="filters.status = value">{{ name }}</button>
      </view>
      <view class="filter-buttons dates">
        <picker mode="date" :value="filters.from" @change="filters.from = String($event.detail.value)"><view>{{ filters.from || tr('开始日期', 'From date') }}</view></picker>
        <text>—</text>
        <picker mode="date" :value="filters.to" @change="filters.to = String($event.detail.value)"><view>{{ filters.to || tr('结束日期', 'Through date') }}</view></picker>
      </view>
      <view class="filter-buttons">
        <button class="filter-reset" @tap="applyFilters(true)">{{ tr('清除筛选', 'Clear') }}</button>
        <button class="filter-apply active" @tap="applyFilters()">{{ tr('应用筛选', 'Apply') }}</button>
      </view>
    </view>
    <button v-if="failed" class="file-status" @tap="refresh">{{ tr('读取失败，点此重试', 'Could not load matches. Tap to retry.') }}</button>
    <view v-else-if="unreadable" class="file-status">{{ tr(`有 ${unreadable} 场对局无法读取，原文件已保留。`, `${unreadable} unreadable matches. Original files retained.`) }}</view>
    <view v-if="onDevice && matches.length" class="export-bar">
      <text>{{ tr(`共 ${total} 场`, total === 1 ? '1 match' : `${total} matches`) }}</text>
      <button class="export-all" hover-class="open-pressed" :disabled="busy || loading || failed || !!unreadable" @tap="exportHistory()">
        {{ activeFilter ? tr('导出筛选 Excel', 'Export results') : tr('导出全部 Excel', 'Export all to Excel') }}
      </button>
    </view>
    <view v-if="matches.length" class="match-list" :style="listStyle">
      <view v-for="match in matches" :key="match.id" class="match-card">
        <view class="match-head">
          <view class="match-time">
            <text class="row-label">{{ tr('时间', 'Time') }}</text>
            <text class="match-name">{{ match.time }}</text>
          </view>
          <view class="match-actions">
            <button class="small-button" :disabled="busy" hover-class="open-pressed" @tap="visitMatch(match.id)">{{ match.finished ? tr('查看', 'View') : tr('继续', 'Continue') }}</button>
            <button v-if="onDevice" class="export-button" :disabled="busy || loading || failed" hover-class="outline-pressed" @tap="chooseFormat(match.id)">{{ tr('导出', 'Export') }}</button>
            <button v-if="onDevice" class="delete-button more-actions" :disabled="busy || loading || failed" hover-class="outline-pressed" @tap="moreActions(match.id)">{{ tr('更多', 'More') }}</button>
            <button v-else class="delete-button" @tap="removeMatch(match.id)">{{ tr('删除', 'Delete') }}</button>
          </view>
        </view>
        <view class="match-row">
          <text class="row-label">{{ tr('选手姓名', 'Player') }}</text>
          <text v-for="player in match.players" :key="player.seat" class="player-name">{{ player.name }}</text>
        </view>
        <view class="match-row">
          <text class="row-label">{{ tr('分数', 'Score') }}</text>
          <text v-for="player in match.players" :key="player.seat" class="player-score">{{ player.score }}</text>
        </view>
        <view class="match-row">
          <text class="row-label">{{ tr('名次', 'Rank') }}</text>
          <text v-for="player in match.players" :key="player.seat">{{ player.rank }}</text>
        </view>
      </view>
    </view>
    <view v-else-if="loading" class="file-status">{{ tr('正在读取对局…', 'Loading matches…') }}</view>
    <view v-else-if="!failed && activeFilter && !more" class="empty-card">
      <text class="empty-title">{{ tr('没有符合条件的对局', 'No matching games') }}</text>
      <button class="file-status" @tap="applyFilters(true)">{{ tr('清除筛选', 'Clear filters') }}</button>
    </view>
    <view v-else-if="!failed && !unreadable" class="empty-card">
      <text class="empty-icon">○</text>
      <text class="empty-title">{{ tr('还没有历史对局', 'No saved matches') }}</text>
      <text class="empty-text">{{ tr('回到首页，点击“新建对局”开始记录。', 'Go to Home and tap “New match” to start.') }}</text>
    </view>
    <button v-if="more && !failed" ref="moreButton" class="file-status load-more" :disabled="loading || busy" @tap="loadNext">
      {{ loading ? tr('正在读取…', 'Loading…') : tr('加载更多', 'Load more') }}
    </button>
    <BottomNav active="history" />
  </view>
</template>

<style scoped>
/* Virtual rows preserve their own scroll anchor. Do not let the browser
   anchor the footer when another page is appended. */
.history-page { box-sizing: border-box; min-height: 100vh; padding: 24rpx 32rpx calc(100px + env(safe-area-inset-bottom)); background: var(--ui-bg); overflow-anchor: none; }
.history-tools, .filter-buttons { display: flex; align-items: center; gap: 7px; margin-bottom: 10px; }
.history-tools button, .filter-buttons button, .dates picker, .filter-name { min-width: 0; flex: 1; margin: 0; padding: 0 4px; border: 1px solid #d7dbe0; border-radius: 7px; font-size: 13px; font-weight: 600; background: #fff; color: #30343a; line-height: 36px; text-align: center; }
.filters { padding: 12px 10px 2px; margin-bottom: 12px; border: 1px solid var(--ui-line); border-radius: 8px; background: #fff; }
.filter-buttons button { font-size: 12px; }
.history-tools button.active, .filter-buttons button.active { color: #fff; background: #30343a; border-color: #30343a; }
.filter-name { height: 36px; margin-bottom: 10px; text-align: left; padding: 0 10px; font-weight: 400; }
.load-more { margin-top: 12px; }
.match-list { display: flex; flex-direction: column; gap: 12rpx; }
.match-card {
  padding: 18rpx; border: 1px solid var(--ui-line); border-radius: 10rpx;
  color: var(--ui-ink); background: var(--ui-surface); font-size: 23rpx; line-height: 1.4;
}
.match-head, .match-time, .match-actions { display: flex; align-items: center; }
.match-head { justify-content: space-between; gap: 12rpx; padding-bottom: 12rpx; border-bottom: 1px solid var(--ui-line); }
.match-time { flex: 1; min-width: 0; gap: 8rpx; }
.match-name { min-width: 0; font-weight: 700; overflow-wrap: anywhere; }
.match-actions { flex: 0 0 auto; gap: 8rpx; }
.row-label { color: var(--ui-muted); font-size: 21rpx; font-weight: 500; text-align: left; white-space: nowrap; }
.match-row {
  display: grid; grid-template-columns: 4.5em repeat(4, minmax(0, 1fr)); align-items: center;
  gap: 6rpx; padding-top: 8rpx; text-align: center; font-variant-numeric: tabular-nums;
}
.player-name { min-width: 0; font-weight: 700; overflow-wrap: anywhere; }
.player-score { font-weight: 650; overflow-wrap: anywhere; }
.small-button, .delete-button, .export-button, .export-all { display: flex; align-items: center; justify-content: center; box-sizing: border-box; min-height: 54rpx; min-width: 92rpx; margin: 0; padding: 9rpx 18rpx; border-radius: 8rpx; font-size: 19rpx; font-weight: 600; line-height: 1.3; }
.export-bar { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14rpx; font-size: 24rpx; color: var(--ui-muted); }
.export-button, .delete-button { color: #30343a; border: 1px solid #c8ccd1; background: #fff; }
.small-button, .export-all { color: #fff; background: #30343a; border: 1px solid #30343a; }
.export-all { min-height: 34px; font-size: 13px; }
.file-status { padding: 12px; font-size: 13px; color: var(--ui-muted); line-height: 1.4; }
.history-page .match-actions button[disabled], .history-page .export-all[disabled] { background: #f2f3f5; border-color: #dadde1; color: #757a82; }
.history-page button:focus-visible { outline: 2px solid #30343a; outline-offset: 2px; }
.open-pressed { background: #111418; border-color: #111418; }
.outline-pressed { background: #eef0f2; border-color: #93989f; }
.empty-card { display: grid; justify-items: center; gap: 14rpx; padding: 60rpx 20rpx; border: 1px dashed #d1d5db; border-radius: 12rpx; background: var(--ui-surface); }
.empty-icon { color: #9ca3af; font-size: 58rpx; }
.empty-title { font-size: 24rpx; font-weight: 900; }
.empty-text { color: var(--ui-muted); font-size: 19rpx; }
</style>
