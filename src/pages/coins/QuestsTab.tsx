import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Check, ClipboardList, Flame, Gift, Ticket, Vote } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { coinText } from '../../lib/coins'
import { useUI } from '../../lib/ui'
import { useQuests, type QuestReward, type QuestStatus, type QuestTask } from '../../lib/shop'

const taskIcons: Record<QuestTask, ReactNode> = {
  survey: <ClipboardList size={16} />,
  poll: <Vote size={16} />,
  event: <Ticket size={16} />,
  sausage: <span aria-hidden>🌭</span>,
}
const taskLabels: Record<QuestTask, string> = { survey: '填問卷', poll: '參加投票', event: '參加活動', sausage: '每日任務' }

export default function QuestsTab() {
  const { status: q, error, setStatus } = useQuests()
  const { toast } = useUI()
  const [busy, setBusy] = useState(false)

  if (error) return <p className="error">任務還沒啟用：{error}（請先執行 0039 的 SQL）</p>
  if (!q) return <div className="skeleton" style={{ height: 320 }} />
  const s = q.settings

  const checkin = async () => {
    setBusy(true)
    const { data, error } = await supabase.rpc('coin_checkin')
    setBusy(false)
    if (error) return toast(error.message, 'error')
    const next = data as QuestStatus
    setStatus(next)
    toast(`簽到完成，今天是連續第 ${next.streak} 天`)
  }

  const claim = async (list: QuestReward[]) => {
    setBusy(true)
    let sum = 0
    let failed: string | null = null
    for (const r of list) {
      const { data, error } = await supabase.rpc('quest_claim', { p_task: r.task, p_ref: r.ref })
      if (error) {
        failed = error.message
        break
      }
      sum += r.amount
      setStatus(data as QuestStatus)
    }
    setBusy(false)
    if (sum) toast(`領到 ${coinText(sum)} 夜幣`)
    if (failed) toast(failed, 'error')
  }

  // 這一輪 7 天：今天還沒簽到時，把今天算成下一格
  const day = q.checked ? q.streak : q.streak + 1
  const start = Math.floor((day - 1) / 7) * 7

  return (
    <div className="quest-grid">
      <div className="panel">
        <div className="panel-head">
          <h3>每日簽到</h3>
          {q.streak > 0 && (
            <span className="chip">
              <Flame size={13} /> 連續 {q.streak} 天
            </span>
          )}
        </div>
        <ol className="checkin-days">
          {Array.from({ length: 7 }, (_, i) => {
            const n = start + i + 1
            const done = n <= q.streak
            const amount = s.checkin + (i === 6 ? s.streak_bonus : 0)
            return (
              <li key={n} className={`${done ? 'done' : ''} ${n === day ? 'today' : ''}`}>
                <small>{n === day ? '今天' : `第 ${n} 天`}</small>
                {done ? <Check size={18} aria-label="已簽到" /> : i === 6 ? <Gift size={18} aria-hidden /> : <span>·</span>}
                <strong>+{amount}</strong>
              </li>
            )
          })}
        </ol>
        <button className="checkin-btn" onClick={() => void checkin()} disabled={q.checked || busy}>
          {q.checked ? '今天已經簽到了' : '簽到'}
        </button>
        <p className="muted small-text">中斷一天就從第 1 天重新開始，換日時間是台北時間午夜 12 點。</p>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h3>可以領取</h3>
          {q.rewards.length > 1 && (
            <button className="small" disabled={busy} onClick={() => void claim(q.rewards)}>
              全部領取
            </button>
          )}
        </div>
        <div className="quest-cap">
          <div className="quest-bar" role="img" aria-label={`今天已領 ${q.earned}，上限 ${s.daily_cap}`}>
            <i style={{ width: `${Math.min(100, (q.earned / s.daily_cap) * 100)}%` }} />
          </div>
          <small className="muted">
            今天已領 {coinText(q.earned)} / {coinText(s.daily_cap)}
          </small>
        </div>
        {q.rewards.length ? (
          <ul className="task-list">
            {q.rewards.map((r) => (
              <li key={`${r.task}-${r.ref}`}>
                <span className="quest-icon">{taskIcons[r.task]}</span>
                <div className="coin-entry">
                  <span>{r.title}</span>
                  <small className="muted">{taskLabels[r.task]}</small>
                </div>
                <button className="small" disabled={busy} onClick={() => void claim([r])}>
                  領 {coinText(r.amount)}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="empty-state small">目前沒有可以領的獎勵，做做下面的任務吧</div>
        )}
      </div>

      <div className="panel quest-ways">
        <h3>怎麼賺夜幣</h3>
        <ul className="task-list">
          {s.survey > 0 && (
            <Way icon={taskIcons.survey} title="填問卷" amount={`每份 +${s.survey}`} to="/surveys" go="去填問卷">
              {q.surveys_todo ? `還有 ${q.surveys_todo} 份沒填` : '目前的問卷都填完了'}
            </Way>
          )}
          {s.poll > 0 && (
            <Way icon={taskIcons.poll} title="參加投票" amount={`每次 +${s.poll}`} to="/polls" go="去投票">
              {q.polls_todo ? `還有 ${q.polls_todo} 個沒投` : '目前的投票都投完了'}
            </Way>
          )}
          {s.event > 0 && (
            <Way icon={taskIcons.event} title="參加夜城活動" amount={`每場 +${s.event}`} to="/site" go="看近期活動">
              用和 Discord 帳號一樣的 Email 報名，現場報到後就能領
            </Way>
          )}
          {s.sausage > 0 && (
            <Way
              icon={taskIcons.sausage}
              title={`在街道吃 ${s.sausage_goal} 根香腸`}
              amount={`每天 +${s.sausage}`}
              to="/street"
              go="去街道"
            >
              {q.sausages === null
                ? '今天簽到後開始計算'
                : q.sausage_claimed
                  ? '今天已經領過了'
                  : `今天吃了 ${Math.min(q.sausages, s.sausage_goal)} / ${s.sausage_goal} 根`}
            </Way>
          )}
        </ul>
        <p className="muted small-text">問卷、投票和活動的獎勵保留 30 天，超過今天的上限可以明天再領。</p>
      </div>
    </div>
  )
}

function Way({
  icon,
  title,
  amount,
  to,
  go,
  children,
}: {
  icon: ReactNode
  title: string
  amount: string
  to: string
  go: string
  children: ReactNode
}) {
  return (
    <li>
      <span className="quest-icon">{icon}</span>
      <div className="coin-entry">
        <span>
          {title} <b className="coin-text">{amount}</b>
        </span>
        <small className="muted">{children}</small>
      </div>
      <Link to={to} className="link">
        {go}
      </Link>
    </li>
  )
}
