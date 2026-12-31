import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Clock, Flame, MapPin, Palette, Plus, RotateCcw, Settings2, Shirt, Star, VolumeX } from 'lucide-react'
import type { StreetAvatar } from '../lib/streetAvatars'
import Drawer from './Drawer'
import SausageBoard from './SausageBoard'
import { duration } from '../lib/date'
import { getVolume, setVolume } from '../lib/sounds'
import { getLevel, setLevel } from '../lib/streetAudio'
import { STAR_TOTAL } from '../lib/street'
import { MAP_KEYS, maps, type MapKey } from '../lib/streetMaps'

function Slider({ label, get, set }: { label: string; get: () => number; set: (v: number) => void }) {
  const [v, setV] = useState(get)
  return (
    <label className="street-slider">
      {label}
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={v}
        onChange={(e) => {
          const n = Number(e.target.value)
          setV(n)
          set(n)
        }}
      />
      <small>{Math.round(v * 100)}</small>
    </label>
  )
}

export interface MenuPerson {
  id: string
  name: string
  here: boolean
  muted: boolean
}

/** 街道的選單：聲音、在線的人、自己的紀錄與排行榜 */
export default function StreetMenu({
  admin,
  map,
  onMap,
  touch,
  people,
  connecting,
  mutes,
  total,
  best,
  stars,
  spotNote,
  onMute,
  onAddSpot,
  onTag,
  onDoll,
  onAvatar,
  avatars,
  showAvatars,
  onShowAvatars,
  onBlockAvatar,
  onPlaceDecor,
  onResetStars,
  onClose,
}: {
  admin: boolean
  /** 目前在哪張地圖 */
  map: MapKey
  onMap: (key: MapKey) => void
  touch: boolean
  /** 不含自己 */
  people: MenuPerson[]
  connecting: boolean
  mutes: number
  total: { seconds: number; sausages: number } | null | undefined
  best: number
  stars: number
  /** 佈告欄讀不到的原因，只給管理員看 */
  spotNote: string | null
  /** 空字串＝還沒選人 */
  onMute: (id: string) => void
  onAddSpot: () => void
  /** 開一局鬼抓人；不能開的時候不給 */
  onTag?: (minutes: number) => void
  /** 編輯自己的像素角色；還不能用時不給 */
  onDoll?: () => void
  /** 打開自訂角色；還不能用時不給 */
  onAvatar?: () => void
  /** 其他人的自訂角色，管理員可以停用 */
  avatars: StreetAvatar[]
  showAvatars: boolean
  onShowAvatars: (on: boolean) => void
  onBlockAvatar: (id: string, blocked: boolean) => void
  /** 沒有裝飾時不給 */
  onPlaceDecor?: () => void
  onResetStars: () => void
  onClose: () => void
}) {
  const [minutes, setMinutes] = useState(5)
  const section = (title: string, body: ReactNode) => (
    <section className="street-menu">
      <h3>{title}</h3>
      {body}
    </section>
  )
  return (
    <Drawer title="夜城街道" onClose={onClose}>
      {section(
        '地圖',
        <div className="street-maps">
          {MAP_KEYS.map((k) => (
            <button key={k} className={`spot-item lift-item ${k === map ? 'on' : ''}`} aria-pressed={k === map} onClick={() => onMap(k)}>
              <span>
                <strong>{maps[k].name}</strong>
                <small>{k === map ? '你在這裡' : maps[k].about}</small>
              </span>
            </button>
          ))}
        </div>,
      )}
      {section(
        '聲音',
        <>
          <Slider label="背景音樂" get={() => getLevel('music')} set={(v) => setLevel('music', v)} />
          <Slider label="音效" get={() => getLevel('sfx')} set={(v) => setLevel('sfx', v)} />
          <Slider label="成員語音" get={getVolume} set={setVolume} />
        </>,
      )}
      {section(
        `在線的人（${people.length + 1}）`,
        <div className="street-people">
          {connecting && <span className="muted">連線中…</span>}
          {people.map((p) => {
            const text = `${p.muted ? '🔇 ' : ''}${p.here ? '' : '💤 '}${p.name}`
            const cls = `chip ${p.here ? 'on' : ''}`
            return admin ? (
              <button key={p.id} className={cls} title="禁聲或解除" onClick={() => onMute(p.id)}>
                {text}
              </button>
            ) : (
              <span key={p.id} className={cls} title={p.here ? undefined : '在線，但沒有在街上'}>
                {text}
              </span>
            )
          })}
          {!connecting && !people.length && <span className="muted">目前只有你在線</span>}
        </div>,
      )}
      {section(
        '角色',
        <div className="street-people">
          {onDoll && (
            <button className="small" onClick={onDoll}>
              <Palette size={13} /> 編輯像素角色
            </button>
          )}
          {onAvatar && (
            <button className="ghost small" onClick={onAvatar}>
              <Shirt size={13} /> 上傳自己的角色
            </button>
          )}
          <label className="chip">
            <input type="checkbox" checked={showAvatars} onChange={(e) => onShowAvatars(e.target.checked)} /> 顯示自訂角色（關閉時大家都是像素角色）
          </label>
        </div>,
      )}
      {section(
        '我的紀錄',
        <div className="street-people">
          {total && (
            <>
              <span className="chip">
                <Clock size={13} /> 累計 {duration(total.seconds)}
              </span>
              <span className="chip">🌭 吃過 {total.sausages.toLocaleString('zh-TW')} 根</span>
            </>
          )}
          {best > 1 && (
            <span className="chip">
              <Flame size={13} /> 這次最高 {best} 連擊
            </span>
          )}
          <span className="chip">
            <Star size={13} /> {stars} / {STAR_TOTAL}
          </span>
          {stars > 0 && (
            <button className="ghost small" onClick={onResetStars}>
              <RotateCcw size={13} /> 重新收集星星
            </button>
          )}
          {onPlaceDecor && (
            <button className="ghost small" title="把你的街道裝飾搬到這附近的路邊" onClick={onPlaceDecor}>
              <MapPin size={13} /> 裝飾搬到這裡
            </button>
          )}
        </div>,
      )}
      {section(
        '怎麼玩',
        <p className="muted small-text">
          {touch
            ? '左邊搖桿走路，右邊按鈕跳躍，旁邊的「跑」可以切換跑步；下面可以切換表情和語音，左右滑動看更多。走近小腸腸、佈告欄、大樓門口（開發者大樓裡每層都有傳送台）、路邊的裝飾或巨大香腸，會出現可以按的按鈕。'
            : '方向鍵或 W A S D 走路，按住 Shift 跑步，空白鍵跳躍，E 和小腸腸聊天、查看佈告欄與大樓、進出開發者大樓、選擇傳送樓層、翻香腸或和動物、裝飾互動，Enter 聊天，1–5 做表情，Z X C… 播語音。連續按語音會累積連擊。'}
        </p>,
      )}
      {admin &&
        section(
          '管理',
          <div className="street-people">
            <button className="ghost small" onClick={() => onMute('')}>
              <VolumeX size={14} /> 禁聲{mutes > 0 && `（${mutes}）`}
            </button>
            <button className="ghost small" disabled={!!spotNote} onClick={onAddSpot}>
              <Plus size={14} /> 新增佈告欄
            </button>
            {onTag && (
              <>
                <button className="ghost small" onClick={() => onTag(minutes)}>
                  👹 開一局鬼抓人
                </button>
                <select value={minutes} aria-label="鬼抓人一局多久" onChange={(e) => setMinutes(Number(e.target.value))}>
                  {[3, 5, 8, 10, 15].map((m) => (
                    <option key={m} value={m}>
                      {m} 分鐘
                    </option>
                  ))}
                </select>
              </>
            )}
            <Link to="/settings?section=sounds" className="btn ghost small">
              <Settings2 size={14} /> 管理語音
            </Link>
            {avatars.map((a) => (
              <button key={a.user_id} className={`chip ${a.blocked ? '' : 'on'}`} title={a.blocked ? '恢復這個人的自訂角色' : '停用這個人的自訂角色'} onClick={() => onBlockAvatar(a.user_id, !a.blocked)}>
                {a.blocked ? '恢復' : '停用'}角色：{a.name ?? '未命名'}
              </button>
            ))}
            {spotNote && <small className="muted">佈告欄：{spotNote}</small>}
          </div>,
        )}
      <SausageBoard />
    </Drawer>
  )
}
