import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { ArrowBigUp, ArrowLeft, ArrowRight, Flame, RotateCcw, Star, Users, WifiOff } from 'lucide-react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'
import { useUI } from '../lib/ui'
import { joinPrivate, type ChannelState } from '../lib/online'
import { playSound, useStreetSounds, type StreetSound } from '../lib/sounds'
import SoundBoard from '../components/SoundBoard'
import { createStreet, parseMove, COMBO_MS, EMOTES, STAR_TOTAL, type Person, type Street as Game } from '../lib/street'

const keyMap: Record<string, 'left' | 'right' | 'jump'> = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'jump',
  KeyW: 'jump',
  Space: 'jump',
}

const SOUND_GAP = 250 // 連打時最多每 0.25 秒送一次，合併期間按的次數

/** 夜城街道：橫向卷軸小遊戲，看得到其他在線成員走動 */
export default function Street() {
  const { profile } = useAuth()
  const me = profile!.id
  const online = useOutletContext<string[]>()
  const { toast } = useUI()
  const canvas = useRef<HTMLCanvasElement>(null)
  const game = useRef<Game | null>(null)
  const channel = useRef<RealtimeChannel | null>(null)
  const held = useRef({ left: false, right: false })
  const [state, setState] = useState<ChannelState>('joining')
  const [walking, setWalking] = useState<string[]>([])
  const [people, setPeople] = useState<Record<string, Person>>({ [me]: profile! })
  const [stars, setStars] = useState(0)
  const { sounds, error: soundError } = useStreetSounds()
  const active = useMemo(() => sounds?.filter((s) => s.active) ?? null, [sounds])
  const activeRef = useRef<StreetSound[]>([])
  useEffect(() => {
    activeRef.current = active ?? []
  }, [active])
  const combo = useRef({ n: 0, at: 0, queue: [] as string[], timer: undefined as ReturnType<typeof setTimeout> | undefined, sentAt: 0 })
  const [best, setBest] = useState(0)

  // 遊戲與連線
  useEffect(() => {
    const g = createStreet(canvas.current!, me, {
      move: (m) => void channel.current?.send({ type: 'broadcast', event: 'move', payload: { id: me, ...m } }),
      stars: setStars,
    })
    game.current = g
    const timers = new Set<ReturnType<typeof setTimeout>>()
    const leave = joinPrivate(
      'nc-street',
      me,
      (c) =>
        c
          .on('presence', { event: 'sync' }, () => setWalking(Object.keys(c.presenceState()).sort()))
          .on('presence', { event: 'join' }, ({ key }) => {
            if (key === me) return
            // 有人剛進來：告訴他我在哪裡，稍微錯開避免大家同時送
            const t = setTimeout(() => {
              timers.delete(t)
              g.sync()
            }, Math.random() * 600)
            timers.add(t)
          })
          .on('broadcast', { event: 'move' }, ({ payload }) => {
            const move = parseMove(payload)
            if (move && typeof payload.id === 'string') g.receiveMove(payload.id, move)
          })
          .on('broadcast', { event: 'emote' }, ({ payload }) => {
            if (typeof payload?.id === 'string') g.receiveEmote(payload.id, payload.i)
          })
          .on('broadcast', { event: 'sound' }, ({ payload }) => {
            const { id, n, s } = (payload ?? {}) as { id?: unknown; n?: unknown; s?: unknown }
            if (typeof id !== 'string' || id === me || !Array.isArray(s)) return
            // 只播後台清單裡的語音，每次最多 3 下
            const list = s
              .slice(-3)
              .map((x) => activeRef.current.find((a) => a.id === x))
              .filter((x) => x !== undefined)
            if (!list.length) return
            list.forEach((x, i) => void playSound(x, id, (i * SOUND_GAP) / 1000 / list.length).catch(() => {}))
            g.shout(id, list[list.length - 1].name, Math.min(Math.max(Math.floor(Number(n)) || 1, 1), 9999))
          }),
      (s, c) => {
        setState(s)
        channel.current = s === 'joined' ? c : null
        if (s === 'joined') g.sync()
        else setWalking([])
      },
    )
    return () => {
      timers.forEach(clearTimeout)
      channel.current = null
      leave()
      g.destroy()
      game.current = null
    }
  }, [me])

  const others = useMemo(() => walking.filter((id) => id !== me), [walking, me])
  const idle = useMemo(() => online.filter((id) => id !== me && !walking.includes(id)), [online, walking, me])
  useEffect(() => game.current?.setCrowd(others, idle), [others, idle])
  useEffect(() => game.current?.setPeople(Object.values(people)), [people])

  // 還沒看過的人才去查名字與頭像
  const asked = useRef(new Set([me]))
  useEffect(() => {
    const missing = [...others, ...idle].filter((id) => !asked.current.has(id))
    if (!missing.length) return
    missing.forEach((id) => asked.current.add(id))
    void supabase
      .from('profiles')
      .select('id,display_name,avatar_url')
      .in('id', missing)
      .then(({ data, error }) => {
        if (error) missing.forEach((id) => asked.current.delete(id))
        else setPeople((p) => ({ ...p, ...Object.fromEntries((data as Person[]).map((x) => [x.id, x])) }))
      })
  }, [others, idle])

  const press = (key: 'left' | 'right', down: boolean) => {
    held.current[key] = down
    const { left, right } = held.current
    game.current?.setDir(left === right ? 0 : left ? -1 : 1)
  }
  const emote = (i: number) => {
    game.current?.emote(i)
    void channel.current?.send({ type: 'broadcast', event: 'emote', payload: { id: me, i } })
  }

  const shout = useCallback(
    (s: StreetSound) => {
      const c = combo.current
      const now = Date.now()
      c.n = now - c.at < COMBO_MS ? c.n + 1 : 1
      c.at = now
      setBest((b) => Math.max(b, c.n))
      game.current?.shout(me, s.name, c.n)
      playSound(s, me).catch(() => toast(`「${s.name}」無法播放`, 'error'))
      c.queue.push(s.id)
      const flush = () => {
        c.timer = undefined
        c.sentAt = Date.now()
        void channel.current?.send({ type: 'broadcast', event: 'sound', payload: { id: me, n: c.n, s: c.queue.slice(-3) } })
        c.queue = []
      }
      c.timer ??= setTimeout(flush, Math.max(0, c.sentAt + SOUND_GAP - now))
    },
    [me, toast],
  )
  useEffect(() => {
    const c = combo.current
    return () => {
      clearTimeout(c.timer)
      c.timer = undefined
    }
  }, [])

  // 鍵盤：打字或開著視窗時不搶按鍵
  const act = useRef({ press, emote })
  useEffect(() => {
    act.current = { press, emote }
  })
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if ((e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable="true"]')) return
      if (document.querySelector('.modal-backdrop')) return
      const key = keyMap[e.code]
      if (key) {
        e.preventDefault()
        if (key !== 'jump') act.current.press(key, true)
        else if (!e.repeat) game.current?.jump()
      } else if (!e.repeat && /^[1-5]$/.test(e.key)) act.current.emote(Number(e.key) - 1)
    }
    const onUp = (e: KeyboardEvent) => {
      const key = keyMap[e.code]
      if (key === 'left' || key === 'right') act.current.press(key, false)
    }
    // 切走視窗時停下來，不然角色會一直走
    const stop = () => {
      if (!held.current.left && !held.current.right) return
      act.current.press('left', false)
      act.current.press('right', false)
      game.current?.sync()
    }
    const onHide = () => document.hidden && stop()
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', stop)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', stop)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [])

  useEffect(() => {
    if (stars === STAR_TOTAL) toast('🎉 整條街的星星都被你收集完了！')
  }, [stars, toast])

  const hold = (key: 'left' | 'right') => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.currentTarget.setPointerCapture(e.pointerId)
      press(key, true)
    },
    onPointerUp: () => press(key, false),
    onPointerCancel: () => press(key, false),
    onLostPointerCapture: () => press(key, false),
  })
  const nameOf = (id: string) => people[id]?.display_name ?? '…'

  return (
    <div className="page street">
      <div className="page-head">
        <div>
          <h1>夜城街道</h1>
          <p className="muted sub">
            <span className="fine-only">← → 或 A D 走路，空白鍵跳躍，數字鍵 1–5 做表情，Z X C… 播語音</span>
            <span className="coarse-only">按住下方箭頭走路，右邊按鈕跳躍</span>
          </p>
        </div>
        <div className="row-left">
          {best > 1 && (
            <span className="chip" title="這次進來的最高連擊">
              <Flame size={13} /> 最高 {best} 連擊
            </span>
          )}
          <span className="chip">
            <Star size={13} /> {stars} / {STAR_TOTAL}
          </span>
          {stars > 0 && (
            <button className="ghost small" onClick={() => game.current?.resetStars()}>
              <RotateCcw size={13} /> 重新收集
            </button>
          )}
        </div>
      </div>

      {state === 'denied' && (
        <p className="street-note">
          <WifiOff size={15} /> 多人連線還沒開啟（請管理員先執行 0029 的 SQL），目前可以自己先逛逛。
        </p>
      )}
      <canvas ref={canvas} className="street-canvas" role="img" aria-label="夜城街道遊戲畫面" />

      <div className="street-controls" onContextMenu={(e) => e.preventDefault()}>
        <div className="street-pad coarse-pad">
          <button className="ghost" aria-label="往左走" {...hold('left')}>
            <ArrowLeft size={26} />
          </button>
          <button className="ghost" aria-label="往右走" {...hold('right')}>
            <ArrowRight size={26} />
          </button>
        </div>
        <div className="street-emotes">
          {EMOTES.map((e, i) => (
            <button
              key={e}
              className="ghost"
              aria-label={`表情 ${e}`}
              onPointerDown={(ev) => ev.button === 0 && emote(i)}
              onMouseDown={(ev) => ev.preventDefault()}
              onClick={(ev) => ev.detail === 0 && emote(i)}
            >
              {e}
            </button>
          ))}
        </div>
        <div className="street-pad coarse-pad">
          <button aria-label="跳" onPointerDown={() => game.current?.jump()}>
            <ArrowBigUp size={26} />
          </button>
        </div>
      </div>

      <SoundBoard sounds={active} error={soundError} admin={profile!.role === 'admin'} onPlay={shout} />

      <div className="street-people">
        <Users size={15} className="muted" />
        {state === 'joining' && <span className="muted">連線中…</span>}
        <span className="chip on">{nameOf(me)}（你）</span>
        {others.map((id) => (
          <span key={id} className="chip on">
            {nameOf(id)}
          </span>
        ))}
        {idle.map((id) => (
          <span key={id} className="chip" title="在線，但沒有在街上">
            💤 {nameOf(id)}
          </span>
        ))}
        {state === 'joined' && !others.length && !idle.length && <span className="muted">目前只有你在線</span>}
      </div>
    </div>
  )
}
