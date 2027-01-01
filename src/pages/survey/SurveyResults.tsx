import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Download, Filter, Pencil, Star, Trash2, X } from 'lucide-react'
import { supabase, type Profile } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthProvider'
import { useRealtime } from '../../lib/realtime'
import { useUI } from '../../lib/ui'
import { plainText } from '../../lib/markdown'
import MentionText from '../../components/MentionText'
import StoredImg from '../../components/StoredImg'
import {
  categoriesOf,
  categoryLevels,
  chiSquare,
  isCategorical,
  isChoice,
  isNumeric,
  nps,
  numStats,
  questionTitle,
  responsesCsv,
  statusLabel,
  topTerms,
  typeLabel,
  type Question,
  type Survey,
  type SurveyResponse,
} from '../../lib/surveys'

type Tab = 'summary' | 'cross' | 'responses'
interface Cond {
  qid: string
  value: string
}

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : 0)
const fmt1 = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ''))
const fmtDur = (s: number) => (s < 60 ? `${Math.round(s)} 秒` : `${Math.floor(s / 60)} 分 ${Math.round(s % 60)} 秒`)

/** 問卷結果與分析 */
export default function SurveyResults() {
  const { id = '' } = useParams()
  const { profile } = useAuth()
  const { toast, confirm } = useUI()
  const [survey, setSurvey] = useState<Survey | null>(null)
  const [rows, setRows] = useState<SurveyResponse[]>([])
  const [people, setPeople] = useState<Profile[]>([])
  const [tab, setTab] = useState<Tab>('summary')
  const [conds, setConds] = useState<Cond[]>([])

  const load = useCallback(async () => {
    const [s, r, p] = await Promise.all([
      supabase.from('surveys').select('*').eq('id', id).maybeSingle(),
      supabase.from('survey_responses').select('*').eq('survey_id', id).order('created_at'),
      supabase.from('profiles').select('id,display_name,avatar_url,role,created_at'),
    ])
    if (s.error) toast(s.error.message, 'error')
    setSurvey(s.data as Survey)
    setRows((r.data as SurveyResponse[]) ?? [])
    setPeople((p.data as Profile[]) ?? [])
  }, [id, toast])
  useEffect(() => {
    void load()
  }, [load])
  useRealtime('survey_responses', load)

  const qs = useMemo(() => (survey?.questions ?? []).filter((q) => q.type !== 'section'), [survey])
  const qOf = useCallback((qid: string) => qs.find((q) => q.id === qid), [qs])

  const filtered = useMemo(
    () =>
      rows.filter((r) =>
        conds.every((c) => {
          const q = qOf(c.qid)
          return q ? categoriesOf(q, r.answers[c.qid]).includes(c.value) : true
        }),
      ),
    [rows, conds, qOf],
  )

  if (!survey) return <div className="skeleton" style={{ height: 320 }} />

  const nameOf = (uid: string | null) => people.find((p) => p.id === uid)?.display_name ?? '訪客'
  const addCond = (qid: string, value: string) => {
    setConds((cs) => [...cs.filter((c) => c.qid !== qid), { qid, value }])
    toast('已加上篩選條件，所有統計只算符合的回覆')
  }

  const exportCsv = () => {
    const blob = new Blob([responsesCsv(survey, filtered, nameOf)], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${survey.title}_回覆${conds.length ? '（已篩選）' : ''}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const removeResponse = async (r: SurveyResponse) => {
    const ok = await confirm({ title: '刪除這份回覆？', body: '刪除後無法復原。', danger: true, okLabel: '刪除' })
    if (!ok) return
    const { error } = await supabase.from('survey_responses').delete().eq('id', r.id)
    if (error) return toast(error.message, 'error')
    toast('已刪除')
    void load()
  }

  const durations = filtered.map((r) => r.duration_sec).filter((x): x is number => x != null)
  const dur = numStats(durations)
  const st = statusLabel[survey.status]

  return (
    <div className="survey-results">
      <div className="page-head">
        <div>
          <div className="row-left wrap">
            <Link to="/surveys" className="icon-btn" aria-label="回到問卷列表">
              <ArrowLeft size={18} />
            </Link>
            <h1>{survey.title}</h1>
            <span className={`tag ${st.tone}`}>{st.label}</span>
          </div>
        </div>
        <div className="row-left wrap">
          <Link className="button-like ghost small" to={`/surveys/${survey.id}`}>
            <Pencil size={14} /> 編輯問卷
          </Link>
          <button className="ghost small" onClick={exportCsv} disabled={!filtered.length}>
            <Download size={14} /> 匯出 CSV
          </button>
        </div>
      </div>

      <div className="stats">
        <div className="stat">
          <small>回覆數</small>
          <strong>{filtered.length}</strong>
          <span className="muted">{conds.length ? `全部 ${rows.length} 份中符合篩選的` : '份'}</span>
        </div>
        <div className="stat">
          <small>填答時間（中位數）</small>
          <strong>{dur ? fmtDur(dur.median) : '—'}</strong>
          <span className="muted">{dur ? `最快 ${fmtDur(dur.min)}・最慢 ${fmtDur(dur.max)}` : '尚無資料'}</span>
        </div>
        <div className="stat">
          <small>最近一份</small>
          <strong className="stat-small">
            {filtered.length
              ? new Date(filtered[filtered.length - 1].created_at).toLocaleString('zh-TW', {
                  month: 'numeric',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                  hour12: false,
                })
              : '—'}
          </strong>
          <Timeline rows={filtered} />
        </div>
      </div>

      {conds.length > 0 && (
        <div className="filter-bar">
          <Filter size={15} className="muted" />
          {conds.map((c) => (
            <span key={c.qid} className="filter-chip">
              {plainText(qOf(c.qid)?.title)}：{c.value}
              <button aria-label="移除篩選" onClick={() => setConds((cs) => cs.filter((x) => x.qid !== c.qid))}>
                <X size={13} />
              </button>
            </span>
          ))}
          <button className="ghost small" onClick={() => setConds([])}>
            清除篩選
          </button>
        </div>
      )}

      <div className="tabs" role="tablist">
        {(
          [
            ['summary', '摘要'],
            ['cross', '交叉分析'],
            ['responses', `個別回覆 ${filtered.length}`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            className={tab === k ? 'on' : ''}
            onClick={() => setTab(k)}
          >
            {label}
          </button>
        ))}
      </div>

      {rows.length === 0 && (
        <div className="empty-state">
          <strong>還沒有回覆</strong>
          <span>
            {survey.status === 'draft' ? '發布問卷後，把連結分享出去。' : '把填答連結分享到 Discord 或報名者的 Email。'}
          </span>
        </div>
      )}

      {rows.length > 0 && tab === 'summary' && (
        <div className="q-results">
          {qs.map((q, i) => (
            <QuestionSummary key={q.id} q={q} no={i + 1} rows={filtered} onPick={(v) => addCond(q.id, v)} />
          ))}
        </div>
      )}

      {rows.length > 0 && tab === 'cross' && <CrossTab qs={qs} rows={filtered} />}

      {rows.length > 0 && tab === 'responses' && (
        <div className="response-list">
          {[...filtered].reverse().map((r, i) => (
            <article key={r.id} className="panel response-card">
              <header>
                <strong>#{filtered.length - i}</strong>
                <span className="muted small-text">
                  {survey.anonymous ? '匿名' : nameOf(r.respondent_id)}・
                  {new Date(r.created_at).toLocaleString('zh-TW', { hour12: false })}
                  {r.duration_sec != null && `・${fmtDur(r.duration_sec)}`}
                </span>
                <span style={{ flex: 1 }} />
                {profile?.role === 'admin' && (
                  <button className="icon-btn" aria-label="刪除回覆" onClick={() => removeResponse(r)}>
                    <Trash2 size={15} />
                  </button>
                )}
              </header>
              <dl className="kv">
                {qs.map((q) => {
                  const a = r.answers[q.id]
                  return (
                    <div key={q.id} className="kv-pair">
                      <dt>{questionTitle(q)}</dt>
                      <dd className="pre">
                        {a === undefined ? (
                          <span className="muted">—</span>
                        ) : Array.isArray(a) ? (
                          a.join('、')
                        ) : (
                          String(a)
                        )}
                      </dd>
                    </div>
                  )
                })}
              </dl>
            </article>
          ))}
        </div>
      )}
    </div>
  )
}

/** 每天的回覆數（小長條） */
function Timeline({ rows }: { rows: SurveyResponse[] }) {
  const days = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of rows) {
      const d = new Date(r.created_at).toLocaleDateString('sv-SE')
      m.set(d, (m.get(d) ?? 0) + 1)
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-30)
  }, [rows])
  if (days.length < 2) return <span className="muted">回覆趨勢會顯示在這裡</span>
  const max = Math.max(...days.map(([, n]) => n))
  return (
    <div className="spark" aria-label="每日回覆數">
      {days.map(([d, n]) => (
        <span key={d} title={`${d.slice(5).replace('-', '/')}：${n} 份`} style={{ height: `${(n / max) * 100}%` }} />
      ))}
    </div>
  )
}

/** 橫條圖一列 */
function Bar({
  label,
  n,
  total,
  max,
  onClick,
  highlight,
}: {
  label: string
  n: number
  total: number
  max: number
  onClick?: () => void
  highlight?: boolean
}) {
  return (
    <div
      className={`hbar ${onClick ? 'clickable' : ''}`}
      onClick={onClick}
      title={onClick ? '點一下只看選這個的人' : undefined}
    >
      <span className="hbar-label">{label}</span>
      <span className="hbar-track">
        <span className={`hbar-fill ${highlight ? 'hi' : ''}`} style={{ width: `${max ? (n / max) * 100 : 0}%` }} />
      </span>
      <span className="hbar-val">
        {n} <small className="muted">（{pct(n, total)}%）</small>
      </span>
    </div>
  )
}

function QuestionSummary({
  q,
  no,
  rows,
  onPick,
}: {
  q: Question
  no: number
  rows: SurveyResponse[]
  onPick: (v: string) => void
}) {
  const answered = rows.filter((r) => {
    const a = r.answers[q.id]
    return a !== undefined && a !== '' && !(Array.isArray(a) && !a.length)
  })
  const head = (
    <header className="q-result-head">
      <span className="q-no">Q{no}</span>
      <div>
        <h3>
          <MentionText inline text={q.title || '（未命名題目）'} />
        </h3>
        {q.image && <StoredImg path={q.image} className="q-result-img" />}
        <small className="muted">
          {typeLabel(q.type)}・{answered.length} 人回答
          {rows.length > answered.length && `・${rows.length - answered.length} 人略過`}
        </small>
      </div>
    </header>
  )

  if (isCategorical(q)) {
    const levels = categoryLevels(q)
    const counts = new Map(levels.map((l) => [l, 0]))
    for (const r of answered) for (const c of categoriesOf(q, r.answers[q.id])) counts.set(c, (counts.get(c) ?? 0) + 1)
    const max = Math.max(0, ...counts.values())
    const nums = isNumeric(q.type) ? answered.map((r) => Number(r.answers[q.id])) : []
    const stats = nums.length ? numStats(nums) : null
    const npsRes = q.type === 'nps' ? nps(nums) : null
    const others = isChoice(q.type)
      ? answered
          .flatMap((r) => {
            const a = r.answers[q.id]
            return Array.isArray(a) ? a : [String(a)]
          })
          .filter((x) => x.startsWith('其他：'))
          .map((x) => x.slice(3))
      : []
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]
    return (
      <section className="panel q-result">
        {head}
        {npsRes && (
          <div className="nps-box">
            <div>
              <small className="muted">NPS</small>
              <strong className={npsRes.score >= 30 ? 'pos' : npsRes.score < 0 ? 'neg' : ''}>{npsRes.score}</strong>
            </div>
            <div className="nps-split" aria-label="推薦者、被動者、批評者比例">
              <span className="nps-pro" style={{ flex: npsRes.promoters }} title={`推薦者 ${npsRes.promoters}`} />
              <span className="nps-pas" style={{ flex: npsRes.passives }} title={`被動者 ${npsRes.passives}`} />
              <span className="nps-det" style={{ flex: npsRes.detractors }} title={`批評者 ${npsRes.detractors}`} />
            </div>
            <small className="muted">
              推薦者（9–10）{pct(npsRes.promoters, npsRes.n)}%・被動者（7–8）{pct(npsRes.passives, npsRes.n)}
              %・批評者（0–6）
              {pct(npsRes.detractors, npsRes.n)}%
            </small>
          </div>
        )}
        {stats && (
          <div className="num-stats">
            <span>
              平均 <strong>{fmt1(stats.mean)}</strong>
              {q.type === 'rating' && <Star size={13} className="star-inline" />}
            </span>
            <span>
              中位數 <strong>{fmt1(stats.median)}</strong>
            </span>
            <span>
              標準差 <strong>{fmt1(stats.sd)}</strong>
            </span>
            {q.type === 'scale' && (
              <span>
                前二高分 <strong>{pct(nums.filter((x) => x >= (q.max ?? 5) - 1).length, nums.length)}%</strong>
              </span>
            )}
          </div>
        )}
        <div className="hbars">
          {[...counts.entries()].map(([l, n]) => (
            <Bar
              key={l}
              label={q.type === 'rating' ? `${l} ★` : l}
              n={n}
              total={answered.length}
              max={max}
              highlight={top && top[0] === l && n > 0}
              onClick={n ? () => onPick(l) : undefined}
            />
          ))}
        </div>
        {q.type === 'multiple' && (
          <small className="muted">複選題：百分比＝選這項的人 ÷ 回答這題的人，加總會超過 100%。</small>
        )}
        {others.length > 0 && (
          <details className="other-list">
            <summary>「其他」的內容（{others.length}）</summary>
            <ul>
              {others.map((o, i) => (
                <li key={i}>{o}</li>
              ))}
            </ul>
          </details>
        )}
      </section>
    )
  }

  if (q.type === 'number') {
    const nums = answered.map((r) => Number(r.answers[q.id])).filter(Number.isFinite)
    const s = numStats(nums)
    const bins = histogram(nums)
    const max = Math.max(0, ...bins.map((b) => b.n))
    return (
      <section className="panel q-result">
        {head}
        {s && (
          <div className="num-stats">
            <span>
              平均 <strong>{fmt1(s.mean)}</strong>
            </span>
            <span>
              中位數 <strong>{fmt1(s.median)}</strong>
            </span>
            <span>
              最小～最大{' '}
              <strong>
                {fmt1(s.min)}～{fmt1(s.max)}
              </strong>
            </span>
            <span>
              四分位{' '}
              <strong>
                {fmt1(s.q1)}～{fmt1(s.q3)}
              </strong>
            </span>
          </div>
        )}
        <div className="hbars">
          {bins.map((b) => (
            <Bar key={b.label} label={b.label} n={b.n} total={nums.length} max={max} />
          ))}
        </div>
      </section>
    )
  }

  // 文字題
  const texts = answered.map((r) => String(r.answers[q.id]))
  const terms = q.type === 'long' || q.type === 'short' ? topTerms(texts, 24) : []
  const tmax = terms[0]?.[1] ?? 1
  return (
    <section className="panel q-result">
      {head}
      {terms.length > 0 && (
        <div className="term-cloud" aria-label="常見詞">
          {terms.map(([w, n]) => (
            <span
              key={w}
              style={{ fontSize: `${0.8 + (n / tmax) * 0.7}rem`, opacity: 0.55 + (n / tmax) * 0.45 }}
              title={`${n} 份回答提到`}
            >
              {w}
            </span>
          ))}
        </div>
      )}
      <TextList texts={texts} />
    </section>
  )
}

function TextList({ texts }: { texts: string[] }) {
  const [all, setAll] = useState(false)
  const [q, setQ] = useState('')
  const shown = texts
    .slice()
    .reverse()
    .filter((t) => !q || t.toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="text-answers">
      {texts.length > 8 && <input placeholder="搜尋回答…" value={q} onChange={(e) => setQ(e.target.value)} />}
      <ul>
        {(all ? shown : shown.slice(0, 8)).map((t, i) => (
          <li key={i}>
            <MentionText text={t} onTagClick={null} />
          </li>
        ))}
      </ul>
      {shown.length > 8 && !all && (
        <button className="ghost small" onClick={() => setAll(true)}>
          顯示全部 {shown.length} 則
        </button>
      )}
    </div>
  )
}

function histogram(nums: number[]) {
  if (!nums.length) return []
  const min = Math.min(...nums)
  const max = Math.max(...nums)
  if (min === max) return [{ label: fmt1(min), n: nums.length }]
  const k = Math.min(8, Math.max(3, Math.ceil(Math.log2(nums.length) + 1)))
  const raw = (max - min) / k
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw
  const start = Math.floor(min / step) * step
  const bins: { label: string; n: number }[] = []
  for (let lo = start; lo <= max; lo += step) {
    const hi = lo + step
    bins.push({
      label: `${fmt1(lo)}–${fmt1(hi)}`,
      n: nums.filter((x) => x >= lo && (x < hi || (hi > max && x <= hi))).length,
    })
  }
  return bins
}

/** 交叉分析：兩題類別題的交叉表＋卡方檢定；或數值題依類別分組平均 */
function CrossTab({ qs, rows }: { qs: Question[]; rows: SurveyResponse[] }) {
  const cats = qs.filter(isCategorical)
  const nums = qs.filter((q) => isNumeric(q.type))
  const [rowQ, setRowQ] = useState(cats[0]?.id ?? '')
  const [colQ, setColQ] = useState(cats[1]?.id ?? cats[0]?.id ?? '')
  const [numQ, setNumQ] = useState(nums[0]?.id ?? '')
  const [groupQ, setGroupQ] = useState(cats.find((c) => c.id !== nums[0]?.id)?.id ?? cats[0]?.id ?? '')
  const [mode, setMode] = useState<'row' | 'col' | 'n'>('row')

  if (cats.length < 1) return <div className="empty-state small">需要至少一題選擇題或評分題才能交叉分析。</div>

  const rq = cats.find((q) => q.id === rowQ)
  const cq = cats.find((q) => q.id === colQ)
  const table =
    rq && cq
      ? (() => {
          const rl = categoryLevels(rq)
          const cl = categoryLevels(cq)
          const m = rl.map(() => cl.map(() => 0))
          for (const r of rows) {
            const a = categoriesOf(rq, r.answers[rq.id])
            const b = categoriesOf(cq, r.answers[cq.id])
            for (const x of a)
              for (const y of b) {
                const i = rl.indexOf(x)
                const j = cl.indexOf(y)
                if (i >= 0 && j >= 0) m[i][j]++
              }
          }
          return { rl, cl, m }
        })()
      : null
  const multi = rq?.type === 'multiple' || cq?.type === 'multiple'
  const test = table && !multi && rq?.id !== cq?.id ? chiSquare(table.m) : null

  const nq = nums.find((q) => q.id === numQ)
  const gq = cats.find((q) => q.id === groupQ)
  const groups =
    nq && gq
      ? categoryLevels(gq).map((l) => {
          const vals = rows
            .filter((r) => categoriesOf(gq, r.answers[gq.id]).includes(l))
            .map((r) => Number(r.answers[nq.id]))
            .filter(Number.isFinite)
          return { l, s: numStats(vals) }
        })
      : []
  const gmax = Math.max(0, ...groups.map((g) => g.s?.mean ?? 0))

  return (
    <div className="cross">
      <section className="panel">
        <h3>交叉表</h3>
        <div className="row-left wrap cross-pick">
          <label>
            列
            <select value={rowQ} onChange={(e) => setRowQ(e.target.value)}>
              {cats.map((q) => (
                <option key={q.id} value={q.id}>
                  {questionTitle(q)}
                </option>
              ))}
            </select>
          </label>
          <span className="muted">×</span>
          <label>
            欄
            <select value={colQ} onChange={(e) => setColQ(e.target.value)}>
              {cats.map((q) => (
                <option key={q.id} value={q.id}>
                  {questionTitle(q)}
                </option>
              ))}
            </select>
          </label>
          <div className="seg">
            {(
              [
                ['row', '列百分比'],
                ['col', '欄百分比'],
                ['n', '人數'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>
                {l}
              </button>
            ))}
          </div>
        </div>
        {table && (
          <div className="table-panel">
            <table className="crosstab">
              <thead>
                <tr>
                  <th />
                  {table.cl.map((c) => (
                    <th key={c} className="num">
                      {c}
                    </th>
                  ))}
                  <th className="num">合計</th>
                </tr>
              </thead>
              <tbody>
                {table.rl.map((r, i) => {
                  const rowSum = table.m[i].reduce((s, x) => s + x, 0)
                  return (
                    <tr key={r}>
                      <th>{r}</th>
                      {table.m[i].map((n, j) => {
                        const colSum = table.m.reduce((s, row) => s + row[j], 0)
                        const share = mode === 'row' ? pct(n, rowSum) : mode === 'col' ? pct(n, colSum) : n
                        const heat = mode === 'n' ? (n ? n / Math.max(...table.m.flat()) : 0) : share / 100
                        return (
                          <td
                            key={j}
                            className="num"
                            style={{ background: `rgba(139, 123, 255, ${(heat * 0.45).toFixed(3)})` }}
                          >
                            {mode === 'n' ? n : `${share}%`}
                            {mode !== 'n' && <small className="muted"> {n}</small>}
                          </td>
                        )
                      })}
                      <td className="num muted">{rowSum}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        {test ? (
          <p className="small-text cross-test">
            卡方檢定：χ² = {test.chi.toFixed(2)}，自由度 {test.df}，p = {test.p < 0.001 ? '< 0.001' : test.p.toFixed(3)}
            ，Cramér's V = {test.v.toFixed(2)}。
            <br />
            {test.p < 0.05
              ? `兩題的回答「有關聯」（${test.v >= 0.5 ? '關聯強' : test.v >= 0.3 ? '關聯中等' : '關聯弱'}），不同「${plainText(rq?.title)}」的人在「${plainText(cq?.title)}」上的選擇明顯不同。`
              : '兩題的回答看不出明顯關聯（差異可能只是偶然）。'}
            {test.unreliable && <span className="warn"> 樣本數偏少，結果僅供參考。</span>}
          </p>
        ) : (
          multi && <p className="muted small-text">含複選題時只顯示交叉表，不做卡方檢定。</p>
        )}
      </section>

      {nums.length > 0 && (
        <section className="panel">
          <h3>分組平均</h3>
          <div className="row-left wrap cross-pick">
            <label>
              數值
              <select value={numQ} onChange={(e) => setNumQ(e.target.value)}>
                {nums.map((q) => (
                  <option key={q.id} value={q.id}>
                    {questionTitle(q)}
                  </option>
                ))}
              </select>
            </label>
            <span className="muted">依</span>
            <label>
              分組
              <select value={groupQ} onChange={(e) => setGroupQ(e.target.value)}>
                {cats.map((q) => (
                  <option key={q.id} value={q.id}>
                    {questionTitle(q)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="hbars">
            {groups.map(({ l, s }) => (
              <div key={l} className="hbar">
                <span className="hbar-label">{l}</span>
                <span className="hbar-track">
                  <span className="hbar-fill" style={{ width: `${s && gmax ? (s.mean / gmax) * 100 : 0}%` }} />
                </span>
                <span className="hbar-val">
                  {s ? fmt1(s.mean) : '—'} <small className="muted">（{s?.n ?? 0} 人）</small>
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
