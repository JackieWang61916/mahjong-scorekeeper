import type { AppLanguage } from '../adapters/language'
import { fanLabel } from '../core/fan-labels'
import {
  WINDS, fanName, formatTimestamp, playerIndexes, rankedPlayers, reviewFans, roundBreakdown,
  roundLabels, scoreSummary, type MatchRecord, type RoundRecord,
} from '../core/matches'
import type { PenaltyType } from '../core/penalties'
import { FAN_BY_ID } from '../core/fans'
import { playerCode, playerId, seatLabel } from '../core/players'
import { frequentFans, mean, personalStats, ratio } from '../core/statistics'

export type Row = (number | string | null)[]
export type ReportSheet = {
  name: string
  note: string
  columns: [string, number][]
  rows: (match: MatchRecord, number: number) => Row[]
  dates?: number[]
  scores?: number[]
  penaltyColumns?: number[]
  percentages?: number[]
}

export function matchReport(matches: MatchRecord[], language: AppLanguage): ReportSheet[] {
  const en = language === 'en'
  const t = (zh: string, english: string) => en ? english : zh
  const winds = en ? ['East', 'South', 'West', 'North'] : WINDS
  const title = (m: MatchRecord) => m.name || formatTimestamp(m.createdAt)
  const player = (m: MatchRecord, i: number) => i < 0 ? '' : seatLabel(m.names, i, winds[i]) || winds[i]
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
  const code: [string, number] = [t('选手编号', 'Player ID'), 16]
  const tag = (key: number) => fanLabel(FAN_BY_ID.get(key)?.name ?? '#' + key, language)
  const labels = (ids: number[], round: RoundRecord) => ids.map(id =>
    tag(id) + (id === 81 && round.fanContext?.flowerCount ? ' × ' + round.fanContext.flowerCount : '')).join(' / ')
  const fanColumns: [string, number][] = [
    [t('计入番种', 'Counted tags'), 38], [t('不计番种', 'Excluded tags'), 34],
    [t('建议番数', 'Suggested fan'), 15], [t('计番依据', 'Rule source'), 22],
  ]
  const fanValues = (r: RoundRecord, draft = false): Row => {
    if (r.draw || !r.fanIds.length) return ['', '', null, '']
    const result = reviewFans(r)
    return [labels(result.counted, r), labels(result.ignored, r), result.suggested,
      result.version || (draft ? t('草稿试算', 'Draft estimate') : t('按现行规则推算', 'Current estimate'))]
  }

  const sheets: ReportSheet[] = [
    {
      name: t('对局总览', 'Summary'),
      note: t('仅统计已确认盘。时间为北京时间，同分并列。', 'Confirmed hands only. Times are in UTC+8. Ties share a rank.'),
      columns: [no, name, person, seat, [t('总分', 'Points'), 12], [t('名次', 'Rank'), 10],
        [t('已记盘数', 'Hands'), 12], [t('状态', 'Status'), 15], [t('开始时间', 'Started'), 23],
        [t('结束时间', 'Ended'), 23], [t('创建时间', 'Created'), 23], [t('暂存盘数', 'Drafts'), 12], code, id],
      dates: [8, 9, 10], scores: [4],
      rows: (m, n) => rankedPlayers(m).map(p => [
        n, title(m), player(m, p.seat), winds[p.seat], p.score, ['一', '二', '三', '四'].indexOf(p.rank) + 1,
        m.records.length, status(m), m.startTime || null, m.endTime || null, m.createdAt || null, drafts(m).length,
        playerId(m, p.seat) ? playerCode(playerId(m, p.seat)) : '', m.id,
      ]),
    },
    {
      name: t('逐盘计分', 'Scoreboard'), note: orderNote,
      columns: [no, round, ...winds.flatMap((wind, i): [string, number][] => {
        const label = matches.length === 1 && matches[0].names[i] ? wind + ' · ' + matches[0].names[i] : wind
        const width = Math.max(15, Math.min(34, label.length * 2 + 9))
        return [[label + t(' 得分', ' Pts'), width], [label + t(' 累计', ' Total'), width]]
      }), ...who, ...fanColumns, name, id],
      scores: [2, 3, 4, 5, 6, 7, 8, 9],
      rows(m, n) {
        const scores = scoreSummary(m.records)
        return m.records.map((r, i) => [
          n, hand(i), ...playerIndexes.flatMap(p => [scores.roundScores[i][p], scores.cumulativeScores[i][p]]),
          result(r), winner(m, r), discarder(m, r), r.draw ? 0 : r.fan, fanLabel(fanName(r), language),
          ...fanValues(r), title(m), m.id,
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
      [t('类型', 'Ruling'), 17], ...windColumns(t('家处罚', ' penalty')), ...fanColumns, name, id],
    scores: [7, 8, 9, 10, 13, 14, 15, 16],
    penaltyColumns: [13, 14, 15, 16],
    rows: (m, n) => drafts(m).flatMap(([key, r]) => {
      // A draft with an empty fan field is still an unfinished win, not a draw.
      const notes = fanName(r, true)
      const info = [result(r), winner(m, r), discarder(m, r), r.draw ? 0 : r.fanText ?? r.fan, fanLabel(notes, language), ...r.adjustments]
      const entries = r.penalties?.length ? r.penalties : [null]
      return entries.map((entry, i) => [
        n, hand(Number(key)), ...(i ? info.map(() => null) : info),
        ...(entry ? [player(m, entry.player), ruling[entry.type], ...entry.changes] : [null, null, null, null, null, null]),
        ...(i ? fanColumns.map(() => null) : fanValues(r, true)), title(m), m.id,
      ])
    }),
  })
  const people = personalStats(matches)
  sheets.push({
    name: t('个人战绩', 'Player stats'),
    note: t('场均分、名次与连冠按完赛场次统计。和牌率、点炮率按已确认盘数计算，自摸率按和牌次数计算。',
      'Scores and places use finished games. Win and deal-in rates use confirmed hands. Self-draw rate uses wins.'),
    columns: [person, code, [t('参赛场次', 'Games'), 12], [t('完赛场次', 'Finished'), 12],
      [t('累计得分', 'Total'), 15], [t('场均分', 'Average'), 14], [t('第一名次数', 'Firsts'), 15],
      [t('第一名率', 'First place %'), 16], [t('最长连冠', 'Best streak'), 16],
      [t('最高分', 'High'), 14], [t('最低分', 'Low'), 14], [t('已记盘数', 'Hands'), 13],
      [t('和牌', 'Wins'), 12], [t('和牌率', 'Win rate'), 14], [t('自摸', 'Self-draws'), 14],
      [t('自摸率', 'Self-draw %'), 16], [t('点炮', 'Deal-ins'), 13], [t('点炮率', 'Deal-in %'), 14],
      [t('平均和牌番数', 'Mean fan'), 17], [t('最高和牌番数', 'Top fan'), 17],
      [t('受罚次数', 'Rulings'), 14], [t('累计被扣分', 'Deductions'), 17], [t('处罚净变化', 'Penalty net'), 17]],
    percentages: [7, 13, 15, 17], scores: [4, 9, 10, 21, 22], penaltyColumns: [21, 22],
    rows: (_, n) => n !== 1 ? [] : people.map(p => [
      p.name, playerCode(p.id), p.matches, p.completed, p.completed ? p.points : null, mean(p.points, p.completed),
      p.firsts, ratio(p.firsts, p.completed), p.bestStreak, p.high, p.low, p.hands, p.wins, ratio(p.wins, p.hands),
      p.selfDraws, ratio(p.selfDraws, p.wins), p.dealIns, ratio(p.dealIns, p.hands), mean(p.fanSum, p.wins),
      p.topFan, p.penalties, p.deductions, p.netPenalty,
    ]),
  }, {
    name: t('赛事汇总', 'Match results'),
    note: t('每场一行。未结束对局的分数为当前累计，第一名只在完赛后列出，包含并列。', 'One row per game. First place includes ties in finished games.'),
    columns: [no, name, [t('状态', 'Status'), 16], [t('已记盘数', 'Hands'), 14],
      [t('第一名', 'First place'), 26], [t('自摸', 'Self-draws'), 14], [t('点和', 'Discard wins'), 16],
      [t('荒庄', 'Draws'), 12], [t('最高番数', 'Top fan'), 13], [t('处罚笔数', 'Rulings'), 14],
      ...winds.flatMap((wind): [string, number][] => [[wind + t('家', ' player'), 17], [wind + t('家总分', ' points'), 15]]),
      [t('开始时间', 'Started'), 23], [t('结束时间', 'Ended'), 23], id],
    scores: [11, 13, 15, 17], dates: [18, 19],
    rows(m, n) {
      const { totals, rankings } = scoreSummary(m.records)
      const wins = m.records.filter(r => !r.draw && r.fan > 0)
      const selfDraws = wins.filter(r => r.winner === r.discarder).length
      return [[n, title(m), status(m), m.records.length,
        m.endTime ? playerIndexes.filter(i => rankings[i] === '一').map(i => player(m, i)).join(' / ') : '',
        selfDraws, wins.length - selfDraws, m.records.length - wins.length, wins.length ? Math.max(...wins.map(r => r.fan)) : null,
        m.records.reduce((sum, r) => sum + (r.penalties?.length ?? 0), 0),
        ...playerIndexes.flatMap(i => [player(m, i), totals[i]]), m.startTime || null, m.endTime || null, m.id]]
    },
  }, {
    name: t('番种统计', 'Fan frequency'), note: t('只统计计入和牌的标签。每个番种每盘最多统计一次，旧记录按现行规则推算。',
      'Counted tags only, once per win. Earlier games use current rules.'),
    columns: [person, code, [t('计入番种', 'Pattern'), 36], [t('出现盘数', 'Hands'), 16], [t('和牌次数', 'Wins'), 16],
      [t('占和牌比例', 'Share of wins'), 20]],
    percentages: [5],
    rows: (_, n) => n !== 1 ? [] : people.flatMap(p => frequentFans(p).map(([key, count]) =>
      [p.name, playerCode(p.id), tag(key), count, p.wins, ratio(count, p.wins)])),
  })
  return sheets
}
