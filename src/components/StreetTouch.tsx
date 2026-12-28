import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { ArrowBigUp, AudioLines, Flame, Maximize, Minimize, Smile, Star, Users, Volume2, VolumeX, X } from 'lucide-react'
import { EMOTES, STAR_TOTAL, type Dir } from '../lib/street'
import { getVolume, setVolume, type StreetSound } from '../lib/sounds'

const REACH = 38 // 搖桿最多可以推多遠
const DEAD = 10 // 推超過這個距離才開始走

export function useMedia(query: string) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const m = window.matchMedia(query)
    const update = () => setMatch(m.matches)
    update()
    m.addEventListener('change', update)
    return () => m.removeEventListener('change', update)
  }, [query])
  return match
}

/** 虛擬搖桿。rotated＝畫面被轉了 90 度，手指方向要跟著換算 */
export function Joystick({ rotated = false, onDir }: { rotated?: boolean; onDir: (dir: Dir, dz: Dir) => void }) {
  const [knob, setKnob] = useState({ x: 0, y: 0 })
  const [held, setHeld] = useState(false)
  const pointer = useRef<number | null>(null)

  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (pointer.current !== e.pointerId) return
    const r = e.currentTarget.getBoundingClientRect()
    const sx = e.clientX - (r.left + r.width / 2)
    const sy = e.clientY - (r.top + r.height / 2)
    const [x, y] = rotated ? [sy, -sx] : [sx, sy]
    const k = Math.min(1, REACH / (Math.hypot(x, y) || 1))
    setKnob({ x: x * k, y: y * k })
    if (Math.hypot(x, y) < DEAD) return onDir(0, 0)
    // 分成八個方向，手指微微晃動時不會一直送訊息
    const a = (Math.round(Math.atan2(y, x) / (Math.PI / 4)) * Math.PI) / 4
    onDir(Math.round(Math.cos(a)) as Dir, Math.round(Math.sin(a)) as Dir)
  }
  const release = (e: PointerEvent<HTMLDivElement>) => {
    if (pointer.current !== e.pointerId) return
    pointer.current = null
    setHeld(false)
    setKnob({ x: 0, y: 0 })
    onDir(0, 0)
  }

  return (
    <div
      className={`joystick ${held ? 'held' : ''}`}
      role="group"
      aria-label="搖桿：往任何方向推動走路"
      onPointerDown={(e) => {
        if (pointer.current !== null) return
        pointer.current = e.pointerId
        e.currentTarget.setPointerCapture(e.pointerId)
        setHeld(true)
        move(e)
      }}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    >
      <span style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
    </div>
  )
}

export function JumpButton({ onJump }: { onJump: () => void }) {
  return (
    <button className="jump-btn" aria-label="跳" onPointerDown={onJump}>
      <ArrowBigUp size={30} />
      跳
    </button>
  )
}

/** 手機橫向遊玩時，疊在畫面上的操作 */
export function StreetHud({
  rotated,
  stars,
  sausages,
  best,
  walking,
  sounds,
  onDir,
  onJump,
  onEmote,
  onPlay,
  onExit,
}: {
  rotated: boolean
  stars: number
  /** 累計吃過幾根；沒有紀錄時不顯示 */
  sausages: number | undefined
  best: number
  walking: number
  sounds: StreetSound[]
  onDir: (dir: Dir, dz: Dir) => void
  onJump: () => void
  onEmote: (i: number) => void
  onPlay: (s: StreetSound) => void
  onExit: () => void
}) {
  const [tab, setTab] = useState<'sound' | 'emote'>('sound')
  const [volume, setVol] = useState(getVolume)
  const [before, setBefore] = useState(volume || 0.8)
  const [full, setFull] = useState(() => !!document.fullscreenElement)

  useEffect(() => {
    const update = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', update)
    return () => {
      document.removeEventListener('fullscreenchange', update)
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    }
  }, [])

  const mute = () => {
    const next = volume > 0 ? 0 : before
    if (volume > 0) setBefore(volume)
    setVol(next)
    setVolume(next)
  }
  // Android 可以真的全螢幕並鎖定橫向；iPhone 不支援，按鈕不會出現
  const toggleFull = async () => {
    try {
      if (document.fullscreenElement) return await document.exitFullscreen()
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
      await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape')
    } catch {
      // 不支援鎖定方向時，維持用畫面旋轉的方式橫向顯示
    }
  }

  // 左右滑動清單時不要誤觸：手指放開、而且沒有滑走才算按
  const start = useRef({ x: 0, y: 0 })
  const tap = (run: () => void) => ({
    onPointerDown: (e: PointerEvent) => {
      start.current = { x: e.clientX, y: e.clientY }
    },
    onPointerUp: (e: PointerEvent) => {
      if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) < 12) run()
    },
  })
  const list = tab === 'sound' && sounds.length ? 'sound' : 'emote'

  return (
    <div className="hud" onContextMenu={(e) => e.preventDefault()}>
      <div className="hud-top">
        <button className="hud-btn" onClick={onExit}>
          <X size={16} /> 離開
        </button>
        <span className="hud-chip">
          <Users size={13} /> {walking}
        </span>
        <span className="hud-chip">
          <Star size={13} /> {stars}/{STAR_TOTAL}
        </span>
        <span style={{ flex: 1 }} />
        {sausages !== undefined && <span className="hud-chip">🌭 {sausages.toLocaleString('zh-TW')}</span>}
        {best > 1 && (
          <span className="hud-chip">
            <Flame size={13} /> {best}
          </span>
        )}
        <button className="hud-btn" aria-label={volume ? '靜音' : '取消靜音'} onClick={mute}>
          {volume ? <Volume2 size={17} /> : <VolumeX size={17} />}
        </button>
        {document.fullscreenEnabled && (
          <button className="hud-btn" aria-label={full ? '離開全螢幕' : '全螢幕'} onClick={() => void toggleFull()}>
            {full ? <Minimize size={17} /> : <Maximize size={17} />}
          </button>
        )}
      </div>
      <div className="hud-bottom">
        <Joystick rotated={rotated} onDir={onDir} />
        <div className="hud-strip">
          {sounds.length > 0 && (
            <button
              className="hud-btn"
              aria-label={list === 'sound' ? '切換到表情' : '切換到語音'}
              {...tap(() => setTab(list === 'sound' ? 'emote' : 'sound'))}
            >
              {list === 'sound' ? <Smile size={18} /> : <AudioLines size={18} />}
            </button>
          )}
          <div className="hud-list">
            {list === 'sound'
              ? sounds.map((s) => (
                  <button key={s.id} className="hud-btn" {...tap(() => onPlay(s))}>
                    {s.name}
                  </button>
                ))
              : EMOTES.map((e, i) => (
                  <button key={e} className="hud-btn emote" aria-label={`表情 ${e}`} {...tap(() => onEmote(i))}>
                    {e}
                  </button>
                ))}
          </div>
        </div>
        <JumpButton onJump={onJump} />
      </div>
    </div>
  )
}
