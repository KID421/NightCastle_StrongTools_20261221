import { Building2, DoorOpen, EyeOff, Pencil, Plus } from 'lucide-react'
import Drawer from './Drawer'
import { homes } from '../lib/streetZones'
import { LOBBY } from '../lib/streetWorld'
import type { Floor } from '../lib/streetFloors'

/** 開發者大樓的傳送台：每一層是誰的、要去哪一層 */
export default function StreetLift({
  floors,
  me,
  here,
  crowd,
  onGo,
  onEdit,
  onClose,
}: {
  floors: Floor[]
  me: string
  /** 目前在幾樓；null＝在街上 */
  here: number | null
  /** 每一層有幾個人 */
  crowd: Map<number, number>
  /** null＝回到街上 */
  onGo: (floor: number | null) => void
  /** 認領或布置自己的樓層；不能認領的人不給 */
  onEdit?: () => void
  onClose: () => void
}) {
  const own = floors.find((f) => f.owner === me)
  return (
    <Drawer
      title={`🗼 ${homes.tower.label}`}
      onClose={onClose}
      footer={
        onEdit && (
          <button className="spot-go" onClick={onEdit}>
            {own ? <Pencil size={15} /> : <Plus size={15} />} {own ? '布置我的樓層' : '認領一層樓'}
          </button>
        )
      }
    >
      <p className="muted small-text">選一層就會直接傳送過去。每位開發者都有自己的一層，自己布置遊戲、連結和 NPC。</p>
      {here !== null && (
        <button className="spot-item lift-item" onClick={() => onGo(null)}>
          <span className="lift-no">出口</span>
          <span>
            <strong>回到街上</strong>
          </span>
          <DoorOpen size={16} />
        </button>
      )}
      {[...floors].reverse().map((f) => {
        const n = crowd.get(f.floor) ?? 0
        return (
          <button key={f.owner} className="spot-item lift-item" disabled={f.floor === here} onClick={() => onGo(f.floor)}>
            <span className="lift-no">{f.floor}F</span>
            <span>
              <strong>{f.name}</strong>
              <small>
                {f.owner_name ?? '未命名'}
                {f.owner === me && '（你）'}
                {f.floor === here && '・你在這裡'}
              </small>
              {f.games.length > 0 && <em>🎮 {f.games.map((g) => g.title).join('、')}</em>}
            </span>
            {f.hidden && <EyeOff size={15} aria-label="已收起" />}
            {n > 0 && <span className="lift-crowd">👥 {n}</span>}
          </button>
        )
      })}
      <button className="spot-item lift-item" disabled={here === LOBBY} onClick={() => onGo(LOBBY)}>
        <span className="lift-no">{LOBBY}F</span>
        <span>
          <strong>一樓大廳</strong>
          {here === LOBBY && <small>你在這裡</small>}
        </span>
        <Building2 size={16} />
      </button>
      {!floors.length && <p className="muted">還沒有人入住。{onEdit ? '當第一個住戶吧！' : ''}</p>}
    </Drawer>
  )
}
