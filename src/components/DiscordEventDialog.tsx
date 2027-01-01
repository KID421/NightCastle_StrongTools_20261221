import { useState } from 'react'
import { Clock, ExternalLink, MapPin, Users } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { supabase, type DiscordEvent } from '../lib/supabase'
import { formatDateTime } from '../lib/date'
import { useUI } from '../lib/ui'
import MentionText from './MentionText'

const kinds = { stage: '舞台', voice: '語音頻道', external: '' }

/** 從 Discord 同步的活動：只能看，內容要到 Discord 改 */
export default function DiscordEventDialog({
  event: e,
  onClose,
  onChanged,
}: {
  event: DiscordEvent
  onClose: () => void
  onChanged: (e: DiscordEvent) => void
}) {
  const { profile } = useAuth()
  const { toast } = useUI()
  const [saving, setSaving] = useState(false)

  const setHidden = async (hidden: boolean) => {
    setSaving(true)
    const { error } = await supabase.from('discord_events').update({ hidden }).eq('id', e.id)
    setSaving(false)
    if (error) return toast(error.message, 'error')
    toast(hidden ? '官網不會顯示這個活動' : '已取消隱藏')
    onChanged({ ...e, hidden })
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" role="dialog" aria-label={e.name} onMouseDown={(x) => x.stopPropagation()}>
        {e.cover && <img className="dc-cover" src={e.cover} alt="" />}
        <h3>{e.name}</h3>
        <div className="project-meta muted">
          <span>
            <Clock size={15} /> {formatDateTime(e.starts_at)}
            {e.ends_at && ` – ${formatDateTime(e.ends_at)}`}
            {e.recurring && '（定期舉辦）'}
          </span>
          {e.location && (
            <span>
              <MapPin size={15} /> {kinds[e.kind]} {e.location}
            </span>
          )}
          <span>
            <Users size={15} /> {e.interested} 人有興趣
          </span>
        </div>
        {e.description && <MentionText className="dc-desc" text={e.description} onTagClick={null} />}
        {profile?.role === 'admin' &&
          (e.private ? (
            <p className="muted small-text">這個活動辦在非公開頻道，官網不會顯示。</p>
          ) : (
            <label className="check">
              <input type="checkbox" checked={e.hidden} disabled={saving} onChange={(x) => setHidden(x.target.checked)} />
              不要顯示在官網
            </label>
          ))}
        <div className="modal-actions">
          <small className="muted grow">從 Discord 同步，請到 Discord 修改</small>
          <button type="button" className="ghost" onClick={onClose}>
            關閉
          </button>
          <a className="button-link" href={e.url} target="_blank" rel="noreferrer noopener">
            <ExternalLink size={15} /> 在 Discord 開啟
          </a>
        </div>
      </div>
    </div>
  )
}
