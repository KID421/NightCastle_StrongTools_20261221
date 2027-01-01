import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Check, Copy, Plus, Printer, X } from 'lucide-react'
import { supabase, type Project } from '../../lib/supabase'
import {
  endedOn,
  findings,
  hasEnded,
  headline,
  leftovers,
  loadReport,
  percent,
  reportText,
  signed,
  summarize,
  type ReportData,
} from '../../lib/eventReport'
import { formatDateTime, shortDate, twd } from '../../lib/date'
import { projectDates } from '../../lib/projects'
import { useRealtime } from '../../lib/realtime'
import type { Survey, SurveyResponse } from '../../lib/surveys'
import { useUI } from '../../lib/ui'
import { Bars, TrendChart } from '../insights/charts'
import MentionText from '../../components/MentionText'

const count = (n: number) => n.toLocaleString('zh-TW')

/** 活動結算報告：報名、報到、收支、問卷，資料有變動就重新計算 */
export default function ReportTab({ project }: { project: Project }) {
  const { toast } = useUI()
  const [data, setData] = useState<ReportData | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setData(await loadReport(project.id))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : '讀取失敗')
    }
  }, [project.id])
  useEffect(() => {
    void load()
  }, [load])
  useRealtime('registrations', load)
  useRealtime('transactions', load)
  useRealtime('surveys', load)
  useRealtime('survey_responses', load)

  const s = useMemo(() => data && summarize(data), [data])
  const top = useMemo(() => data && headline(data), [data])

  if (error && !data) {
    return (
      <div className="empty-state">
        <strong>報告讀取失敗</strong>
        <span>{error}</span>
        <button className="ghost small" onClick={() => void load()}>
          重試
        </button>
      </div>
    )
  }
  if (!data || !s) return <div className="skeleton" style={{ height: 320 }} />

  const ended = hasEnded(project)
  const end = endedOn(project)
  const todo = leftovers(project, s)
  const people = s.arrived || s.registered

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(reportText(project, data, s))
      toast('已複製文字摘要，可以貼到 Discord 或 LINE')
    } catch {
      toast('瀏覽器不允許複製，請改用列印', 'error')
    }
  }

  return (
    <div className="report">
      <div className="report-head">
        <div>
          <h2>{ended ? '結算報告' : '結算報告（活動還沒結束）'}</h2>
          <p className="muted small-text">
            {ended
              ? `統計到 ${formatDateTime(data.at)}，之後有新的收支或問卷回覆會自動更新`
              : end
                ? '以下是目前的數字，活動結束後就是結算結果'
                : '活動還沒設定日期，設定後才會在結束隔天通知你'}
          </p>
        </div>
        <div className="row-left wrap no-print">
          <button className="ghost small" onClick={() => void copy()}>
            <Copy size={14} /> 複製文字摘要
          </button>
          <button className="ghost small" onClick={() => window.print()}>
            <Printer size={14} /> 列印／存 PDF
          </button>
        </div>
      </div>

      <div className="stats">
        <div className="stat">
          <small>報名</small>
          <strong>{count(s.registered)} 位</strong>
          <span className="muted">
            {[s.refunded && `${s.refunded} 位退費`, s.waitlist && `${s.waitlist} 位候補`].filter(Boolean).join('・') || '已付款與免費報名'}
          </span>
        </div>
        <div className="stat">
          <small>報到</small>
          <strong>{s.arrived ? `${percent(s.arrived, s.registered)}%` : '—'}</strong>
          <span className="muted">
            {s.arrived ? `${count(s.arrived)} 位到場，${count(s.registered - s.arrived)} 位沒報到` : '沒有報到紀錄'}
          </span>
        </div>
        <div className="stat">
          <small>淨額</small>
          <strong className={s.net < 0 ? 'neg' : 'pos'}>{signed(s.net)}</strong>
          <span className="muted">
            {s.refundPendingAmount
              ? `退費匯回後 ${signed(s.net - s.refundPendingAmount)}`
              : `收入 ${twd(s.income)}，支出 ${twd(s.expense)}`}
          </span>
        </div>
        <div className="stat">
          <small>問卷回覆</small>
          <strong>{count(s.answers)} 份</strong>
          <span className="muted ellipsis" title={top?.title}>
            {top ? `${top.value}・${top.title}` : data.surveys.length ? '還沒有評分題的回覆' : '還沒有連結問卷'}
          </span>
        </div>
      </div>

      <section className="panel">
        <h3>還沒收尾的事</h3>
        {todo.length === 0 ? (
          <p className="report-clear">
            <Check size={15} /> 退費、代墊、發票、器材和待辦都處理完了
          </p>
        ) : (
          <ul className="report-todo">
            {todo.map((t) => (
              <li key={t.key}>
                <span>{t.text}</span>
                <Link to={t.to} className="link no-print">
                  {t.action} <ArrowRight size={13} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel">
        <h3>報名與報到</h3>
        {s.registered === 0 ? (
          <p className="muted">這場活動沒有透過平台報名</p>
        ) : (
          <>
            <div className="ins-table-wrap tall">
              <table>
                <thead>
                  <tr>
                    <th>票種</th>
                    <th className="num">報名</th>
                    <th className="num">報到</th>
                    <th className="num">報到率</th>
                    <th className="num">票款</th>
                  </tr>
                </thead>
                <tbody>
                  {s.tickets.map((t) => (
                    <tr key={t.name}>
                      <td>{t.name}</td>
                      <td className="num">{count(t.sold)}</td>
                      <td className="num">{s.arrived ? count(t.arrived) : '—'}</td>
                      <td className="num">{s.arrived ? `${percent(t.arrived, t.sold)}%` : '—'}</td>
                      <td className="num">{t.amount ? twd(t.amount) : '免費'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {s.discounted > 0 && (
              <p className="muted small-text report-note">
                {s.discounted} 位使用折扣碼，共折抵 {twd(s.discountTotal)}
              </p>
            )}
            {s.daily.length > 1 && (
              <>
                <h4>每天報名人數</h4>
                <TrendChart
                  kind="stack"
                  name="每天報名人數"
                  height={190}
                  labels={s.daily.map((d) => shortDate(d.day))}
                  longLabels={s.daily.map((d) => shortDate(d.day))}
                  series={[{ key: 'n', label: '報名', color: 'var(--accent)', values: s.daily.map((d) => d.n) }]}
                  format={(n) => `${count(n)} 位`}
                />
              </>
            )}
          </>
        )}
      </section>

      <Money project={project} data={data} s={s} people={people} />
      <Surveys project={project} data={data} people={people} reload={load} />

      <p className="report-print-foot">
        {project.name}・{projectDates(project)}・夜城工具人平台
      </p>
    </div>
  )
}

function Money({ project, data, s, people }: { project: Project; data: ReportData; s: ReturnType<typeof summarize>; people: number }) {
  const budgetOf = new Map<string, number>()
  for (const l of data.lines) budgetOf.set(l.category, (budgetOf.get(l.category) ?? 0) + l.amount)
  return (
    <section className="panel">
      <div className="panel-head">
        <h3>收支</h3>
        <Link to={`/projects/${project.id}`} className="link no-print">
          看每一筆 <ArrowRight size={13} />
        </Link>
      </div>
      {data.txns.length === 0 ? (
        <p className="muted">這場活動還沒有收支紀錄</p>
      ) : (
        <>
          <div className="report-cols">
            <div>
              <h4>收入 {twd(s.income)}</h4>
              <Bars
                rows={s.incomeRows.map((r) => ({ key: r.category, label: r.category, value: r.amount }))}
                format={twd}
                empty="沒有收入"
              />
            </div>
            <div>
              <h4>支出 {twd(s.expense)}</h4>
              <Bars
                rows={s.expenseRows.map((r) => {
                  const budget = budgetOf.get(r.category)
                  const over = budget !== undefined && r.amount > budget
                  return {
                    key: r.category,
                    label: over ? `${r.category}（超出預算 ${twd(r.amount - budget)}）` : r.category,
                    value: r.amount,
                  }
                })}
                format={twd}
                empty="沒有支出"
              />
            </div>
          </div>
          <p className="muted small-text report-note">
            {[
              project.budget > 0 &&
                (s.expense > project.budget
                  ? `總預算 ${twd(project.budget)}，超支 ${twd(s.expense - project.budget)}`
                  : `總預算 ${twd(project.budget)}，用了 ${percent(s.expense, project.budget)}%`),
              people > 0 && s.expense > 0 && `平均每位${s.arrived ? '到場者' : '報名者'}成本 ${twd(Math.round(s.expense / people))}`,
            ]
              .filter(Boolean)
              .join('。')}
          </p>
        </>
      )}
    </section>
  )
}

function Surveys({ project, data, people, reload }: { project: Project; data: ReportData; people: number; reload: () => Promise<void> }) {
  const { toast } = useUI()
  const [free, setFree] = useState<Pick<Survey, 'id' | 'title'>[]>([])

  // 還沒連結到任何活動的問卷
  useEffect(() => {
    let alive = true
    void supabase
      .from('surveys')
      .select('id,title')
      .is('project_id', null)
      .neq('status', 'draft')
      .order('created_at', { ascending: false })
      .limit(100)
      .then(({ data: rows }) => alive && setFree((rows as Pick<Survey, 'id' | 'title'>[]) ?? []))
    return () => {
      alive = false
    }
  }, [data.surveys])

  const link = async (id: string, projectId: string | null) => {
    const { error } = await supabase.from('surveys').update({ project_id: projectId }).eq('id', id)
    if (error) return toast(error.message, 'error')
    toast(projectId ? '已加入這場活動的報告' : '已從報告移除，問卷和回覆都還在')
    void reload()
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <h3>問卷結果</h3>
        {free.length > 0 && (
          <label className="report-link no-print">
            <Plus size={14} />
            <select aria-label="加入這場活動的問卷" value="" onChange={(e) => void link(e.target.value, project.id)}>
              <option value="" disabled>
                加入問卷
              </option>
              {free.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {data.surveys.length === 0 && (
        <p className="muted">
          {free.length ? '從右上角選這場活動的問卷，結果就會整理到這裡' : '還沒有這場活動的問卷。發布問卷後，可以在這裡加進報告'}
        </p>
      )}
      {data.surveys.map((x) => (
        <SurveyBlock
          key={x.id}
          survey={x}
          rows={data.responses.filter((r) => r.survey_id === x.id)}
          people={people}
          onUnlink={() => void link(x.id, null)}
        />
      ))}
    </section>
  )
}

function SurveyBlock({ survey, rows, people, onUnlink }: { survey: Survey; rows: SurveyResponse[]; people: number; onUnlink: () => void }) {
  const items = useMemo(() => findings(survey, rows), [survey, rows])
  return (
    <div className="report-survey">
      <div className="report-survey-head">
        <div>
          <strong>{survey.title}</strong>
          <small className="muted">
            {count(rows.length)} 份回覆
            {people > 0 && rows.length > 0 && rows.length <= people && `，約為參加人數的 ${percent(rows.length, people)}%`}
          </small>
        </div>
        <span className="row-left no-print">
          <Link to={`/surveys/${survey.id}/results`} className="link">
            完整結果 <ArrowRight size={13} />
          </Link>
          <button className="icon-btn" title="從報告移除" aria-label={`把「${survey.title}」從報告移除`} onClick={onUnlink}>
            <X size={14} />
          </button>
        </span>
      </div>
      {rows.length === 0 && <p className="muted small-text">還沒有人填</p>}
      <dl className="report-findings">
        {items.map((f) => (
          <div key={f.id}>
            <dt>
              {f.title} <small className="muted">{f.answered} 人回答</small>
            </dt>
            <dd>
              {f.value && <strong>{f.value}</strong>}
              {f.top && (
                <Bars
                  rows={f.top.map((t) => ({ key: t.label, label: t.label, value: t.n, note: `${percent(t.n, f.answered)}%` }))}
                  format={(n) => `${n} 人`}
                />
              )}
              {f.quotes?.map((q, i) => <blockquote key={i}><MentionText text={q} onTagClick={null} /></blockquote>)}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}
