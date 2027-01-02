import { useCallback, useEffect, useState } from 'react'
import { Check, ExternalLink, Lock, Trash2, X } from 'lucide-react'
import { useAuth } from '../../auth/AuthProvider'
import { supabase } from '../../lib/supabase'
import { applicationOptions, callBot, needDeskSql, type Application, type ApplicationStatus } from '../../lib/discordBot'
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
  const [notes, setNotes] = useState<Record<string, string>>({})

  const load = useCallback(async () => {
    const [{ data, error }, { data: app }] = await Promise.all([
      supabase
        .from('bot_applications')
        .select('id, discord_id, name, floor, channels, purpose, options, managers, status, note, thread_id, thread_closed, reviewed_by, created_at')
        .order('created_at', { ascending: false })
        .limit(500),
      supabase.from('app_settings').select('discord_guild_id').maybeSingle(),
    ])
    if (error) return setError(needDeskSql(error))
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
              <div className="desk-acts">
                {a.thread_id && guild && (
                  <a className="link small-text" href={`https://discord.com/channels/${guild}/${a.thread_id}`} target="_blank" rel="noreferrer noopener">
                    <ExternalLink size={14} /> 打開討論串
                  </a>
                )}
                {a.status === 'open' ? (
                  <>
                    <button className="ghost danger small" disabled={busy} onClick={() => void review(a, 'declined')}>
                      <X size={14} /> 不通過
                    </button>
                    <button className="small" disabled={busy} onClick={() => void review(a, 'approved')}>
                      <Check size={14} /> 通過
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
      <p className="muted small-text">「通過」只會通知申請人，頻道和權限請到 Discord 建立；需要提醒的樓層，再由管理員加到「定期提醒」。</p>
    </>
  )
}
