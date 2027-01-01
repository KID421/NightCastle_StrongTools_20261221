import { useState } from 'react'
import { ExternalLink, Eye, EyeOff, Pencil } from 'lucide-react'
import Drawer from './Drawer'
import StoredImg from './StoredImg'
import { platformOf } from '../lib/works'
import type { Floor } from '../lib/streetFloors'
import MentionText from './MentionText'

/** 樓層的內容：遊戲宣傳、連結與介紹 */
export default function StreetFloorPanel({
  floor,
  game,
  onEdit,
  onHide,
  onClose,
}: {
  floor: Floor
  /** 從哪張海報打開的，排在最前面 */
  game: number | null
  onEdit?: () => void
  /** 只有管理員 */
  onHide?: (hidden: boolean) => Promise<void>
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const picked = game === null ? undefined : floor.games[game]
  const games = picked ? [picked, ...floor.games.filter((g) => g !== picked)] : floor.games
  const links = floor.links.length > 0 && (
    <section className="spot-feed">
      <h3>連結</h3>
      {floor.links.map((l, i) => (
        <a key={i} className="spot-item" href={l.url} target="_blank" rel="noreferrer noopener nofollow">
          <span>
            <strong>{l.title}</strong>
            <small>{new URL(l.url).hostname}</small>
          </span>
          <ExternalLink size={14} />
        </a>
      ))}
    </section>
  )
  return (
    <Drawer
      title={
        <span className="spot-title">
          <span className="spot-emoji">🗼</span>
          <span>
            <small className="muted">
              {floor.floor} 樓・{floor.owner_name ?? '未命名'}
            </small>
            {floor.name}
          </span>
        </span>
      }
      onClose={onClose}
      footer={
        (onEdit || onHide) && (
          <>
            {onEdit && (
              <button className="ghost" onClick={onEdit}>
                <Pencil size={14} /> 布置
              </button>
            )}
            {onHide && (
              <button
                className="ghost"
                disabled={busy}
                onClick={() => {
                  setBusy(true)
                  void onHide(!floor.hidden).finally(() => setBusy(false))
                }}
              >
                {floor.hidden ? <Eye size={14} /> : <EyeOff size={14} />} {floor.hidden ? '重新開放' : '收起這一層'}
              </button>
            )}
          </>
        )
      }
    >
      {floor.hidden && <p className="spot-lock">這一層被管理員收起來了，只有主人和管理員看得到。</p>}
      {game === null && links}
      {floor.intro && <MentionText className="spot-intro" text={floor.intro} onTagClick={null} />}
      {games.map((g, i) => (
        <article key={i} className="floor-game">
          {g.image && <StoredImg path={g.image} alt={g.title} />}
          <h3>{g.title}</h3>
          <MentionText text={g.text} onTagClick={null} />
          {g.url && (
            <a className="btn" href={g.url} target="_blank" rel="noreferrer noopener nofollow">
              <ExternalLink size={15} /> {platformOf(g.url) ? `到 ${platformOf(g.url)} 看` : '前往遊戲'}
            </a>
          )}
        </article>
      ))}
      {game !== null && links}
    </Drawer>
  )
}
