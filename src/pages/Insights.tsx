import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ArrowDown, ArrowUp, ChartColumn, Download } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useMembers } from '../lib/members'
import { formatDateTime } from '../lib/date'
import Avatar from '../components/Avatar'
import DiscordTab from './insights/DiscordTab'
import { Bars, ChartPanel, Heatmap, Legend, Spark, TrendChart, type Table } from './insights/charts'
import {
  audienceLabel, dayCount, deviceLabel, downloadCsv, duration, metricKeys, metrics, num, pageLabel, shiftDay, slotLabel,
  stayNote, taipeiToday, weekdays, type Audience, type MetricKey, type PageRow, type PersonRow, type Report, type Slot,
} from './insights/report'

const tabs = { overview: '總覽', pages: '互動', audience: '受眾', members: '成員', discord: 'Discord' } as const
type Tab = keyof typeof tabs

const presets = [
  { days: 1, label: '今天' },
  { days: 7, label: '7 天' },
  { days: 28, label: '28 天' },
  { days: 90, label: '90 天' },
]

// 同一種身份永遠同一個顏色（已檢查過色盲辨識度）
const ACCENT = 'var(--accent)'
const ORANGE = '#e76624'
const TEAL = '#00a888'
const GHOST = 'var(--muted)'

const zero: Slot = { visitors: 0, visits: 0, views: 0, clicks: 0, logins: 0, seconds: 0, staff: 0, guest: 0, visitor: 0, fresh: 0 }

/** 可點欄位標題排序的表格 */
function useSort<T>(rows: T[], first: keyof T) {
  const [key, setKey] = useState<keyof T>(first)
  const [desc, setDesc] = useState(true)
  const sorted = useMemo(
    () => [...rows].sort((a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0) * (desc ? -1 : 1)),
    [rows, key, desc],
  )
  const th = (k: keyof T, label: string) => (
    <th className="num" aria-sort={key === k ? (desc ? 'descending' : 'ascending') : 'none'}>
      <button className="ins-sort" onClick={() => (key === k ? setDesc((d) => !d) : (setKey(k), setDesc(true)))}>
        {label}
        {key === k && (desc ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
      </button>
    </th>
  )
  return { sorted, th }
}

/** 數據洞察：網站流量儀表板，版面參考 Discord 的伺服器洞察（資料見 0032） */
export default function Insights() {
  const members = useMembers(true)
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('tab') && params.get('tab')! in tabs ? (params.get('tab') as Tab) : 'overview'
  const [range, setRange] = useState(() => ({ from: shiftDay(taipeiToday(), -6), to: taipeiToday() }))
  const [custom, setCustom] = useState(false)
  const [audience, setAudience] = useState<Audience>('all')
  const [metric, setMetric] = useState<MetricKey>('visitors')
  const [data, setData] = useState<{ report: Report; from: string; to: string } | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(true)

  const request = useRef(0)
  const load = useCallback(async () => {
    const mine = ++request.current
    setBusy(true)
    const { data: report, error: err } = await supabase.rpc('traffic_report', { p_from: range.from, p_to: range.to, p_audience: audience })
    if (mine !== request.current) return
    setBusy(false)
    if (err) return setError(err.code === 'PGRST202' ? '請先在 Supabase 執行 0032_traffic，才會開始記錄流量。' : err.message)
    setError('')
    setData({ report: report as Report, ...range })
  }, [range, audience])

  useEffect(() => {
    void load()
    // 開著時每分鐘更新一次
    const t = setInterval(() => document.visibilityState === 'visible' && void load(), 60_000)
    return () => clearInterval(t)
  }, [load])

  const days = dayCount(range.from, range.to)
  const isPreset = (n: number) => !custom && range.to === taipeiToday() && days === n
  const setDate = (k: 'from' | 'to', v: string) => {
    if (!v) return
    const next = { ...range, [k]: v }
    if (next.from > next.to) next[k === 'from' ? 'to' : 'from'] = v
    // 一次最多看一年
    if (dayCount(next.from, next.to) > 366) {
      if (k === 'from') next.to = shiftDay(v, 365)
      else next.from = shiftDay(v, -365)
    }
    setRange(next)
  }

  const r = data?.report
  const shownDays = data ? dayCount(data.from, data.to) : days
  const series = r?.series ?? []
  const labels = series.map((s) => slotLabel(s.at, !!r?.hourly))
  const longLabels = series.map((s) => slotLabel(s.at, !!r?.hourly, true))
  // 前一期開始之後才有紀錄的話，比較沒有意義
  const comparable = !!r?.since && !!data && new Date(r.since) <= new Date(`${shiftDay(data.from, -shownDays)}T23:59:59+08:00`)
  const valuesOf = (key: MetricKey, which: 'cur' | 'prev') =>
    series.map((s) => {
      // 還沒到的時段、以及沒有人來的時段的平均停留，都沒有數字可畫
      if (s.future || (key === 'stay' && !s[which]?.visits)) return null
      return metrics[key].of(s[which] ?? zero)
    })
  const pick = (f: (s: Slot) => number) => series.map((s) => (s.future ? null : f(s.cur ?? zero)))

  const m = metrics[metric]
  const prevName = shownDays === 1 ? '前一天' : `前 ${shownDays} 天`
  const seriesTable = (cols: { label: string; values: (number | null)[]; format?: (n: number) => string }[]): Table => ({
    head: [r?.hourly ? '時間' : '日期', ...cols.map((c) => c.label)],
    rows: longLabels.map((l, i) => [l, ...cols.map((c) => (c.values[i] === null ? '—' : (c.format ?? num)(c.values[i]!)))]),
  })
  const mainSeries = [
    { key: 'cur', label: '這段期間', color: ACCENT, values: valuesOf(metric, 'cur') },
    ...(comparable ? [{ key: 'prev', label: prevName, color: GHOST, values: valuesOf(metric, 'prev'), ghost: true }] : []),
  ]
  const byAudience = [
    { key: 'staff', label: audienceLabel.staff, color: ACCENT, values: pick((s) => s.staff) },
    { key: 'guest', label: audienceLabel.guest, color: ORANGE, values: pick((s) => s.guest) },
    { key: 'visitor', label: audienceLabel.visitor, color: TEAL, values: pick((s) => s.visitor) },
  ]
  const byFresh = [
    { key: 'back', label: '回訪', color: ACCENT, values: pick((s) => s.visitors - s.fresh) },
    { key: 'fresh', label: '第一次來', color: ORANGE, values: pick((s) => s.fresh) },
  ]

  const heat = useMemo(() => new Map((r?.heat ?? []).map((h) => [`${h.dow}-${h.hour}`, h.visits])), [r])
  const nameOf = (id: string) => members.find((p) => p.id === id)?.display_name ?? '未命名'
  const visitsTotal = r?.totals?.visits ?? 0
  const share = (n: number) => (visitsTotal ? `${Math.round((n / visitsTotal) * 100)}%` : '')

  const exportCsv = () => {
    if (!r || !data) return
    const file = (name: string) => `夜城${name}_${data.from}_${data.to}`
    if (tab === 'pages')
      return downloadCsv(file('頁面互動'), [
        ['頁面', '瀏覽', '前一期瀏覽', '人數', '點擊', '總停留秒數'],
        ...r.pages.map((p) => [pageLabel(p.path), p.views, p.prev_views, p.visitors, p.clicks, p.seconds]),
      ])
    if (tab === 'members')
      return downloadCsv(file('成員流量'), [
        ['成員', '造訪', '登入', '瀏覽', '點擊', '總停留秒數', '最後上線'],
        ...r.people.map((p) => [nameOf(p.user_id), p.visits, p.logins, p.views, p.clicks, p.seconds, new Date(p.last_at).toLocaleString('zh-TW', { hour12: false })]),
      ])
    downloadCsv(file('流量趨勢'), [
      [r.hourly ? '時間' : '日期', '訪客人數', '造訪', '瀏覽', '點擊', '登入', '總停留秒數', '夥伴與管理員', '一般成員', '訪客', '第一次來'],
      ...r.series.filter((s) => !s.future).map((s) => {
        const c = s.cur ?? zero
        return [r.hourly ? s.at.replace('T', ' ') : s.at.slice(0, 10), c.visitors, c.visits, c.views, c.clicks, c.logins, c.seconds, c.staff, c.guest, c.visitor, c.fresh]
      }),
    ])
  }

  return (
    <section className="page insights">
      <div className="page-head">
        <div>
          <h1>數據洞察</h1>
          <p className="muted page-sub">誰來過網站、看了什麼、待了多久。只有管理員看得到。</p>
        </div>
        {r && (
          <span className="ins-live" title="最近 3 分鐘內有動作的人">
            <i /> 目前 {num(r.active_now)} 人在站上
          </span>
        )}
      </div>

      <div className="ins-tabs" role="tablist">
        {(Object.keys(tabs) as Tab[]).map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setParams(k === 'overview' ? {} : { tab: k }, { replace: true })}>
            {tabs[k]}
          </button>
        ))}
      </div>

      <div className="toolbar">
        <div className="seg">
          {presets.map((p) => (
            <button
              key={p.days}
              className={isPreset(p.days) ? 'on' : ''}
              aria-pressed={isPreset(p.days)}
              onClick={() => {
                setCustom(false)
                setRange({ from: shiftDay(taipeiToday(), 1 - p.days), to: taipeiToday() })
              }}
            >
              {p.label}
            </button>
          ))}
          <button className={custom ? 'on' : ''} aria-pressed={custom} onClick={() => setCustom(true)}>
            自訂
          </button>
        </div>
        {custom && (
          <span className="ins-dates">
            <input type="date" value={range.from} max={taipeiToday()} onChange={(e) => setDate('from', e.target.value)} aria-label="開始日期" />
            <span className="muted">到</span>
            <input type="date" value={range.to} max={taipeiToday()} onChange={(e) => setDate('to', e.target.value)} aria-label="結束日期" />
          </span>
        )}
        {tab !== 'discord' && <select value={audience} onChange={(e) => setAudience(e.target.value as Audience)} aria-label="對象">
          {(Object.keys(audienceLabel) as Audience[]).map((k) => (
            <option key={k} value={k}>{audienceLabel[k]}</option>
          ))}
        </select>}
        {tab !== 'discord' && <button className="ghost small ins-export" onClick={exportCsv} disabled={!r?.totals}>
          <Download size={14} /> 匯出 CSV
        </button>}
      </div>

      {tab === 'discord' && <DiscordTab from={range.from} to={range.to} />}

      {tab !== 'discord' && error && (
        <div className="empty-state">
          <ChartColumn size={26} />
          <p>{error}</p>
        </div>
      )}
      {tab !== 'discord' && !error && !r && <div className="skeleton" style={{ height: 420 }} />}
      {tab !== 'discord' && !error && r && !r.totals && (
        <div className="empty-state">
          <ChartColumn size={26} />
          <p>{r.since ? '這段期間沒有符合條件的造訪。' : '已經開始記錄，有人打開網站後就會出現數據。'}</p>
        </div>
      )}

      {tab !== 'discord' && !error && r?.totals && (
        <div className={`ins-body ${busy ? 'busy' : ''}`}>
          {tab === 'overview' && (
            <>
              <div className="ins-kpis">
                {metricKeys.map((k) => {
                  const now = metrics[k].of(r.totals!)
                  const before = r.prev ? metrics[k].of(r.prev) : 0
                  const diff = comparable && before > 0 ? Math.round(((now - before) / before) * 100) : null
                  return (
                    <button key={k} className={`ins-kpi ${metric === k ? 'on' : ''}`} aria-pressed={metric === k} title={metrics[k].hint} onClick={() => setMetric(k)}>
                      <small>{metrics[k].label}</small>
                      <strong>{metrics[k].format(now)}</strong>
                      <span className={diff === null || diff === 0 ? 'muted' : diff > 0 ? 'pos' : 'neg'}>
                        {diff === null ? '尚無前期可比' : diff === 0 ? '和前期持平' : (
                          <>
                            {diff > 0 ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
                            {num(Math.abs(diff))}%<em>比{prevName}</em>
                          </>
                        )}
                      </span>
                      <Spark values={valuesOf(k, 'cur')} />
                    </button>
                  )
                })}
              </div>
              <ChartPanel
                title={m.label}
                sub={m.hint}
                table={seriesTable(mainSeries.map((s) => ({ ...s, format: m.format })))}
                legend={mainSeries.length > 1 && <Legend items={mainSeries.map((s) => ({ ...s, line: true }))} />}
              >
                <TrendChart kind="line" name={m.label} labels={labels} longLabels={longLabels} series={mainSeries} format={m.format} time={metric === 'stay'} />
              </ChartPanel>
              <div className="ins-cols">
                <ChartPanel
                  title="熱門頁面"
                  sub="依瀏覽次數"
                  table={{ head: ['頁面', '瀏覽', '人數'], rows: r.pages.map((p) => [pageLabel(p.path), num(p.views), num(p.visitors)]) }}
                >
                  <Bars format={num} rows={r.pages.slice(0, 8).map((p) => ({ key: p.path, label: pageLabel(p.path), value: p.views, title: `${num(p.visitors)} 人看過` }))} />
                </ChartPanel>
                <ChartPanel
                  title="大家什麼時候上線"
                  sub="每個時段的造訪次數，台灣時間"
                  table={{
                    head: ['時段', '造訪'],
                    rows: [...r.heat].sort((a, b) => b.visits - a.visits).map((h) => [`${weekdays[h.dow - 1]} ${String(h.hour).padStart(2, '0')}:00`, num(h.visits)]),
                  }}
                >
                  <Heatmap days={weekdays} unit="次造訪" value={(d, h) => heat.get(`${d}-${h}`) ?? 0} />
                </ChartPanel>
              </div>
            </>
          )}

          {tab === 'pages' && <PagesTable rows={r.pages} comparable={comparable} prevName={prevName} />}

          {tab === 'audience' && (
            <>
              <ChartPanel title="訪客身份" sub="每天不重複的人數" table={seriesTable(byAudience)} legend={<Legend items={byAudience} />}>
                <TrendChart kind="stack" name="訪客身份" labels={labels} longLabels={longLabels} series={byAudience} format={num} />
              </ChartPanel>
              <ChartPanel
                title="第一次來與回訪"
                sub={`這段期間有 ${num(r.totals.fresh)} 人第一次來，占 ${Math.round((r.totals.fresh / Math.max(1, r.totals.visitors)) * 100)}%。流量紀錄開始之前來過的人，也會算成第一次`}
                table={seriesTable(byFresh)}
                legend={<Legend items={byFresh} />}
              >
                <TrendChart kind="stack" name="第一次來與回訪" labels={labels} longLabels={longLabels} series={byFresh} format={num} height={220} />
              </ChartPanel>
              <div className="ins-cols">
                <ChartPanel title="使用裝置" sub="依造訪次數">
                  <Bars format={num} rows={r.devices.map((d) => ({ key: d.name, label: deviceLabel[d.name] ?? d.name, value: d.visits, note: share(d.visits) }))} />
                </ChartPanel>
                <ChartPanel title="從哪裡來" sub="Discord、LINE 等 App 裡的連結多半會算在直接開啟">
                  <Bars format={num} rows={r.sources.map((d) => ({ key: d.name ?? '-', label: d.name ?? '直接開啟', value: d.visits, note: share(d.visits) }))} />
                </ChartPanel>
              </div>
            </>
          )}

          {tab === 'members' && <PeopleTable rows={r.people} members={members} />}

          <p className="muted ins-foot">
            從 {new Date(r.since!).toLocaleDateString('zh-TW')} 開始記錄，保留一年，目前占用 {(r.bytes / 1048576).toFixed(1)} MB（免費方案資料庫上限 500 MB）。每分鐘自動更新，今天的數字還在累積。
          </p>
        </div>
      )}
    </section>
  )
}

function PagesTable({ rows, comparable, prevName }: { rows: PageRow[]; comparable: boolean; prevName: string }) {
  const full = useMemo(() => rows.map((p) => ({ ...p, avg: p.views ? p.seconds / p.views : 0 })), [rows])
  const { sorted, th } = useSort(full, 'views')
  return (
    <>
      <p className="muted small-text">{stayNote}</p>
      <div className="table-panel ins-table-wrap tall">
        <table>
          <thead>
            <tr>
              <th>頁面</th>
              {th('views', '瀏覽')}
              {th('visitors', '人數')}
              {th('clicks', '點擊')}
              {th('avg', '平均停留')}
              {th('seconds', '總停留')}
            </tr>
          </thead>
          <tbody>
            {sorted.map((p) => {
              const diff = comparable && p.prev_views ? Math.round(((p.views - p.prev_views) / p.prev_views) * 100) : null
              return (
                <tr key={p.path}>
                  <td>{pageLabel(p.path)}</td>
                  <td className="num">
                    {num(p.views)}
                    {!!diff && <small className={diff > 0 ? 'pos' : 'neg'} title={`${prevName}是 ${num(p.prev_views)} 次`}> {diff > 0 ? '↑' : '↓'}{num(Math.abs(diff))}%</small>}
                  </td>
                  <td className="num">{num(p.visitors)}</td>
                  <td className="num">{num(p.clicks)}</td>
                  <td className="num">{duration(p.avg)}</td>
                  <td className="num">{duration(p.seconds)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}

function PeopleTable({ rows, members }: { rows: PersonRow[]; members: ReturnType<typeof useMembers> }) {
  const { sorted, th } = useSort(rows, 'seconds')
  if (!rows.length) return <div className="empty-state"><p>這段期間沒有登入的成員來過。</p></div>
  return (
    <>
      <p className="muted small-text">{stayNote}</p>
      <div className="table-panel ins-table-wrap tall">
        <table>
          <thead>
            <tr>
              <th>成員</th>
              {th('logins', '登入')}
              {th('visits', '造訪')}
              {th('views', '瀏覽')}
              {th('clicks', '點擊')}
              {th('seconds', '總停留')}
              {th('last_at', '最後上線')}
            </tr>
          </thead>
          <tbody>
            {sorted.map((p) => {
              const who = members.find((x) => x.id === p.user_id)
              return (
                <tr key={p.user_id}>
                  <td>
                    <span className="who">
                      <Avatar profile={who} size={26} />
                      <span>{who?.display_name ?? '未命名'}</span>
                    </span>
                  </td>
                  <td className="num">{num(p.logins)}</td>
                  <td className="num">{num(p.visits)}</td>
                  <td className="num">{num(p.views)}</td>
                  <td className="num">{num(p.clicks)}</td>
                  <td className="num">{duration(p.seconds)}</td>
                  <td className="num">{formatDateTime(p.last_at)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}
