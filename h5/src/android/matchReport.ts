import type { AppLanguage } from '../adapters/language'
import { fanLabel } from '../core/fan-labels'
import {
  WINDS, fanName, formatTimestamp, playerIndexes, rankedPlayers, roundBreakdown,
  roundLabels, scoreSummary, type MatchRecord, type RoundRecord,
} from '../core/matches'
import type { PenaltyType } from '../core/penalties'

export type Row = (number | string | null)[]
export type ReportSheet = {
  name: string
  note: string
  columns: [string, number][]
  rows: (match: MatchRecord, number: number) => Row[]
  dates?: number[]
  scores?: number[]
  penaltyColumns?: number[]
}

export function matchReport(matches: MatchRecord[], language: AppLanguage): ReportSheet[] {
  const en = language === 'en'
  const t = (zh: string, english: string) => en ? english : zh
  const winds = en ? ['East', 'South', 'West', 'North'] : WINDS
  const title = (m: MatchRecord) => m.name || formatTimestamp(m.createdAt)
  const player = (m: MatchRecord, i: number) => i < 0 ? '' : m.names[i] || winds[i]
  const hand = (i: number) => en ? 'ESWN'[Math.floor(i / 4)] + String(i % 4 + 1) : roundLabels[i] ?? String(i + 1)
  const status = (m: MatchRecord) => m.endTime ? t('已结束', 'Finished') : m.startTime ? t('进行中', 'In play') : t('未开始', 'Not started')
  const result = (r: RoundRecord) => r.draw ? t('荒庄', 'Draw') : r.winner < 0 || r.discarder < 0
    ? t('待定', 'Pending') : r.winner === r.discarder ? t('自摸', 'Self-draw') : t('点和', 'Discard win')
  const winner = (m: MatchRecord, r: RoundRecord) => r.draw ? '' : player(m, r.winner)
  const discarder = (m: MatchRecord, r: RoundRecord) => r.draw || r.winner === r.discarder ? '' : player(m, r.discarder)
  const ruling: Record<PenaltyType, string> = {
    wrongWin: t('错和', 'Wrong win'), wrongTile: t('和错牌', 'Wrong tile'), falseWin: t('诈和', 'False win'),
  }
  const no: [string, number] = [t('局号', 'Match #'), 10]
  const round: [string, number] = [t('盘序', 'Hand'), 10]
  const name: [string, number] = [t('对局名称', 'Match'), 24]
  const id: [string, number] = [t('对局 ID', 'Match ID'), 26]
  const seat: [string, number] = [t('座位', 'Seat'), 10]
  const person: [string, number] = [t('选手', 'Player'), 18]
  const windColumns = (suffix: string): [string, number][] =>
    winds.map(wind => [wind + suffix, 14])
  const who: [string, number][] = [
    [t('结果', 'Result'), 16], [t('和牌者', 'Winner'), 18], [t('点炮者', 'Discarder'), 18],
    [t('番数', 'Fan'), 10], [t('番种备注', 'Fan notes'), 42],
  ]
  const orderNote = t('局号对应「对局总览」。东、南、西、北按开局座位排列。', 'Match # links to Summary. Seats follow the original player order.')
  const drafts = (m: MatchRecord) => Object.entries(m.roundDrafts ?? {})

  const sheets: ReportSheet[] = [
    {
      name: t('对局总览', 'Summary'),
      note: t('仅统计已确认盘。时间为北京时间，同分并列。', 'Confirmed hands only. Times are in UTC+8. Ties share a rank.'),
      columns: [no, name, person, seat, [t('总分', 'Points'), 12], [t('名次', 'Rank'), 10],
        [t('已记盘数', 'Hands'), 12], [t('状态', 'Status'), 15], [t('开始时间', 'Started'), 23],
        [t('结束时间', 'Ended'), 23], [t('创建时间', 'Created'), 23], [t('暂存盘数', 'Drafts'), 12], id],
      dates: [8, 9, 10], scores: [4],
      rows: (m, n) => rankedPlayers(m).map(p => [
        n, title(m), player(m, p.seat), winds[p.seat], p.score, ['一', '二', '三', '四'].indexOf(p.rank) + 1,
        m.records.length, status(m), m.startTime || null, m.endTime || null, m.createdAt || null, drafts(m).length, m.id,
      ]),
    },
    {
      name: t('逐盘计分', 'Scoreboard'), note: orderNote,
      columns: [no, round, ...winds.flatMap((wind, i): [string, number][] => {
        const label = matches.length === 1 && matches[0].names[i] ? wind + ' · ' + matches[0].names[i] : wind
        const width = Math.max(15, Math.min(34, label.length * 2 + 9))
        return [[label + t(' 得分', ' Pts'), width], [label + t(' 累计', ' Total'), width]]
      }), ...who, name, id],
      scores: [2, 3, 4, 5, 6, 7, 8, 9],
      rows(m, n) {
        const scores = scoreSummary(m.records)
        return m.records.map((r, i) => [
          n, hand(i), ...playerIndexes.flatMap(p => [scores.roundScores[i][p], scores.cumulativeScores[i][p]]),
          result(r), winner(m, r), discarder(m, r), r.draw ? 0 : r.fan, fanLabel(fanName(r), language), title(m), m.id,
        ])
      },
    },
    {
      name: t('分数明细', 'Details'),
      note: t('本盘 = 牌分 + 手动调整 + 各笔处罚变动。荒庄仍结算调整和处罚。', 'Hand total = play + adjustments + penalties. Draws count adjustments and penalties.'),
      columns: [no, round, seat, person, [t('牌分', 'Play'), 12], [t('调整', 'Adjustment'), 15],
        [t('处罚', 'Penalties'), 12], [t('本盘', 'Hand total'), 13], [t('累计', 'Running total'), 16],
        [t('停和', 'Win barred'), 14], name, id],
      scores: [4, 5, 6, 7, 8],
      penaltyColumns: [6],
      rows(m, n) {
        const { cumulativeScores } = scoreSummary(m.records)
        return m.records.flatMap((r, i) => {
          const b = roundBreakdown(r)
          return playerIndexes.map(p => [
            n, hand(i), winds[p], player(m, p), b.hand[p], b.adjustments[p], b.penalties[p], b.total[p],
            cumulativeScores[i][p], r.penalties?.some(entry => entry.player === p) ? t('是', 'Yes') : t('否', 'No'), title(m), m.id,
          ])
        })
      },
    },
    {
      name: t('处罚记录', 'Penalties'), note: orderNote,
      columns: [no, round, [t('受罚人', 'Penalized player'), 20], seat, [t('类型', 'Ruling'), 17],
        ...windColumns(t('家变动', ' change')), [t('合计', 'Net'), 12], name, id],
      scores: [5, 6, 7, 8, 9],
      penaltyColumns: [5, 6, 7, 8, 9],
      rows: (m, n) => m.records.flatMap((r, i) => (r.penalties ?? []).map(entry => [
        n, hand(i), player(m, entry.player), winds[entry.player], ruling[entry.type], ...entry.changes,
        entry.changes.reduce((sum, x) => sum + x, 0), title(m), m.id,
      ])),
    },
  ]
  if (matches.some(m => drafts(m).length)) sheets.push({
    name: t('暂存草稿', 'Drafts'),
    note: t('暂存内容不计入总分。每笔处罚单列一行，同盘的牌局信息和手动调整只列一次。',
      'Drafts do not affect totals. Hand information and adjustments appear only on the first row of each draft.'),
    columns: [no, round, ...who, ...windColumns(t('家调整', ' adj.')), [t('受罚人', 'Penalized player'), 20],
      [t('类型', 'Ruling'), 17], ...windColumns(t('家处罚', ' penalty')), name, id],
    scores: [7, 8, 9, 10, 13, 14, 15, 16],
    penaltyColumns: [13, 14, 15, 16],
    rows: (m, n) => drafts(m).flatMap(([key, r]) => {
      const info = [result(r), winner(m, r), discarder(m, r), r.draw ? 0 : r.fan, fanLabel(fanName(r), language), ...r.adjustments]
      const entries = r.penalties?.length ? r.penalties : [null]
      return entries.map((entry, i) => [
        n, hand(Number(key)), ...(i ? info.map(() => null) : info),
        ...(entry ? [player(m, entry.player), ruling[entry.type], ...entry.changes] : [null, null, null, null, null, null]),
        title(m), m.id,
      ])
    }),
  })
  return sheets
}
