import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { formatDateTime } from '../lib/date'
import { useMembers } from '../lib/members'
import type { StreetMute } from '../lib/streetMutes'
import { useUI } from '../lib/ui'
import { plainText } from '../lib/markdown'

const lengths = [
  { minutes: 10, label: '10 分鐘' },
  { minutes: 60, label: '1 小時' },
  { minutes: 1440, label: '1 天' },
  { minutes: 10080, label: '7 天' },
  { minutes: 0, label: '直到我解除' },
]

/** 管理員禁聲與解除 */
export default function StreetMuteDialog({
  target,
  online,
  mutes,
  loadError,
  onChanged,
  onClose,
}: {
  /** 先選好的人 */
  target: string
  online: string[]
  mutes: StreetMute[]
  loadError: string | null
  /** 名單有變動：重讀並通知街上的人 */
  onChanged: () => Promise<void>
  onClose: () => void
}) {
  const { toast } = useUI()
  const members = useMembers(true).filter((m) => m.role !== 'admin')
  const [user, setUser] = useState(target)
  const [minutes, setMinutes] = useState(10)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const run = async (fn: string, args: object, done: string) => {
    setBusy(true)
    setError(null)
    const { error } = await supabase.rpc(fn, args)
    if (error) setError(error.code === 'PGRST202' ? '請先執行 0047 的 SQL' : error.message)
    else {
      await onChanged()
      toast(done)
    }
    setBusy(false)
    return !error
  }
  const mute = async (e: FormEvent) => {
    e.preventDefault()
    const name = members.find((m) => m.id === user)?.display_name ?? '這位成員'
    if (await run('street_mute', { p_user: user, p_minutes: minutes || null, p_reason: reason }, `已禁聲「${name}」`)) {
      setUser('')
      setReason('')
    }
  }

  // 選到的人不在名單裡（例如點到管理員）就當作還沒選
  const picked = members.some((m) => m.id === user) ? user : ''
  const here = members.filter((m) => online.includes(m.id))
  const away = members.filter((m) => !online.includes(m.id))
  const option = (m: (typeof members)[number]) => (
    <option key={m.id} value={m.id}>
      {m.display_name ?? '未命名'}
    </option>
  )

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form className="modal" role="dialog" aria-label="街道禁聲" onMouseDown={(e) => e.stopPropagation()} onSubmit={mute}>
        <h3 style={{ margin: 0 }}>街道禁聲</h3>
        <p className="muted small-text" style={{ margin: 0 }}>
          被禁聲的人不能聊天、播語音和發表情，還是可以走動。對方會看到到期時間與原因。
        </p>
        <select value={picked} required aria-label="要禁聲的人" onChange={(e) => setUser(e.target.value)}>
          <option value="">選擇要禁聲的人</option>
          {here.length > 0 && <optgroup label="在線">{here.map(option)}</optgroup>}
          {away.length > 0 && <optgroup label="不在線">{away.map(option)}</optgroup>}
        </select>
        <div className="chips" role="radiogroup" aria-label="禁聲多久">
          {lengths.map((l) => (
            <button
              type="button"
              key={l.minutes}
              role="radio"
              aria-checked={minutes === l.minutes}
              className={`chip-btn ${minutes === l.minutes ? 'on' : ''}`}
              onClick={() => setMinutes(l.minutes)}
            >
              {l.label}
            </button>
          ))}
        </div>
        <input value={reason} maxLength={100} placeholder="原因（可不填）" onChange={(e) => setReason(e.target.value)} />
        {(error ?? loadError) && <p className="error">{error ?? loadError}</p>}
        <div className="modal-actions">
          <span style={{ flex: 1 }} />
          <button type="button" className="ghost" onClick={onClose}>
            關閉
          </button>
          <button disabled={busy || !picked}>禁聲</button>
        </div>

        {mutes.length > 0 && (
          <div className="mute-list">
            <strong>目前禁聲中</strong>
            {mutes.map((m) => (
              <div key={m.user_id} className="mute-row">
                <div>
                  {m.name ?? '未命名'}
                  <small className="muted">
                    {m.until ? `到 ${formatDateTime(m.until)}` : '直到解除'}
                    {m.reason && `・${plainText(m.reason)}`}
                  </small>
                </div>
                <button
                  type="button"
                  className="ghost small"
                  disabled={busy}
                  onClick={() => void run('street_unmute', { p_user: m.user_id }, `已解除「${m.name ?? '未命名'}」的禁聲`)}
                >
                  解除
                </button>
              </div>
            ))}
          </div>
        )}
      </form>
    </div>
  )
}
