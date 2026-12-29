<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { onLoad, onUnload } from '@dcloudio/uni-app'
import { setPageTitle } from '../../adapters/navigation'
import { useLanguage } from '../../adapters/language'
import { matchStore } from '../../android/matchFiles'
import { formatMatchName, type MatchRecord } from '../../core/matches'
import { playerCode, playerId } from '../../core/players'
import { frequentFans, headToHead, mean, percent, personalStats, type PlayerStats } from '../../core/statistics'
import { FAN_BY_ID } from '../../core/fans'
import { fanLabel } from '../../core/fan-labels'
import ScoreTrend from './ScoreTrend.vue'

const { language, tr } = useLanguage()
const selected = ref('')
const opponent = ref('')
const matchId = ref('')
const showMatch = ref(0)
const records = shallowRef<MatchRecord[]>([])
const stats = computed(() => personalStats(records.value))
const query = ref('')
const limit = ref(30)
const allFans = ref(false)
const failed = ref(false)
const loading = ref(true)
const missing = ref(0)
let active = true

const filtered = computed(() => {
  const term = query.value.trim().toLowerCase()
  return stats.value.filter(p => !term || ['#' + playerCode(p.id), ...p.aliases].some(n => n.toLowerCase().includes(term)))
})
const current = computed(() => stats.value.find(p => p.id === selected.value))
const games = computed(() => records.value.filter(m => m.records.length &&
  m.names.some((_, i) => playerId(m, i) === selected.value)))
const gameNames = computed(() => games.value.map(m => (m.name || formatMatchName(m.createdAt)) + ' · ' + m.names.join(' / ')))
const opponents = computed(() => {
  const sameTable = new Set(games.value.filter(m => m.endTime)
    .flatMap(m => m.names.map((_, i) => playerId(m, i))))
  return stats.value.filter(p => p.id !== selected.value && sameTable.has(p.id))
})
const playerName = (p: PlayerStats) => p.name + ' · #' + playerCode(p.id)
const opponentNames = computed(() => opponents.value.map(playerName))
const against = computed(() => opponents.value.find(p => p.id === opponent.value) ?? opponents.value[0])
const duel = computed(() => headToHead(games.value, selected.value, against.value?.id ?? ''))
const fans = computed(() => current.value ? frequentFans(current.value) : [])
const metrics = computed(() => {
  const p = current.value
  if (!p) return []
  return [
    [tr('参赛场次', 'Played'), p.matches], [tr('完赛场次', 'Finished'), p.completed],
    [tr('场均得分', 'Avg. points'), mean(p.points, p.completed) ?? '—'],
    [tr('第一名率', 'First place'), percent(p.firsts, p.completed)],
    [tr('最高分', 'High'), p.high ?? '—'], [tr('最低分', 'Low'), p.low ?? '—'],
    [tr('第一名次数', 'Firsts'), p.firsts], [tr('最长连冠', 'Best streak'), p.bestStreak],
    [tr('已确认盘数', 'Hands'), p.hands], [tr('和牌次数', 'Wins'), p.wins],
    [tr('和牌率', 'Win rate'), percent(p.wins, p.hands)],
    [tr('自摸率', 'Self-draw rate'), percent(p.selfDraws, p.wins)],
    [tr('点炮率', 'Deal-in rate'), percent(p.dealIns, p.hands)],
    [tr('点炮次数', 'Deal-ins'), p.dealIns],
    [tr('平均和牌番数', 'Avg. fan'), mean(p.fanSum, p.wins) ?? '—'],
    [tr('最高和牌番数', 'Highest fan'), p.topFan ?? '—'],
    [tr('受罚次数', 'Penalties'), p.penalties], [tr('累计被扣分', 'Deductions'), p.deductions, p.deductions < 0],
    [tr('处罚净变化', 'Penalty net'), p.netPenalty, p.netPenalty < 0], [tr('自摸次数', 'Self-draws'), p.selfDraws],
  ] as const
})
function choosePlayer(id: string) {
  selected.value = id
  opponent.value = ''
  showMatch.value = 0
  allFans.value = false
  document.getElementById('app')?.scrollTo(0, 0)
}
function back(event: Event) {
  if (selected.value) {
    event.preventDefault()
    choosePlayer('')
  }
}
async function load() {
  loading.value = true
  failed.value = false
  try {
    if (matchId.value) {
      const game = await matchStore.loadMatch(matchId.value)
      if (!game) throw new Error('Missing game')
      records.value = [game]
    } else {
      const data = await matchStore.history(undefined, () => active)
      missing.value = data.unreadable
      records.value = data.matches
    }
  } catch { failed.value = true }
  finally { loading.value = false }
}
onLoad(options => {
  matchId.value = options?.id ? decodeURIComponent(options.id) : ''
  setPageTitle(matchId.value ? tr('本场走势', 'Score trend') : tr('个人战绩', 'Player statistics'))
  window.addEventListener('mcr-back', back)
  void load()
})
onUnload(() => {
  active = false
  window.removeEventListener('mcr-back', back)
})
</script>

<template>
  <view class="records-page stats-page">
    <view v-if="missing" class="warn gap">{{ tr(`${missing} 场不可读，未计入统计。`, `${missing} unreadable games excluded.`) }}</view>
    <view v-if="loading" class="muted center">{{ tr('正在汇总已确认的成绩…', 'Summarizing scores…') }}</view>
    <button v-else-if="failed" class="full" @tap="load">{{ tr('读取失败，点此重试', 'Could not load. Retry') }}</button>
    <ScoreTrend v-else-if="matchId && records.length" :game="records[0]" />
    <template v-else-if="current">
      <view class="line gap">
        <view class="stretch"><view class="section-title">{{ current.name }}</view><view class="muted">#{{ playerCode(current.id) }}</view></view>
        <button class="player-list-back" @tap="choosePlayer('')">{{ tr('全部选手', 'All players') }}</button>
      </view>
      <view class="paper">
        <view class="line gap"><text class="section-title">{{ tr('完赛累计分', 'Total points') }}</text><text class="points">{{ current.completed ? current.points : '—' }}</text></view>
        <view class="metrics">
          <view v-for="[name, value, deduction] in metrics" :key="name" class="metric">
            <view class="muted">{{ name }}</view><view class="metric-value" :class="{ deduction }">{{ value }}</view>
          </view>
        </view>
        <view class="muted divider">{{ tr('名次、场均分和连冠只统计完赛场次，并列第一也计入。和牌率与点炮率以已确认盘数为分母，自摸率以和牌次数为分母。', 'Placements and match scores use finished games, including ties for first. Wins and deal-ins use all confirmed hands. Self-draws use wins.') }}</view>
        <view v-if="current.aliases.length > 1" class="muted">{{ tr('曾用姓名', 'Other names') }} · {{ current.aliases.join(' / ') }}</view>
      </view>
      <view class="paper">
        <view class="section-title">{{ tr('常用番种', 'Fan frequency') }}</view>
        <view class="muted">{{ tr('按计入该番种的和牌盘数统计，旧记录按现行规则推算。', 'Winning hands with this counted tag. Earlier games use current rules.') }}</view>
        <view v-if="!fans.length" class="muted divider">{{ tr('暂无已标记的和牌。', 'No tagged wins yet.') }}</view>
        <view v-for="[id, n] in fans.slice(0, allFans ? fans.length : 5)" :key="id" class="fan-stat">
          <text>{{ fanLabel(FAN_BY_ID.get(id)?.name || '#' + id, language) }}</text>
          <view class="bar"><view :style="{width: 100 * n / current.wins + '%'}"></view></view>
          <text>{{ n }} · {{ percent(n, current.wins) }}</text>
        </view>
        <button v-if="fans.length > 5" class="full" @tap="allFans = !allFans">{{ allFans ? tr('收起', 'Collapse') : tr('查看全部', 'View all') }}</button>
      </view>
      <view class="paper">
        <view class="section-title gap">{{ tr('交手记录', 'Head to head') }}</view>
        <template v-if="against">
          <picker mode="selector" :range="opponentNames" :value="opponents.indexOf(against)" @change="opponent = opponents[Number($event.detail.value)].id">
            <view class="chooser opponent">{{ playerName(against) }}　⌄</view>
          </picker>
          <view class="duel divider">{{ tr(`同场 ${duel.matches} 次 · ${duel.wins} 胜 ${duel.ties} 平 ${duel.losses} 负`, `${duel.matches} games · ${duel.wins} W / ${duel.ties} T / ${duel.losses} L`) }}</view>
          <view class="muted">{{ tr(`按双方完赛总分逐场比较，累计分差 ${duel.difference}。和对方点炮 ${duel.wonFrom} 次，向对方点炮 ${duel.lostTo} 次。`, `Compared by final points in each shared match. Net difference ${duel.difference}. Won from opponent ${duel.wonFrom} times, dealt in to them ${duel.lostTo} times.`) }}</view>
        </template>
        <view v-else class="muted">{{ tr('完赛后可比较同桌选手。', 'Finish a match to compare players.') }}</view>
      </view>
      <picker v-if="games.length > 1" mode="selector" :range="gameNames" :value="showMatch" @change="showMatch = Number($event.detail.value)">
        <view class="chooser gap">{{ gameNames[showMatch] }}　⌄</view>
      </picker>
      <ScoreTrend v-if="games[showMatch]" :game="games[showMatch]" />
    </template>
    <template v-else>
      <view class="line gap"><text class="section-title">{{ tr('选手战绩', 'Players') }} · {{ stats.length }}</text><text class="muted">{{ tr('按完赛累计分排序', 'By finished points') }}</text></view>
      <input v-model="query" class="query gap" :placeholder="tr('查找选手姓名或编号', 'Search by name or ID')" @input="limit = 30" />
      <view v-if="!stats.length" class="paper muted center">{{ tr('记录第一盘后即可查看个人战绩。', 'Record a hand to see player statistics.') }}</view>
      <view v-else-if="!filtered.length" class="paper muted center">{{ tr('没有匹配的选手', 'No matches') }}</view>
      <view v-else class="paper ranking">
        <view class="ranking-row muted"><text>{{ tr('选手', 'Player') }}</text><text>{{ tr('完赛', 'Done') }}</text><text>{{ tr('场均分', 'Avg.') }}</text><text>{{ tr('第一名率', 'First') }}</text></view>
        <button v-for="p in filtered.slice(0, limit)" :key="p.id" class="ranking-row player-row" @tap="choosePlayer(p.id)">
          <view><view>{{ p.name }}</view><view class="code">#{{ playerCode(p.id) }}</view></view>
          <text>{{ p.completed }}</text><text>{{ mean(p.points, p.completed) ?? '—' }}</text>
          <text>{{ percent(p.firsts, p.completed) }} ›</text>
        </button>
        <button v-if="filtered.length > limit" class="full" @tap="limit += 30">{{ tr('显示更多', 'More players') }}</button>
      </view>
      <view class="muted">{{ tr('点选姓名查看和牌、点炮、处罚、交手与每场走势。旧存档先按姓名归集，重名时可在该场的「编辑」中选择不同编号。', 'Tap a player for details. Legacy games are grouped by name. Assign separate IDs in Edit to split players with the same name.') }}</view>
    </template>
  </view>
</template>

<style>
@import '../records.css';
</style>
<style scoped>
.ranking .ranking-row { display: grid; grid-template-columns: 1.4fr .68fr .92fr 1fr; gap: 5px; width: 100%; align-items: center; text-align: center; }
.ranking .ranking-row > :first-child { text-align: left; }
.ranking button.player-row { background: #fff; border: 0; border-top: 1px solid #e5e7eb; border-radius: 0; padding: 11px 0; font-size: 14px; }
.ranking button.player-row:active { background: #f3f4f6; }
.ranking .muted { padding-bottom: 8px; }
.ranking .code { color: #6b7280; font-size: 10px; margin-top: 3px; font-weight: 400; }
.metrics { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px 5px; text-align: center; }
.metric { overflow-wrap: anywhere; }
.metric .muted { font-size: 11px; }
.metric-value { font-size: 16px; font-weight: 700; }
.deduction { color: #b42318; }
.points { font-size: 22px; font-weight: 700; }
.duel { font-size: 15px; font-weight: 600; }
.fan-stat { display: grid; align-items: center; grid-template-columns: 1fr 1.2fr auto; font-size: 12px; gap: 10px; margin: 12px 0; }
.bar { background: #f0f1f3; border-radius: 3px; }
.bar > view { height: 5px; background: #3b4047; border-radius: 3px; }
@media (max-width: 365px) { .metrics { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
</style>
