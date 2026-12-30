import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { ArrowBigUp, AudioLines, ChevronsRight, LogOut, Maximize, Menu, MessageCircle, Minimize, Smile, Star, Users, Volume2, VolumeX } from 'lucide-react'
import { EMOTES, STAR_TOTAL, type Dir } from '../lib/street'
import type { StreetSound } from '../lib/sounds'
import { isQuiet, setQuiet } from '../lib/streetAudio'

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

/** 切換走路與跑步，按一次就一直維持 */
export function RunButton({ on, onRun }: { on: boolean; onRun: () => void }) {
  return (
    <button className={`run-btn ${on ? 'on' : ''}`} aria-label="跑步" aria-pressed={on} onPointerDown={onRun}>
      <ChevronsRight size={22} />
      跑
    </button>
  )
}

/** 靜音與全螢幕，電腦和手機共用 */
export function ScreenButtons({ lock = false }: { lock?: boolean }) {
  const [quiet, setQ] = useState(isQuiet)
  const [full, setFull] = useState(() => !!document.fullscreenElement)
  useEffect(() => {
    const update = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', update)
    return () => {
      document.removeEventListener('fullscreenchange', update)
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    }
  }, [])
  // Android 可以真的全螢幕並鎖定橫向；iPhone 不支援，按鈕不會出現
  const toggleFull = async () => {
    try {
      if (document.fullscreenElement) return await document.exitFullscreen()
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
      if (lock) await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape')
    } catch {
      // 不支援鎖定方向時，維持用畫面旋轉的方式橫向顯示
    }
  }
  return (
    <>
      <button
        className="hud-btn"
        aria-label={quiet ? '取消靜音' : '靜音'}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          setQuiet(!quiet)
          setQ(!quiet)
        }}
      >
        {quiet ? <VolumeX size={17} /> : <Volume2 size={17} />}
      </button>
      {document.fullscreenEnabled && (
        <button className="hud-btn" aria-label={full ? '離開全螢幕' : '全螢幕'} onMouseDown={(e) => e.preventDefault()} onClick={() => void toggleFull()}>
          {full ? <Minimize size={17} /> : <Maximize size={17} />}
        </button>
      )}
    </>
  )
}

/** 上方一排：離開、人數、星星、聊天、選單 */
export function HudTop({ stars, walking, unread, touch, onExit, onChat, onMenu }: {
  stars: number
  walking: number
  /** 沒打開聊天時收到幾則新訊息 */
  unread: number
  touch: boolean
  onExit: () => void
  onChat: () => void
  onMenu: () => void
}) {
  return (
    <div className="hud-top">
      <button className="hud-btn" onClick={onExit}>
        <LogOut size={16} /> 離開
      </button>
      <span className="hud-chip" title="街上的人數">
        <Users size={13} /> {walking}
      </span>
      <span className="hud-chip" title="收集到的星星">
        <Star size={13} /> {stars}/{STAR_TOTAL}
      </span>
      <span style={{ flex: 1 }} />
      {touch && (
        <button className="hud-btn" aria-label={unread ? `聊天，${unread} 則新訊息` : '聊天'} onClick={onChat}>
          <MessageCircle size={17} />
          {unread > 0 && <i className="hud-badge">{Math.min(unread, 99)}</i>}
        </button>
      )}
      <ScreenButtons lock={touch} />
      <button className="hud-btn" onMouseDown={(e) => e.preventDefault()} onClick={onMenu} aria-label="選單">
        <Menu size={17} /> <span className="fine-only">選單</span>
      </button>
    </div>
  )
}

/** 觸控操作，疊在畫面上的操作 */
export function StreetHud({
  rotated,
  top,
  sounds,
  onDir,
  onJump,
  running,
  onRun,
  onEmote,
  onPlay,
}: {
  rotated: boolean
  top: ReactNode
  sounds: StreetSound[]
  onDir: (dir: Dir, dz: Dir) => void
  onJump: () => void
  running: boolean
  onRun: () => void
  onEmote: (i: number) => void
  onPlay: (s: StreetSound) => void
}) {
  const [tab, setTab] = useState<'sound' | 'emote'>('sound')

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
      {top}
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
        <RunButton on={running} onRun={onRun} />
        <JumpButton onJump={onJump} />
      </div>
    </div>
  )
}
