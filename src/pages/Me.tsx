import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  CheckSquare,
  ClipboardList,
  Clock,
  Coins,
  FolderKanban,
  LogOut,
  Package,
  RefreshCw,
  Vote,
  Wallet,
} from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { isStaff, supabase, type Project, type Todo, type Transaction } from '../lib/supabase'
import { coinText, useCoinBalance } from '../lib/coins'
import { useStreetLooks } from '../lib/streetLooks'
import { useStreetStats } from '../lib/streetStats'
import { dueState, duration, relativeDue, shortDate, twd } from '../lib/date'
import { roleLabel } from '../lib/members'
import Avatar from '../components/Avatar'
import BadgeWall from '../components/BadgeWall'
import CardSettings from '../components/CardSettings'
import CoinHistory from '../components/CoinHistory'

interface MyLoan {
  id: string
  due_on: string
  status: 'reserved' | 'out'
  equipment: { name: string } | null
}
interface Activity {
  votes: number
  surveys: number
}
interface Work {
  todos: Todo[]
  projects: Project[]
  loans: MyLoan[]
  owed: number
}

const longDate = (iso: string) => new Date(iso).toLocaleDateString('zh-TW', { dateStyle: 'long' })

/** 個人頁面：自己的帳號資訊、夜幣、參與紀錄；夥伴另外看得到手上的工作 */
export default function Me() {
  const { profile, session, signOut, nameSync, syncName } = useAuth()
  const [syncing, setSyncing] = useState(false)
  const { balance, error: coinError } = useCoinBalance(profile?.id)
  const street = useStreetStats(profile?.id)
  const { looks } = useStreetLooks()
  const title = looks.find((l) => l.user_id === profile?.id)?.title
  const [activity, setActivity] = useState<Activity | null>(null)
  const [work, setWork] = useState<Work | null>(null)
  const [error, setError] = useState<string | null>(null)
  const id = profile?.id
  const staff = isStaff(profile?.role)

  useEffect(() => {
    if (!id) return
    let alive = true
    void (async () => {
      const [v, s] = await Promise.all([
        supabase.from('poll_votes').select('poll_id', { count: 'exact', head: true }).eq('user_id', id),
        supabase.from('survey_respondents').select('survey_id', { count: 'exact', head: true }).eq('user_id', id),
      ])
      if (alive) setActivity({ votes: v.count ?? 0, surveys: s.count ?? 0 })
    })()
    if (staff)
      void (async () => {
        const [t, p, l, x] = await Promise.all([
          supabase
            .from('todos')
            .select('*')
            .contains('assignee_ids', [id])
            .neq('status', 'done')
            .order('due_date', { ascending: true, nullsFirst: false }),
          supabase
            .from('projects')
            .select('*')
            .contains('lead_ids', [id])
            .in('status', ['planning', 'active'])
            .order('starts_on', { ascending: true, nullsFirst: false }),
          supabase
            .from('equipment_loans')
            .select('id, due_on, status, equipment(name)')
            .eq('borrower_id', id)
            .in('status', ['reserved', 'out'])
            .order('due_on'),
          supabase.from('transactions').select('amount').eq('paid_by', id).is('reimbursement_id', null),
        ])
        if (!alive) return
        const err = t.error ?? p.error ?? l.error ?? x.error
        if (err) setError(err.message)
        setWork({
          todos: (t.data as Todo[]) ?? [],
          projects: (p.data as Project[]) ?? [],
          loans: (l.data as unknown as MyLoan[]) ?? [],
          owed: ((x.data as Pick<Transaction, 'amount'>[]) ?? []).reduce((a, r) => a + r.amount, 0),
        })
      })()
    return () => {
      alive = false
    }
  }, [id, staff])

  if (!profile) return null
  const synced = profile.guild_synced_at

  return (
    <section className="page">
      <div className="panel me-hero">
        <Avatar profile={profile} size={84} />
        <div className="me-hero-text">
          <h1>{profile.display_name ?? '未命名'}</h1>
          <div className="chips">
            {title && <span className="tag me-title">{title}</span>}
            <span className="tag">{roleLabel[profile.role]}</span>
            <span className="tag">{longDate(profile.created_at)}加入</span>
          </div>
        </div>
        <div className="me-coins">
          <small className="muted">我的夜幣</small>
          <strong>
            <Coins size={24} aria-hidden /> {balance === null ? '–' : coinText(balance)}
          </strong>
        </div>
      </div>

      {error && <p className="error">部分資料讀取失敗：{error}</p>}

      <div className="kpis me-kpis">
        {staff && (
          <>
            <Kpi
              to={`/todos?who=${profile.id}`}
              icon={<CheckSquare size={18} />}
              label="未完成待辦"
              value={work?.todos.length}
            />
            <Kpi to="/projects" icon={<FolderKanban size={18} />} label="負責中的活動" value={work?.projects.length} />
            <Kpi
              to="/ledger?tab=advances"
              icon={<Wallet size={18} />}
              label="代墊待還款"
              value={work && twd(work.owed)}
            />
          </>
        )}
        <Kpi to="/polls" icon={<Vote size={18} />} label="參與過的投票" value={activity?.votes} />
        <Kpi to="/surveys" icon={<ClipboardList size={18} />} label="填過的問卷" value={activity?.surveys} />
        <Kpi to="/street" icon={<Clock size={18} />} label="街道停留時間" value={street && duration(street.seconds)} />
        <Kpi
          to="/street"
          icon={<span aria-hidden>🌭</span>}
          label="吃過的香腸"
          value={street && `${street.sausages.toLocaleString('zh-TW')} 根`}
        />
      </div>

      <BadgeWall />

      <div className="dash">
        {profile.role === 'admin' && <CardSettings />}
        <div className="panel">
          <div className="panel-head">
            <h3>夜幣明細</h3>
            <Link to="/coins" className="link">
              賺夜幣、逛商店 <ArrowRight size={14} />
            </Link>
          </div>
          {coinError ? (
            <p className="error small-text">夜幣還沒啟用：{coinError}（請先執行 0028 的 SQL）</p>
          ) : (
            <CoinHistory userId={profile.id} refresh={balance} />
          )}
        </div>

        {staff && work && (
          <>
            <WorkList title="我的待辦" to={`/todos?who=${profile.id}`} empty="沒有指派給你的待辦 🎉">
              {work.todos.slice(0, 6).map((t) => (
                <li key={t.id}>
                  <Link to={`/todos?open=${t.id}`} className="task-title">
                    {t.title}
                  </Link>
                  {t.due_date && (
                    <span className={`chip due ${dueState(t.due_date) ?? ''}`}>{relativeDue(t.due_date)}</span>
                  )}
                </li>
              ))}
            </WorkList>
            <WorkList title="我負責的活動" to="/projects" empty="目前沒有負責的活動">
              {work.projects.slice(0, 6).map((p) => (
                <li key={p.id}>
                  <Link to={`/projects/${p.id}`} className="task-title">
                    {p.name}
                  </Link>
                  {p.starts_on && <span className="chip">{shortDate(p.starts_on)}</span>}
                </li>
              ))}
            </WorkList>
            <WorkList title="我借用的器材" to="/equipment" empty="目前沒有借用器材">
              {work.loans.slice(0, 6).map((l) => (
                <li key={l.id}>
                  <Package size={14} className="muted" />
                  <Link to={`/equipment?loan=${l.id}`} className="task-title">
                    {l.equipment?.name ?? '器材'}
                  </Link>
                  <span className={`chip due ${l.status === 'out' ? (dueState(l.due_on) ?? '') : ''}`}>
                    {l.status === 'out' ? `${relativeDue(l.due_on)}歸還` : '已預約'}
                  </span>
                </li>
              ))}
            </WorkList>
          </>
        )}

        <div className="panel">
          <div className="panel-head">
            <h3>帳號資訊</h3>
          </div>
          <dl className="me-info">
            <dt>Discord ID</dt>
            <dd>{profile.discord_id ?? '–'}</dd>
            <dt>Email</dt>
            <dd>{session?.user.email ?? '–'}</dd>
            <dt>伺服器暱稱</dt>
            <dd>{synced ? `${longDate(synced)}同步` : '尚未同步'}</dd>
          </dl>
          <p className="muted small-text">
            名字和頭像來自 Discord，每次開啟網站或切回這個頁面都會更新成你在夜城伺服器的最新暱稱。Email 只有你自己在這裡看得到。
          </p>
          {profile.avatar_hidden && (
            <p className="small-text">你的頭像目前由管理員換成預設圖。換好 Discord 頭像後，請聯絡管理員恢復。</p>
          )}
          {nameSync && (
            <p className={nameSync.ok ? 'small-text' : 'error small-text'} role="status">
              {nameSync.message}
            </p>
          )}
          <button
            className="ghost small me-logout"
            disabled={syncing}
            onClick={async () => {
              setSyncing(true)
              await syncName()
              setSyncing(false)
            }}
          >
            <RefreshCw size={14} /> {syncing ? '更新中…' : '立即更新名稱'}
          </button>{' '}
          <button className="ghost small me-logout" onClick={signOut}>
            <LogOut size={14} /> 登出
          </button>
        </div>
      </div>
    </section>
  )
}

function Kpi({
  to,
  icon,
  label,
  value,
}: {
  to: string
  icon: ReactNode
  label: string
  value?: number | string | null
}) {
  return (
    <Link to={to} className="kpi">
      <span className="kpi-icon">{icon}</span>
      <small>{label}</small>
      <strong>{value ?? '–'}</strong>
    </Link>
  )
}

function WorkList({ title, to, empty, children }: { title: string; to: string; empty: string; children: ReactNode[] }) {
  return (
    <div className="panel">
      <div className="panel-head">
        <h3>{title}</h3>
        <Link to={to} className="link">
          全部 <ArrowRight size={14} />
        </Link>
      </div>
      {children.length ? <ul className="task-list">{children}</ul> : <div className="empty-state small">{empty}</div>}
    </div>
  )
}
