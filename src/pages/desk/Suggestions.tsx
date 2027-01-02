import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckSquare, Trash2, TriangleAlert } from 'lucide-react'
import { useAuth } from '../../auth/AuthProvider'
import { supabase } from '../../lib/supabase'
import { needDeskSql, type Suggestion, type SuggestionStatus } from '../../lib/discordBot'
import { formatDateTime } from '../../lib/date'
import { useUI } from '../../lib/ui'

const statuses: { id: SuggestionStatus; label: string; empty: string }[] = [
  { id: 'new', label: '新建議', empty: '沒有新的建議' },
  { id: 'doing', label: '處理中', empty: '沒有處理中的建議' },
  { id: 'done', label: '已完成', empty: '還沒有完成的建議' },
  { id: 'declined', label: '不採用', empty: '沒有不採用的建議' },
]

export default function Suggestions() {
  const { profile } = useAuth()
  const { toast, confirm } = useUI()
  const [list, setList] = useState<Suggestion[] | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<SuggestionStatus>('new')
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('bot_suggestions')
      .select('id, discord_id, name, title, content, status, note, todo_id, post_error, created_at')
      .order('created_at', { ascending: false })
      .limit(500)
    if (error) return setError(needDeskSql(error))
    setList(data as Suggestion[])
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const run = async (s: Suggestion, job: () => PromiseLike<{ error: { message: string } | null }>, done: string) => {
    setBusy(s.id)
    const { error } = await job()
    toast(error ? error.message : done, error ? 'error' : undefined)
    await load()
    setBusy(null)
  }
  const update = (s: Suggestion, status: SuggestionStatus, note = s.note) =>
    run(s, () => supabase.rpc('bot_suggestion_update', { p_id: s.id, p_status: status, p_note: note ?? '' }), status === s.status ? '已儲存備註' : `已移到「${statuses.find((x) => x.id === status)!.label}」`)
  const remove = async (s: Suggestion) => {
    if (await confirm({ title: '刪除這則建議？', body: '只刪除平台上的紀錄，Discord 討論串裡的訊息要另外刪。', danger: true, okLabel: '刪除' }))
      await run(s, () => supabase.from('bot_suggestions').delete().eq('id', s.id), '已刪除')
  }

  if (error) return <div className="empty-state">{error}</div>
  if (!list) return <div className="skeleton" style={{ height: 320 }} />
  const shown = list.filter((s) => s.status === tab)

  return (
    <>
      <div className="seg newcomer-tabs">
        {statuses.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label} {list.filter((s) => s.status === t.id).length}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <div className="empty-state">{statuses.find((t) => t.id === tab)!.empty}</div>
      ) : (
        <ul className="desk-list">
          {shown.map((s) => (
            <li key={s.id} className="panel">
              <div className="desk-head">
                <strong>{s.title}</strong>
                <small className="muted">
                  {s.name}．{formatDateTime(s.created_at)}
                </small>
              </div>
              <p className="desk-body">{s.content}</p>
              {s.post_error && (
                <p className="warn-text small-text dc-status">
                  <TriangleAlert size={15} /> 沒有貼到 Discord 討論串：{s.post_error}
                </p>
              )}
              <input
                key={s.note ?? ''}
                aria-label={`「${s.title}」的備註`}
                placeholder="夥伴備註（提出的人看不到）"
                defaultValue={s.note ?? ''}
                maxLength={1000}
                onBlur={(e) => e.target.value.trim() !== (s.note ?? '') && void update(s, s.status, e.target.value)}
              />
              <div className="desk-acts">
                <select aria-label="狀態" value={s.status} disabled={busy !== null} onChange={(e) => void update(s, e.target.value as SuggestionStatus)}>
                  {statuses.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
                {s.todo_id ? (
                  <Link className="link small-text" to={`/todos?open=${s.todo_id}`}>
                    看待辦
                  </Link>
                ) : (
                  <button
                    className="ghost small"
                    disabled={busy !== null}
                    onClick={() => void run(s, () => supabase.rpc('bot_suggestion_todo', { p_id: s.id }), '已建立待辦')}
                  >
                    <CheckSquare size={14} /> 轉成待辦
                  </button>
                )}
                {profile?.role === 'admin' && (
                  <button className="icon-btn" aria-label={`刪除「${s.title}」`} title="刪除" disabled={busy !== null} onClick={() => void remove(s)}>
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
