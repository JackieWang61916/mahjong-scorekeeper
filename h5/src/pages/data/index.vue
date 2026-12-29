<script setup lang="ts">
import { ref, shallowRef } from 'vue'
import { onLoad, onUnload } from '@dcloudio/uni-app'
import { setPageTitle } from '../../adapters/navigation'
import { useLanguage } from '../../adapters/language'
import { showMessage } from '../../adapters/feedback'
import { matchStore } from '../../android/matchFiles'
import { requestFile } from '../../android/native'
import { addArchive, pickArchive, savedCopies, type Archive, type SavedCopy } from '../../android/archive'
import { formatMatchName, formatTimestamp, scoreSummary } from '../../core/matches'

const { tr } = useLanguage()
const matchId = ref('')
const copies = shallowRef<SavedCopy[]>([])
const total = ref(0)
const next = ref(0)
const invalid = ref(0)
const count = ref(0)
const busy = ref(false)
const error = ref('')
const preview = shallowRef<Archive>()
const progress = ref('')
let active = true

function back(event: Event) {
  if (busy.value || preview.value) {
    event.preventDefault()
    if (!busy.value) preview.value = undefined
  }
}
onLoad(options => {
  matchId.value = options?.id ? decodeURIComponent(options.id) : ''
  setPageTitle(matchId.value ? tr('历史备份', 'Saved versions') : tr('数据管理', 'Data management'))
  window.addEventListener('mcr-back', back)
  void refresh()
})
onUnload(() => {
  active = false
  window.removeEventListener('mcr-back', back)
})
async function readCopies(more = false) {
  count.value = await matchStore.countMatches()
  const page = await savedCopies(requestFile, matchId.value, more ? next.value : 0)
  if (!active) return
  copies.value = more ? [...copies.value, ...page.rows] : page.rows
  next.value = page.next
  invalid.value = (more ? invalid.value : 0) + page.invalid
  total.value = page.total
}
async function refresh(more = false) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { await readCopies(more) }
  catch { error.value = tr('读取失败，请重试。', 'Could not read saved games. Try again.') }
  finally { busy.value = false }
}

async function backup() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  progress.value = tr('正在校验存档…', 'Checking games…')
  try {
    const result = await matchStore.history()
    if (result.unreadable || !result.matches.length) {
      error.value = tr('存档不完整，已停止导出。可在历史页另存能读取的单场。', 'Unreadable files found. Export readable matches separately.')
      return
    }
    progress.value = tr('正在生成备份…', 'Preparing backup…')
    const title = tr('国标麻将-全部备份-', 'MCR-Backup-') + formatMatchName(Date.now())
    if (await requestFile({ op: 'saveArchive', title })) showMessage(tr('全部对局已备份', 'All matches backed up'))
  } catch { error.value = tr('备份失败，请检查保存位置和可用空间。', 'Could not save. Check the destination and free space.') }
  finally { busy.value = false; progress.value = '' }
}

async function chooseFile() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  progress.value = tr('正在检查文件…', 'Checking the file…')
  try { preview.value = await pickArchive(requestFile) }
  catch (e) {
    error.value = e instanceof Error && e.message === 'Archive too large'
      ? tr('文件过大，请拆分为较小的 JSON 后再试。', 'File too large. Try smaller JSON files.')
      : tr('文件不可读、格式不支持或记录有误。未写入任何记录。', 'Unreadable or invalid JSON. No games imported.')
  } finally { busy.value = false; progress.value = '' }
}

async function confirmImport() {
  const archive = preview.value
  if (busy.value || !archive?.matches.length) return
  busy.value = true
  let done = 0
  try {
    const added = await addArchive(requestFile, archive, n => {
      done = n
      progress.value = tr(`正在导入 ${n} / ${archive.matches.length}`, `Importing ${n} / ${archive.matches.length}`)
    })
    showMessage(tr(`已新增 ${added} 场`, `Imported ${added} matches`))
  } catch {
    error.value = tr(`已写入 ${done} 场后停止。请检查空间并重新导入，已写入的记录将跳过。`,
      `Stopped after ${done} matches. Check free space. A retry will skip imported games.`)
  } finally {
    preview.value = undefined
    progress.value = ''
    try { count.value = await matchStore.countMatches() } catch { /* Recheck on next visit. */ }
    busy.value = false
  }
}

async function restore(copy: SavedCopy) {
  if (busy.value) return
  error.value = ''
  busy.value = true
  try {
    const id = matchId.value
    const existing = await requestFile({ op: 'get', id: copy.match.id })
    if (!id && existing !== null) {
      error.value = tr('已有相同 ID 的对局，未覆盖。回收站中的文件仍保留。', 'This ID is already in use. The copy has been kept.')
      return
    }
    if (id && !existing) throw new Error('Match missing')
    const choice = await uni.showModal({
      title: id ? tr('恢复这个版本？', 'Restore this version?') : tr('恢复这场对局？', 'Restore this match?'),
      content: formatTimestamp(copy.time) + '\n' + (id
        ? tr('会先备份当前版本，再恢复所选版本的比分和草稿。', 'The current version is backed up before scores and drafts are restored.')
        : tr('对局将重新出现在历史和个人战绩中。', 'This match will return to history and statistics.')),
      confirmColor: '#30343a', confirmText: tr('恢复', 'Restore'), cancelText: tr('取消', 'Cancel'),
    })
    if (!choice.confirm) return
    await requestFile({ op: 'restore', id, key: copy.key, raw: copy.raw, previous: existing })
    showMessage(tr('已恢复', 'Restored'))
    await readCopies()
  } catch { error.value = tr('恢复未完成，请重新检查当前版本和可用空间。', 'Check the current game and free space, then retry.') }
  finally { busy.value = false }
}
</script>

<template>
  <view class="records-page data-page">
    <view v-if="!matchId" class="paper">
      <view class="line gap">
        <text class="section-title">{{ tr('本机对局', 'Local matches') }}</text>
        <text class="tag">{{ tr(`${count} 场`, `${count} games`) }}</text>
      </view>
      <view class="line gap">
        <button class="stretch strong backup-all" :disabled="busy || !count || !!preview" @tap="backup">{{ tr('备份全部 JSON', 'Back up all') }}</button>
        <button class="stretch import-json" :disabled="busy || !!preview" @tap="chooseFile">{{ tr('导入 JSON', 'Import JSON') }}</button>
      </view>
      <view class="muted">{{ tr('备份包含当前对局和草稿，不含回收站及旧版本。支持单场和全部备份导入，相同 ID 不覆盖。', 'Backups include current games and drafts. Older copies and trash are excluded. Imports skip existing IDs.') }}</view>
      <view class="muted">{{ tr('卸载或清除数据前，请先将备份另存到应用外。', 'Save a backup outside the app before uninstalling or clearing data.') }}</view>
      <view v-if="preview" class="divider import-preview">
        <view class="section-title">{{ tr('导入预览', 'Import preview') }}</view>
        <view class="gap">{{ tr(`新增 ${preview.matches.length} 场，跳过重复 ${preview.duplicates} 场`, `${preview.matches.length} new · ${preview.duplicates} duplicates skipped`) }}</view>
        <view v-for="m in preview.matches.slice(0, 3)" :key="m.id" class="muted">{{ m.name }} · {{ m.names.join(' / ') }}</view>
        <view class="line divider">
          <button class="stretch cancel-import" :disabled="busy" @tap="preview = undefined">{{ tr('取消', 'Cancel') }}</button>
          <button class="stretch strong confirm-import" :disabled="busy || !preview.matches.length" @tap="confirmImport">{{ tr('确认导入', 'Import') }}</button>
        </view>
      </view>
    </view>
    <view v-if="progress" class="muted gap" role="status">{{ progress }}</view>
    <view v-if="error" class="paper warn" role="alert">{{ error }}</view>
    <view class="line gap">
      <text class="section-title">{{ matchId ? tr('修改前的版本', 'Previous versions') : tr('回收站', 'Recycle bin') }} · {{ total }}</text>
      <button class="reload" :disabled="busy" @tap="refresh()">{{ tr('刷新', 'Reload') }}</button>
    </view>
    <view class="muted gap">{{ matchId ? tr('保留最近 5 次正式修改前的存档，自动暂存不占用名额。', 'Last five versions before changes. Autosaves do not use a slot.') : tr('打开历史对局的「更多」可恢复该场的旧版本。', 'Open More next to a match in History for earlier versions.') }}</view>
    <view v-if="invalid" class="warn gap">{{ tr(`${invalid} 份备份不可读，已保留原文件。`, `${invalid} copies are unreadable and have been kept.`) }}</view>
    <view v-if="!total && !busy" class="paper center muted">{{ matchId ? tr('暂无历史备份', 'No previous versions') : tr('回收站为空', 'Recycle bin is empty') }}</view>
    <view v-for="copy in copies" :key="copy.key" class="paper copy-row">
      <view class="line">
        <view class="stretch">
          <view class="section-title">{{ copy.match.name || formatMatchName(copy.match.createdAt) }}</view>
          <view class="muted">{{ formatTimestamp(copy.time) }} · {{ copy.match.records.length }} / 16</view>
        </view>
        <button class="restore-copy" :disabled="busy || !!preview" @tap="restore(copy)">{{ tr('恢复', 'Restore') }}</button>
      </view>
      <view class="names divider">
        <view v-for="(score, i) in scoreSummary(copy.match.records).totals" :key="i">
          <view>{{ copy.match.names[i] || '—' }}</view><text>{{ score }}</text>
        </view>
      </view>
    </view>
    <button v-if="next < total" class="full" :disabled="busy" @tap="refresh(true)">{{ tr('加载更多', 'Load more') }}</button>
  </view>
</template>

<style scoped>
@import '../records.css';
</style>
