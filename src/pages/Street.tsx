import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { CalendarClock, Clock, Flame, MapPin, RotateCcw, Smartphone, Star, TriangleAlert, Users, VolumeX, WifiOff } from 'lucide-react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'
import { useUI } from '../lib/ui'
import { joinPrivate, type ChannelState } from '../lib/online'
import { duration, formatDateTime } from '../lib/date'
import { useStreetRecorder } from '../lib/streetStats'
import { useStreetLooks } from '../lib/streetLooks'
import { useStreetEvent } from '../lib/streetEvent'
import { useStreetMutes } from '../lib/streetMutes'
import { freshText, syncBadges } from '../lib/badges'
import { playSound, useStreetSounds, type StreetSound } from '../lib/sounds'
import SausageBoard from '../components/SausageBoard'
import SoundBoard from '../components/SoundBoard'
import StreetMuteDialog from '../components/StreetMuteDialog'
import { JumpButton, Joystick, StreetHud, useMedia } from '../components/StreetTouch'
import { createStreet, parseMove, COMBO_MS, EMOTES, FEAST_COMBO, STAR_TOTAL, type Dir, type Person, type Street as Game } from '../lib/street'

type Way = 'left' | 'right' | 'up' | 'down'
const keyMap: Record<string, Way | 'jump'> = {
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  Space: 'jump',
}

const SOUND_GAP = 250 // 連打時最多每 0.25 秒送一次，合併期間按的次數

/** 夜城街道：2.5D 小鎮，看得到其他在線成員走動 */
export default function Street() {
  const { profile, session } = useAuth()
  const me = profile!.id
  const online = useOutletContext<string[]>()
  const { toast } = useUI()
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<HTMLCanvasElement>(null)
  const [broken, setBroken] = useState(false) // 瀏覽器開不了 3D
  const game = useRef<Game | null>(null)
  const channel = useRef<RealtimeChannel | null>(null)
  const held = useRef({ left: false, right: false, up: false, down: false })
  const [state, setState] = useState<ChannelState>('joining')
  const [walking, setWalking] = useState<string[]>([])
  const [people, setPeople] = useState<Record<string, Person>>({ [me]: profile! })
  const [stars, setStars] = useState(0)
  const { total, eat } = useStreetRecorder(me, session?.access_token)
  const { looks, reload: reloadLooks } = useStreetLooks()
  const { live, next, roast } = useStreetEvent()
  const [near, setNear] = useState(false)
  const admin = profile!.role === 'admin'
  const { mutes, muted, error: muteError, reload: reloadMutes } = useStreetMutes()
  const myMute = mutes.find((m) => m.user_id === me)
  const [muting, setMuting] = useState<string | null>(null) // 開著禁聲視窗；內容是先選好的人，空字串＝還沒選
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
    let g: Game
    try {
      g = createStreet(canvas.current!, stage.current!, me, {
        move: (m) => void channel.current?.send({ type: 'broadcast', event: 'move', payload: { id: me, ...m } }),
        stars: setStars,
        eat,
        near: setNear,
        roast,
      })
    } catch (e) {
      console.error(e)
      setBroken(true)
      return
    }
    game.current = g
    const feasts = new Map<string, number>()
    const timers = new Set<ReturnType<typeof setTimeout>>()
    // 有人進來或搬了裝飾：重讀一次外觀，合併連續的變動
    let lookTimer: ReturnType<typeof setTimeout> | undefined
    const refreshLooks = () => {
      clearTimeout(lookTimer)
      lookTimer = setTimeout(() => void reloadLooks(), 1000 + Math.random() * 1000)
    }
    // 管理員改了禁聲名單：錯開重讀，避免大家同時查詢
    let muteTimer: ReturnType<typeof setTimeout> | undefined
    const refreshMutes = () => {
      muteTimer ??= setTimeout(() => {
        muteTimer = undefined
        void reloadMutes()
      }, Math.random() * 1000)
    }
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
            refreshLooks()
          })
          .on('broadcast', { event: 'look' }, refreshLooks)
          .on('broadcast', { event: 'mute' }, refreshMutes)
          .on('broadcast', { event: 'move' }, ({ payload }) => {
            const move = parseMove(payload)
            if (move && typeof payload.id === 'string') g.receiveMove(payload.id, move)
          })
          .on('broadcast', { event: 'emote' }, ({ payload }) => {
            if (typeof payload?.id === 'string' && !muted.current.has(payload.id)) g.receiveEmote(payload.id, payload.i)
          })
          .on('broadcast', { event: 'feast' }, ({ payload }) => {
            // 100 連擊不可能這麼快再來一次，太密集的不理會
            const id = payload?.id
            if (typeof id !== 'string' || id === me || muted.current.has(id)) return
            if (Date.now() - (feasts.get(id) ?? 0) < 5000) return
            feasts.set(id, Date.now())
            g.feast()
          })
          .on('broadcast', { event: 'sound' }, ({ payload }) => {
            const { id, n, s } = (payload ?? {}) as { id?: unknown; n?: unknown; s?: unknown }
            if (typeof id !== 'string' || id === me || muted.current.has(id) || !Array.isArray(s)) return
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
      clearTimeout(lookTimer)
      clearTimeout(muteTimer)
      channel.current = null
      leave()
      g.destroy()
      game.current = null
    }
  }, [me, eat, roast, reloadLooks, reloadMutes, muted])

  // 限時活動；巨大香腸烤好的那一刻，全街一起進入香腸時刻
  const roasting = useRef<string | null>(null)
  useEffect(() => {
    game.current?.setEvent(live)
    if (!live?.goal) return
    if (live.total < live.goal) roasting.current = live.id
    else if (roasting.current === live.id) {
      roasting.current = null
      game.current?.feast()
      toast('🎉 巨大香腸烤好了！')
    }
  }, [live, toast])

  // 新徽章：進來時、之後每 3 分鐘檢查一次
  useEffect(() => {
    const check = () =>
      void syncBadges().then((r) => {
        if (r) freshText(r).forEach((t) => toast(t))
      })
    const first = setTimeout(check, 3000)
    const timer = setInterval(() => !document.hidden && check(), 180_000)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [toast])

  const others = useMemo(() => walking.filter((id) => id !== me), [walking, me])
  const idle = useMemo(() => online.filter((id) => id !== me && !walking.includes(id)), [online, walking, me])
  useEffect(() => game.current?.setCrowd(others, idle), [others, idle])
  useEffect(() => {
    const by = new Map(looks.map((l) => [l.user_id, l]))
    game.current?.setPeople(Object.values(people).map((p) => ({ ...p, look: by.get(p.id) })))
  }, [people, looks])
  useEffect(() => {
    game.current?.setDecors(
      looks.flatMap((l) => (l.decor && l.decor_x !== null ? [{ code: l.decor, x: l.decor_x, label: l.name }] : [])),
    )
  }, [looks])
  const placeDecor = async () => {
    const { error } = await supabase.rpc('shop_place_decor', { p_x: game.current?.position() ?? null })
    if (error) return toast(error.message, 'error')
    toast('裝飾搬到這裡了')
    void reloadLooks()
    void channel.current?.send({ type: 'broadcast', event: 'look', payload: {} })
  }
  const hasDecor = looks.some((l) => l.user_id === me && l.decor)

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

  const press = (key: Way, on: boolean) => {
    held.current[key] = on
    const { left, right, up, down } = held.current
    game.current?.setDir(left === right ? 0 : left ? -1 : 1, up === down ? 0 : up ? -1 : 1)
  }
  // 被禁聲時按語音或表情：提醒一下，連按不重複跳
  const warnedAt = useRef(-Infinity)
  const silenced = useCallback(() => {
    if (!muted.current.has(me)) return false
    if (performance.now() - warnedAt.current > 4000) {
      warnedAt.current = performance.now()
      toast('你目前被禁聲，不能播語音和發表情', 'error')
    }
    return true
  }, [me, muted, toast])
  const wasMuted = useRef(false)
  useEffect(() => {
    if (!!myMute === wasMuted.current) return
    wasMuted.current = !!myMute
    if (myMute) toast('你被管理員禁聲了，還是可以在街上走動', 'info')
    else toast('禁聲結束，可以播語音和發表情了')
  }, [myMute, toast])
  const mutesChanged = async () => {
    void channel.current?.send({ type: 'broadcast', event: 'mute', payload: {} })
    await reloadMutes()
  }
  const closeMuting = useCallback(() => setMuting(null), [])

  const emote = (i: number) => {
    if (silenced()) return
    game.current?.emote(i)
    void channel.current?.send({ type: 'broadcast', event: 'emote', payload: { id: me, i } })
  }

  const shout = useCallback(
    (s: StreetSound) => {
      if (silenced()) return
      const c = combo.current
      const now = Date.now()
      c.n = now - c.at < COMBO_MS ? c.n + 1 : 1
      c.at = now
      setBest((b) => Math.max(b, c.n))
      game.current?.shout(me, s.name, c.n)
      if (c.n % FEAST_COMBO === 0) {
        game.current?.feast()
        void channel.current?.send({ type: 'broadcast', event: 'feast', payload: { id: me } })
      }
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
    [me, toast, silenced],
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
      } else if (e.code === 'KeyE') {
        if (!e.repeat) game.current?.roast()
      } else if (!e.repeat && /^[1-5]$/.test(e.key)) act.current.emote(Number(e.key) - 1)
    }
    const onUp = (e: KeyboardEvent) => {
      const key = keyMap[e.code]
      if (key && key !== 'jump') act.current.press(key, false)
    }
    // 切走視窗時停下來，不然角色會一直走
    const stop = () => {
      if (!Object.values(held.current).some(Boolean)) return
      for (const key of ['left', 'right', 'up', 'down'] as const) act.current.press(key, false)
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

  const steer = (dir: Dir, dz: Dir) => {
    held.current = { left: dir < 0, right: dir > 0, up: dz < 0, down: dz > 0 }
    game.current?.setDir(dir, dz)
  }
  const jump = () => game.current?.jump()
  const turn = () => game.current?.roast()

  // 手機：橫向滿版。手機直拿時把畫面轉 90 度，所以鎖定直向也能玩
  const phone = useMedia('(pointer: coarse) and (max-width: 640px), (pointer: coarse) and (max-height: 500px)')
  const portrait = useMedia('(orientation: portrait)')
  const [left, setLeft] = useState(false)
  const immersive = phone && !left
  useEffect(() => {
    if (!immersive) return
    document.documentElement.classList.add('street-lock')
    return () => document.documentElement.classList.remove('street-lock')
  }, [immersive])

  const nameOf = (id: string) => people[id]?.display_name ?? '…'

  return (
    <div className={`page street ${immersive ? 'immersive' : ''}`}>
      <div className="page-head">
        <div>
          <h1>夜城街道</h1>
          <p className="muted sub">
            <span className="fine-only">方向鍵或 W A S D 走路，空白鍵跳躍，數字鍵 1–5 做表情，Z X C… 播語音</span>
            <span className="coarse-only">推動搖桿走路，右邊按鈕跳躍</span>
          </p>
        </div>
        <div className="row-left">
          {phone && (
            <button className="small" onClick={() => setLeft(false)}>
              <Smartphone size={14} style={{ transform: 'rotate(90deg)' }} /> 橫向遊玩
            </button>
          )}
          {total && (
            <>
              <span className="chip" title="你在夜城街道累計停留的時間">
                <Clock size={13} /> 累計 {duration(total.seconds)}
              </span>
              <span className="chip" title="你在夜城街道吃過的香腸">
                🌭 吃過 {total.sausages.toLocaleString('zh-TW')} 根
              </span>
            </>
          )}
          {best > 1 && (
            <span className="chip" title="這次進來的最高連擊">
              <Flame size={13} /> 最高 {best} 連擊
            </span>
          )}
          <span className="chip">
            <Star size={13} /> {stars} / {STAR_TOTAL}
          </span>
          {hasDecor && (
            <button className="ghost small" title="把你的街道裝飾搬到這附近的路邊" onClick={() => void placeDecor()}>
              <MapPin size={13} /> 裝飾搬到這裡
            </button>
          )}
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
      {broken && (
        <p className="street-note">
          <TriangleAlert size={15} /> 這個瀏覽器沒辦法顯示 3D 畫面。請更新瀏覽器，或在瀏覽器設定裡開啟「硬體加速」後重新整理。
        </p>
      )}
      {myMute && (
        <p className="street-note">
          <VolumeX size={15} /> 你被管理員禁聲
          {myMute.until ? `到 ${formatDateTime(myMute.until)}` : '，直到管理員解除'}，暫時不能播語音和發表情。
          {myMute.reason && `原因：${myMute.reason}`}
        </p>
      )}
      {!live && next && (
        <p className="street-note next">
          <CalendarClock size={15} /> 下一場活動：{next.name}，{formatDateTime(next.starts_at)} 開始
        </p>
      )}
      <div className={`street-stage ${immersive && portrait ? 'rotated' : ''}`}>
        <canvas ref={stage} className="street-canvas street-3d" aria-hidden="true" />
        <canvas ref={canvas} className="street-canvas" role="img" aria-label="夜城街道遊戲畫面" />
        {immersive && (
          <StreetHud
            rotated={portrait}
            stars={stars}
            sausages={total?.sausages}
            best={best}
            walking={others.length + 1}
            sounds={active ?? []}
            onDir={steer}
            onJump={jump}
            onEmote={emote}
            onPlay={shout}
            onExit={() => setLeft(true)}
          />
        )}
        {near && (
          <button className="roast-btn" onPointerDown={turn} onClick={(e) => e.detail === 0 && turn()}>
            🔥 翻面{!immersive && <kbd className="fine-only">E</kbd>}
          </button>
        )}
      </div>

      <div className="street-controls" onContextMenu={(e) => e.preventDefault()}>
        <div className="street-pad">{!immersive && <Joystick onDir={steer} />}</div>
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
        <div className="street-pad">
          <JumpButton onJump={jump} />
        </div>
      </div>

      <SoundBoard sounds={active} error={soundError} admin={admin} onPlay={shout} />

      <div className="street-people">
        <Users size={15} className="muted" />
        {state === 'joining' && <span className="muted">連線中…</span>}
        <span className="chip on">{nameOf(me)}（你）</span>
        {[...others, ...idle].map((id) => {
          const here = others.includes(id)
          const cls = `chip ${here ? 'on' : ''}`
          const text = `${here ? '' : '💤 '}${nameOf(id)}`
          return admin ? (
            <button key={id} className={cls} title="禁聲或解除" onClick={() => setMuting(id)}>
              {mutes.some((m) => m.user_id === id) && '🔇 '}
              {text}
            </button>
          ) : (
            <span key={id} className={cls} title={here ? undefined : '在線，但沒有在街上'}>
              {text}
            </span>
          )
        })}
        {state === 'joined' && !others.length && !idle.length && <span className="muted">目前只有你在線</span>}
        {admin && (
          <button className="ghost small mute-open" onClick={() => setMuting('')}>
            <VolumeX size={14} /> 禁聲{mutes.length > 0 && `（${mutes.length}）`}
          </button>
        )}
      </div>
      {muting !== null && (
        <StreetMuteDialog
          target={muting}
          online={online}
          mutes={mutes}
          loadError={muteError}
          onChanged={mutesChanged}
          onClose={closeMuting}
        />
      )}

      <SausageBoard />
    </div>
  )
}
