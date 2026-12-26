<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { onShow, onHide, onUnload } from '@dcloudio/uni-app'
import { hideActionSheet, useI18n } from '@dcloudio/uni-h5'
import BottomNav from '../../components/BottomNav.vue'
import { openMatch } from '../../adapters/navigation'
import { showMessage } from '../../adapters/feedback'
import { useLanguage } from '../../adapters/language'
import { formatMatchName, formatTimestamp, rankedPlayers, type MatchRecord } from '../../core/matches'
import { useHistoryWindow } from '../../android/history-window'
import { matchStore } from '../../android/matchFiles'
import { onDevice, requestFile } from '../../android/native'
import { saveWorkbook } from '../../android/xlsx'

const { language, tr } = useLanguage()
const englishSeats = ['East', 'South', 'West', 'North']
const englishRanks: Record<string, string> = { 一: '1st', 二: '2nd', 三: '3rd', 四: '4th' }

function historyTime(match: MatchRecord) {
  if (!match.createdAt) return match.name || tr('未记录', 'Not recorded')
  const time = formatMatchName(match.createdAt)
  if (!match.name || match.name === time) return time
  if (match.name === formatTimestamp(match.createdAt)) return match.name
  return `${time} · ${match.name}`
}

const snapshot = shallowRef<MatchRecord[]>([])
const { visible, listStyle } = useHistoryWindow(snapshot)
const busy = ref(false)
const loading = ref(true)
const failed = ref(false)
const unreadable = ref(0)
let revision = 0
onHide(() => { revision++ })
onUnload(() => {
  revision++
  window.removeEventListener('mcr-back', cancelFormat)
})
async function refresh() {
  if (busy.value) return
  const current = ++revision
  loading.value = true
  failed.value = false
  try {
    const result = await matchStore.history(first => {
      if (current === revision && !snapshot.value.length) snapshot.value = first
    }, () => current === revision)
    if (current !== revision) return
    snapshot.value = result.matches
    unreadable.value = result.unreadable
  } catch {
    if (current === revision) failed.value = true
  } finally {
    if (current === revision) loading.value = false
  }
}
onShow(refresh)

const matches = computed(() => visible.value.map(match => ({
  id: match.id,
  finished: Boolean(match.endTime),
  time: historyTime(match),
  players: rankedPlayers(match).map(player => ({
    ...player,
    name: match.names[player.seat] || tr(player.name, englishSeats[player.seat]),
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
      title: tr('删除这场对局？', 'Delete this match?'),
      content: historyTime(match),
      cancelText: tr('取消', 'Cancel'),
      confirmText: tr('删除', 'Delete'),
      confirmColor: '#a63830',
    })
    if (!choice.confirm) return
    await matchStore.deleteMatch(match)
    snapshot.value = snapshot.value.filter(m => m.id !== id)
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
    const rows = one ? [one] : snapshot.value
    const title = one
      ? tr('国标麻将-', 'MCR-') + formatMatchName(one.createdAt) + '-' + one.id.slice(-6)
      : tr('国标麻将-全部对局-', 'MCR-All-') + formatMatchName(Date.now())
    const saved = json
      ? await requestFile({ op: 'saveJson', id, title })
      : await saveWorkbook(rows, language.value, title)
    if (saved) message = tr('文件已保存', 'File saved')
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
    <button v-if="failed" class="file-status" @tap="refresh">{{ tr('读取失败，点此重试', 'Could not load matches. Tap to retry.') }}</button>
    <view v-else-if="unreadable" class="file-status">{{ tr(`有 ${unreadable} 场对局无法读取，原文件已保留。`, `${unreadable} unreadable matches. Original files retained.`) }}</view>
    <view v-if="onDevice && matches.length" class="export-bar">
      <text v-if="loading">{{ tr('正在读取…', 'Loading…') }}</text>
      <text v-else-if="unreadable">{{ tr(`可读取 ${snapshot.length} 场`, `${snapshot.length} readable matches`) }}</text>
      <text v-else>{{ tr(`共 ${snapshot.length} 场`, snapshot.length === 1 ? '1 match' : `${snapshot.length} matches`) }}</text>
      <button class="export-all" hover-class="open-pressed" :disabled="busy || loading || failed || !!unreadable" @tap="exportHistory()">
        {{ tr('导出全部 Excel', 'Export all to Excel') }}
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
            <button class="small-button" :disabled="busy" hover-class="open-pressed" @tap="openMatch(match.id)">{{ match.finished ? tr('查看', 'View') : tr('继续', 'Continue') }}</button>
            <button v-if="onDevice" class="export-button" :disabled="busy || loading || failed" hover-class="outline-pressed" @tap="chooseFormat(match.id)">{{ tr('导出', 'Export') }}</button>
            <button class="delete-button" :disabled="busy || loading || failed" hover-class="outline-pressed" @tap="removeMatch(match.id)">{{ tr('删除', 'Delete') }}</button>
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
    <view v-else-if="!failed && !unreadable" class="empty-card">
      <text class="empty-icon">○</text>
      <text class="empty-title">{{ tr('还没有历史对局', 'No saved matches') }}</text>
      <text class="empty-text">{{ tr('回到首页，点击“新建对局”开始记录。', 'Go to Home and tap “New match” to start.') }}</text>
    </view>
    <BottomNav active="history" />
  </view>
</template>

<style scoped>
.history-page { box-sizing: border-box; min-height: 100vh; padding: 24rpx 32rpx calc(100px + env(safe-area-inset-bottom)); background: var(--ui-bg); }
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
