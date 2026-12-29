import { Copy, ExternalLink, Trash2 } from 'lucide-react'
import type { Profile, Project } from '../lib/supabase'
import { groupOf, inviteGroups, inviteMessage, isRegistered, regLabel, setInviteStatus, type Invite, type InviteStatus } from '../lib/invites'
import { nameOf } from '../lib/members'
import { formatDateTime } from '../lib/date'
import { useUI } from '../lib/ui'

export function Face({ name, url, size = 30 }: { name: string; url: string | null; size?: number }) {
  const style = { width: size, height: size, fontSize: size * 0.45 }
  return url ? (
    <img className="avatar" style={style} src={url} alt="" loading="lazy" />
  ) : (
    <span className="avatar" style={style}>
      {name.slice(0, 1)}
    </span>
  )
}

/** 邀請名單的每一列；活動頁和待辦共用 */
export default function InviteRows({
  invites,
  project,
  members,
  onChanged,
  selected,
  onSelect,
  onRemove,
}: {
  invites: Invite[]
  project: Project
  members: Profile[]
  onChanged: () => void
  selected?: Set<string>
  onSelect?: (id: string) => void
  onRemove?: (i: Invite) => void
}) {
  const { toast } = useUI()

  const move = async (i: Invite, to: InviteStatus, done?: () => void) => {
    try {
      if (await setInviteStatus(i.id, i.status, to)) done?.()
      else toast(`「${i.name}」剛剛被其他夥伴更新過，請看最新狀態`, 'error')
    } catch (e) {
      toast((e as Error).message, 'error')
    }
    onChanged()
  }

  const send = async (i: Invite) => {
    // 先複製再更新狀態：等資料庫回應後，手機瀏覽器會擋下複製
    const copied = await navigator.clipboard.writeText(inviteMessage(project, i.name)).then(
      () => true,
      () => false,
    )
    if (!copied) return toast('瀏覽器不允許複製，還沒標記為已發送', 'error')
    await move(i, 'sent', () =>
      toast(`已複製給「${i.name}」的訊息，並標記已發送`, 'success', {
        label: '復原',
        run: () => void move({ ...i, status: 'sent' }, 'todo'),
      }),
    )
  }

  return (
    <ul className="invite-list">
      {invites.map((i) => {
        const group = groupOf(i)
        const locked = isRegistered(i.reg)
        return (
          <li key={i.id} className={group}>
            {onSelect && (
              <input type="checkbox" aria-label={`選取 ${i.name}`} disabled={group !== 'todo' || !!i.todo_id} checked={(group === 'todo' && !i.todo_id && selected?.has(i.id)) || false} onChange={() => onSelect(i.id)} />
            )}
            <Face name={i.name} url={i.avatar_url} />
            <div className="invite-who">
              <strong>
                {i.name}
                {i.discord_id && (
                  <a
                    href={`https://discord.com/users/${i.discord_id}`}
                    target="_blank"
                    rel="noreferrer noopener"
                    title="在 Discord 打開"
                    aria-label={`在 Discord 打開 ${i.name}`}
                  >
                    <ExternalLink size={13} />
                  </a>
                )}
              </strong>
              <small className="muted">
                {i.sent_at
                  ? `${i.sent_by ? nameOf(members, i.sent_by) : '夥伴'} 於 ${formatDateTime(i.sent_at)} 發送`
                  : locked
                    ? '不用再邀請'
                    : onSelect && i.todo_id
                      ? '已放進待辦'
                      : '還沒發送'}
                {i.reg === 'cancelled' && ` · ${regLabel.cancelled}`}
              </small>
            </div>
            <div className="invite-acts">
              {group === 'todo' && (
                <button className="small" onClick={() => void send(i)}>
                  <Copy size={14} /> 複製並標記已發送
                </button>
              )}
              {locked ? (
                <span className={`tag ${i.reg === 'joined' ? 'pos' : 'warn'}`}>{regLabel[i.reg!]}</span>
              ) : (
                <select aria-label={`${i.name} 的狀態`} value={i.status} onChange={(e) => void move(i, e.target.value as InviteStatus)}>
                  {inviteGroups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label}
                    </option>
                  ))}
                </select>
              )}
              {onRemove && (
                <button className="icon-btn" title="移出名單" aria-label={`把 ${i.name} 移出名單`} onClick={() => onRemove(i)}>
                  <Trash2 size={15} />
                </button>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
