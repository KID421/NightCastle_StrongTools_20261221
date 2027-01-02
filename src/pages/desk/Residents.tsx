import { useCallback, useEffect, useState } from 'react'
import { Building2, Check, ExternalLink, Lock, Trash2, X } from 'lucide-react'
import { useAuth } from '../../auth/AuthProvider'
import { supabase } from '../../lib/supabase'
import { applicationOptions, callBot, floorDraft, needDeskSql, type Application, type ApplicationStatus, type FloorDraft } from '../../lib/discordBot'
import { formatDateTime } from '../../lib/date'
import { useUI } from '../../lib/ui'

const statuses: { id: ApplicationStatus; label: string; empty: string }[] = [
  { id: 'open', label: '待審核', empty: '沒有等待審核的申請' },
  { id: 'approved', label: '已通過', empty: '還沒有通過的申請' },
  { id: 'declined', label: '未通過', empty: '沒有未通過的申請' },
  { id: 'closed', label: '已關閉', empty: '沒有審核前就關閉的申請' },
]

export default function Residents() {
  const { profile } = useAuth()
  const { toast, confirm } = useUI()
  const [list, setList] = useState<Application[] | null>(null)
  const [guild, setGuild] = useState('')
  const [error, setError] = useState('')
  const [tab, setTab] = useState<ApplicationStatus>('open')
  const [busy, setBusy] = useState(false)
  const [floor, setFloor] = useState<{ id: string; draft: FloorDraft } | null>(null)
  const [notes, setNotes] = useState<Record<string, string>>({})

  const load = useCallback(async () => {
    const [{ data, error }, { data: app }] = await Promise.all([
      supabase
        .from('bot_applications')
        .select('id, discord_id, name, floor, channels, purpose, options, managers, status, note, thread_id, thread_closed, reviewed_by, created_at, floor_ids, floor_done')
        .order('created_at', { ascending: false })
        .limit(500),
      supabase.from('app_settings').select('discord_guild_id').maybeSingle(),
    ])
    if (error) return setError(error.code === '42703' ? '請先在 Supabase 執行 0098_resident_floors 的 SQL。' : needDeskSql(error))
    setGuild((app as { discord_guild_id: string | null } | null)?.discord_guild_id ?? '')
    setList(data as Application[])
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const run = async (job: () => Promise<string>) => {
    setBusy(true)
    try {
      toast(await job())
    } catch (e) {
      toast((e as Error).message, 'error')
    }
    await load()
    setBusy(false)
  }
  const review = (a: Application, status: 'approved' | 'declined') =>
    run(async () => {
      const r = await callBot<{ warning?: string }>('review', { id: a.id, status, note: notes[a.id] ?? '' })
      if (r.warning) throw new Error(r.warning)
      return status === 'approved' ? '已通過，並在討論串通知申請人' : '已標記未通過，並在討論串通知申請人'
    })
  /** 建立樓層；還沒審核的會先標記通過 */
  const build = (a: Application, draft: FloorDraft) =>
    run(async () => {
      const warnings: string[] = []
      if (a.status === 'open') {
        const r = await callBot<{ warning?: string }>('review', { id: a.id, status: 'approved', note: notes[a.id] ?? '' })
        if (r.warning) warnings.push(r.warning)
        setTab('approved')
      }
      const r = await callBot<{ warning?: string }>('build', { id: a.id, ...draft })
      setFloor(null)
      if (r.warning) warnings.push(r.warning)
      if (warnings.length) throw new Error(warnings.at(-1))
      return '樓層已建立，並在討論串通知申請人'
    })
  const close = (a: Application) =>
    run(async () => {
      await callBot('close', { id: a.id })
      return '已關閉討論串'
    })
  const remove = async (a: Application) => {
    if (await confirm({ title: `刪除「${a.floor}」的申請？`, body: '只刪除平台上的紀錄，Discord 討論串會留著。', danger: true, okLabel: '刪除' }))
      await run(async () => {
        const { error } = await supabase.from('bot_applications').delete().eq('id', a.id)
        if (error) throw error
        return '已刪除'
      })
  }

  if (error) return <div className="empty-state">{error}</div>
  if (!list) return <div className="skeleton" style={{ height: 320 }} />
  const shown = list.filter((a) => a.status === tab)

  return (
    <>
      <div className="seg newcomer-tabs">
        {statuses.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label} {list.filter((a) => a.status === t.id).length}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <div className="empty-state">{statuses.find((t) => t.id === tab)!.empty}</div>
      ) : (
        <ul className="desk-list">
          {shown.map((a) => (
            <li key={a.id} className="panel">
              <div className="desk-head">
                <strong>{a.floor}</strong>
                <small className="muted">
                  {a.name}．{formatDateTime(a.created_at)}
                </small>
              </div>
              <dl className="desk-facts">
                <dt>頻道</dt>
                <dd>{a.channels}</dd>
                <dt>用途與專案</dt>
                <dd>{a.purpose}</dd>
                {a.managers.length > 0 && (
                  <>
                    <dt>其他管理員</dt>
                    <dd>{a.managers.map((m) => m.name).join('、')}</dd>
                  </>
                )}
                {a.note && (
                  <>
                    <dt>審核說明</dt>
                    <dd>{a.note}</dd>
                  </>
                )}
              </dl>
              {a.options.length > 0 && (
                <div className="chips">
                  {a.options.map((o) => (
                    <span key={o} className={`tag ${o === 'adult' ? 'warn' : ''}`}>
                      {applicationOptions[o] ?? o}
                    </span>
                  ))}
                </div>
              )}
              {a.status === 'open' && (
                <textarea
                  rows={2}
                  maxLength={1000}
                  aria-label={`給 ${a.name} 的說明`}
                  placeholder="給申請人的說明（選填，會傳到 Discord）"
                  value={notes[a.id] ?? ''}
                  onChange={(e) => setNotes({ ...notes, [a.id]: e.target.value })}
                />
              )}
              {floor?.id === a.id && (
                <FloorForm
                  value={floor.draft}
                  busy={busy}
                  label={a.status === 'open' ? '通過並建立' : '建立樓層'}
                  onChange={(draft) => setFloor({ id: a.id, draft })}
                  onCancel={() => setFloor(null)}
                  onSubmit={() => void build(a, floor.draft)}
                />
              )}
              <div className="desk-acts">
                {a.thread_id && guild && (
                  <a className="link small-text" href={`https://discord.com/channels/${guild}/${a.thread_id}`} target="_blank" rel="noreferrer noopener">
                    <ExternalLink size={14} /> 打開討論串
                  </a>
                )}
                {a.floor_done && a.floor_ids.text && guild && (
                  <a className="link small-text" href={`https://discord.com/channels/${guild}/${a.floor_ids.text}`} target="_blank" rel="noreferrer noopener">
                    <Building2 size={14} /> 打開樓層
                  </a>
                )}
                {(a.status === 'open' || (a.status === 'approved' && !a.floor_done)) && floor?.id !== a.id && (
                  <button className="ghost small" disabled={busy} onClick={() => setFloor({ id: a.id, draft: floorDraft(a) })}>
                    <Building2 size={14} /> {a.status === 'open' ? '通過並建立樓層' : '建立樓層'}
                  </button>
                )}
                {a.status === 'open' ? (
                  <>
                    <button className="ghost danger small" disabled={busy} onClick={() => void review(a, 'declined')}>
                      <X size={14} /> 不通過
                    </button>
                    <button className="small" disabled={busy} onClick={() => void review(a, 'approved')}>
                      <Check size={14} /> 只通過
                    </button>
                  </>
                ) : (
                  a.thread_id &&
                  !a.thread_closed && (
                    <button className="ghost small" disabled={busy} onClick={() => void close(a)}>
                      <Lock size={14} /> 關閉討論串
                    </button>
                  )
                )}
                {profile?.role === 'admin' && a.status !== 'open' && (
                  <button className="icon-btn" aria-label={`刪除「${a.floor}」`} title="刪除" disabled={busy} onClick={() => void remove(a)}>
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="muted small-text">「只通過」會通知申請人，不會建立頻道。需要提醒的樓層，建好後由管理員加到「定期提醒」。</p>
    </>
  )
}

function FloorForm(props: {
  value: FloorDraft
  busy: boolean
  label: string
  onChange: (v: FloorDraft) => void
  onCancel: () => void
  onSubmit: () => void
}) {
  const { value: v, busy, label, onChange, onCancel, onSubmit } = props
  const text = (key: 'category' | 'text' | 'voice') => ({
    maxLength: 100,
    value: v[key],
    onChange: (e: { target: { value: string } }) => onChange({ ...v, [key]: e.target.value }),
  })
  return (
    <form
      className="desk-floor"
      onSubmit={(e) => {
        e.preventDefault()
        onSubmit()
      }}
    >
      <div className="desk-form">
        <label>
          樓層名稱（類別）
          <input required {...text('category')} />
        </label>
        <label>
          文字頻道
          <input required {...text('text')} />
        </label>
        <label>
          語音頻道（留空就不建立）
          <input {...text('voice')} />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={v.adult} onChange={(e) => onChange({ ...v, adult: e.target.checked })} /> 18 禁，設成年齡限制頻道
      </label>
      <label className="check">
        <input type="checkbox" checked={v.hidden} onChange={(e) => onChange({ ...v, hidden: e.target.checked })} /> 不公開，只有樓主和伺服器管理員看得到
      </label>
      <p className="muted small-text">負責人和其他樓層管理員可以管理自己樓層的頻道。樓主想自己切換公開或私人，要由伺服器管理員在 Discord 打開「管理權限」。</p>
      <div className="row-left wrap">
        <button className="small" disabled={busy || !v.category.trim() || !v.text.trim()}>
          <Building2 size={14} /> {busy ? '建立中…' : label}
        </button>
        <button type="button" className="ghost small" disabled={busy} onClick={onCancel}>
          取消
        </button>
      </div>
    </form>
  )
}
