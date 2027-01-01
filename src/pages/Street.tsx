import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarClock, TriangleAlert, VolumeX, WifiOff, X } from 'lucide-react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'
import { useUI } from '../lib/ui'
import { joinPrivate, useOnline, type ChannelState } from '../lib/online'
import { formatDateTime } from '../lib/date'
import { useStreetRecorder } from '../lib/streetStats'
import { decorInfo } from '../lib/streetDecorInfo'
import { useStreetLooks } from '../lib/streetLooks'
import { useStreetEvent } from '../lib/streetEvent'
import { useStreetMutes } from '../lib/streetMutes'
import { freshText, syncBadges } from '../lib/badges'
import { playSound, useAudioUnlock, useStreetSounds, type StreetSound } from '../lib/sounds'
import { createStreetAudio, type StreetAudio } from '../lib/streetAudio'
import { useStreetChat, type ChatLine } from '../lib/streetChat'
import { chatPlain, mentions, useChatEvents } from '../lib/streetChatTags'
import { isPlaying, useStreetTag } from '../lib/streetTag'
import { useStreetSpots, type StreetSpot } from '../lib/streetSpots'
import { useStreetAvatars } from '../lib/streetAvatars'
import { useStreetDolls } from '../lib/streetDolls'
import { useRoomView, useStreetFloors, type Floor } from '../lib/streetFloors'
import { HELPER } from '../lib/streetZones'
import { maps, savedMap, saveMap, type MapKey } from '../lib/streetMaps'
import { sortNotices, useStreetNotices } from '../lib/streetNotices'
import '../components/pet/pet.css'
import { freeKeys } from '../lib/streetKeys'
import SoundBoard from '../components/SoundBoard'
import StreetChat from '../components/StreetChat'
import StreetMenu from '../components/StreetMenu'
import StreetMuteDialog from '../components/StreetMuteDialog'
import StreetTagBar from '../components/StreetTagBar'
import StreetSpotForm from '../components/StreetSpotForm'
import UpdateBanner from '../components/UpdateBanner'
import { HudTop, StreetHud, useMedia } from '../components/StreetTouch'
import type { RoomView } from '../lib/streetRoom'
import { LOBBY } from '../lib/streetWorld'
import { createStreet, parseMove, COMBO_MS, EMOTES, FEAST_COMBO, STAR_TOTAL, type Decor, type Dir, type Person, type Place, type Street as Game } from '../lib/street'
import { plainText } from '../lib/markdown'

const PetChat = lazy(() => import('../components/pet/PetChat'))
const StreetAvatarDialog = lazy(() => import('../components/StreetAvatarDialog'))
const StreetDollDialog = lazy(() => import('../components/StreetDollDialog'))
const StreetLift = lazy(() => import('../components/StreetLift'))
const StreetFloorPanel = lazy(() => import('../components/StreetFloorPanel'))
const StreetFloorForm = lazy(() => import('../components/StreetFloorForm'))
const StreetNoticePanel = lazy(() => import('../components/StreetBoardPanel').then((m) => ({ default: m.StreetNoticePanel })))
const StreetChannelPanel = lazy(() => import('../components/StreetBoardPanel').then((m) => ({ default: m.StreetChannelPanel })))
const StreetSpotPanel = lazy(() => import('../components/StreetSpotPanel'))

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

/** 開發者大樓的一樓大廳，不屬於任何人 */
const lobby: RoomView = { floor: LOBBY, name: '一樓大廳', owner: '', ownerName: '', theme: 'lobby', props: [], games: [], links: 0, npc: null }
const RUN_KEEP = 'nc_street_run' // 手機的跑步開關，記住上次的選擇

const POKE_GAP = 900 // 和裝飾互動，最多多久一次
const SOUND_GAP = 250 // 連打時最多每 0.25 秒送一次，合併期間按的次數

/** AI 的回答帶有 Markdown 符號，放進頭上的泡泡前先拿掉 */
const plain = (text: string) => text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*#`>_]/g, '').replace(/\s+/g, ' ').trim()

/** 街道上的連結都開新分頁，人留在街上。包含面板、聊天和 AI 回答裡的連結 */
const openTab = (e: MouseEvent) => {
  if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
  const a = (e.target as Element).closest<HTMLAnchorElement>('a[href]')
  if (!a || a.target === '_blank' || a.hasAttribute('download') || !/^https?:$/.test(a.protocol)) return
  e.preventDefault()
  window.open(a.href, '_blank', 'noopener')
}

/** 夜城街道：2.5D 小鎮，看得到其他在線成員走動。整頁都是遊戲，不放在 Layout 裡 */
export default function Street() {
  const { profile, session } = useAuth()
  const me = profile!.id
  const online = useOnline(me)
  const navigate = useNavigate()
  const { toast } = useUI()
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<HTMLCanvasElement>(null)
  const [broken, setBroken] = useState(false) // 瀏覽器開不了 3D
  const game = useRef<Game | null>(null)
  const channel = useRef<RealtimeChannel | null>(null)
  const stop = useRef(() => {}) // 放開所有方向鍵
  const held = useRef({ left: false, right: false, up: false, down: false })
  const [state, setState] = useState<ChannelState>('joining')
  const [walking, setWalking] = useState<string[]>([])
  const [people, setPeople] = useState<Record<string, Person>>({ [me]: profile! })
  const [stars, setStars] = useState(0)
  const { total, eat } = useStreetRecorder(me, session?.access_token)
  const { looks, reload: reloadLooks } = useStreetLooks()
  const { live, next, roast } = useStreetEvent()
  const [near, setNear] = useState(false)
  const { game: tag, missing: noTag, take: takeTag, call: callTag, close: closeTag } = useStreetTag(me)
  const admin = profile!.role === 'admin'
  const staff = admin || profile!.role === 'member'
  const { mutes, muted, error: muteError, reload: reloadMutes } = useStreetMutes()
  const myMute = mutes.find((m) => m.user_id === me)
  const [muting, setMuting] = useState<string | null>(null) // 開著禁聲視窗；內容是先選好的人，空字串＝還沒選
  const { sounds, error: soundError } = useStreetSounds()
  const active = useMemo(() => sounds?.filter((s) => s.active) ?? null, [sounds])
  const activeRef = useRef<StreetSound[]>([])
  useEffect(() => {
    activeRef.current = active ?? []
  }, [active])
  const audio = useRef<StreetAudio | null>(null)
  const canHear = useAudioUnlock()
  const { spots, error: spotError, reload: reloadSpots } = useStreetSpots()
  const [atSpot, setAtSpot] = useState<string | null>(null) // 站在哪個佈告欄前面
  const [atDecor, setAtDecor] = useState<Decor | null>(null) // 站在誰的裝飾旁邊
  const [reading, setReading] = useState<string | null>(null) // 打開哪個佈告欄
  const [editing, setEditing] = useState<StreetSpot | 'new' | null>(null)
  const [helping, setHelping] = useState(false) // 正在和小腸腸聊天
  const avatars = useStreetAvatars(me)
  const dolls = useStreetDolls(me)
  const [styling, setStyling] = useState(false) // 開著「編輯像素角色」
  const [dressing, setDressing] = useState(false) // 開著「我的街道角色」
  const { floors, missing: noFloors, changed: floorsChanged, call: callFloor } = useStreetFloors()
  const [atPlace, setAtPlace] = useState<Place | null>(null) // 站在大門、傳送台、海報或連結架前面
  const [level, setLevel] = useState<number | null>(null) // 在開發者大樓幾樓；null＝在街上
  const [lift, setLift] = useState<Map<number, number> | null>(null) // 開著傳送台；內容是每層有幾個人
  const [touring, setTouring] = useState<{ game: number | null } | null>(null) // 打開這一層的介紹
  const [decorating, setDecorating] = useState<{ floor: Floor | null; owner: string } | null>(null)
  const floor = floors.find((f) => f.floor === level)
  const ownRoom = useRoomView(floor)
  const room = level === LOBBY ? lobby : ownRoom
  const [mapKey, setMapKey] = useState(savedMap)
  const mapNow = useRef(mapKey)
  const notices = useStreetNotices()
  const boards = useMemo(() => sortNotices(notices), [notices])
  const [board, setBoard] = useState<'pinned' | 'news' | 'channels' | null>(null) // 打開霓虹街區的哪塊牌子
  const [menu, setMenu] = useState(false)
  const [chatting, setChatting] = useState(false)
  const [unread, setUnread] = useState(0)
  const chatOpen = useRef(false)
  useEffect(() => {
    chatOpen.current = chatting
    if (chatting) setUnread(0)
  }, [chatting])
  const combo = useRef({ n: 0, at: 0, queue: [] as string[], timer: undefined as ReturnType<typeof setTimeout> | undefined, sentAt: 0 })
  const [best, setBest] = useState(0)

  // 遊戲與連線
  useEffect(() => {
    let g: Game
    try {
      g = createStreet(canvas.current!, stage.current!, me, mapNow.current, {
        move: (m) => void channel.current?.send({ type: 'broadcast', event: 'move', payload: { id: me, ...m } }),
        stars: setStars,
        eat,
        near: setNear,
        roast,
        spot: setAtSpot,
        place: setAtPlace,
        decor: setAtDecor,
        caught: (id) => void callTag('catch', { p_target: id }).catch(() => {}),
        sound: (kind) => audio.current?.play(kind),
        at: (x, z) => audio.current?.at(x, z),
      })
    } catch (e) {
      console.error(e)
      setBroken(true)
      return
    }
    game.current = g
    const sound = createStreetAudio()
    audio.current = sound
    const feasts = new Map<string, number>()
    const pokes = new Map<string, number>()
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
          .on('broadcast', { event: 'poke' }, ({ payload }) => {
            const { id, d, r } = (payload ?? {}) as { id?: unknown; d?: unknown; r?: unknown }
            if (typeof id !== 'string' || id === me || muted.current.has(id) || typeof d !== 'string') return
            // 正常玩不會這麼快，太密集的不理會
            if (Date.now() - (pokes.get(id) ?? 0) < POKE_GAP / 2) return
            pokes.set(id, Date.now())
            g.poke(d, Math.min(Math.max(Math.floor(Number(r)) || 0, 0), 9999))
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
      sound.destroy()
      audio.current = null
      g.destroy()
      game.current = null
    }
  }, [me, eat, roast, reloadLooks, reloadMutes, muted, callTag])

  // 鬼抓人：告訴遊戲誰是鬼；有人被抓到時出聲提醒
  const lastTag = useRef(tag)
  useEffect(() => {
    const old = lastTag.current
    lastTag.current = tag
    game.current?.setTag(tag && isPlaying(tag) ? { oni: new Map(tag.players.map((p) => [p.id, p.oni])), hideAt: tag.hideAt, endAt: tag.endAt } : null)
    // 躲藏點都在原版街道，參加的人要在同一張地圖才抓得到；中途重新整理回來也一樣
    if (isPlaying(tag) && tag?.players.some((p) => p.id === me)) setMapKey('classic')
    if (!tag || tag.id !== old?.id) return
    const was = new Map(old.players.map((p) => [p.id, p.oni]))
    const fresh = tag.players.filter((p) => p.oni && was.get(p.id) === false)
    if (tag.phase !== old.phase || fresh.length) audio.current?.play('gong')
    if (old.phase === 'lobby') {
      if (tag.phase !== 'hide') return
      stop.current()
      // 只在街上躲，不能躲進大樓
      if (isPlaying(tag) && tag.players.some((p) => p.id === me)) setLevel(null)
    } else if (fresh.some((p) => p.id === me)) toast('👹 你被抓到了，現在你也是鬼！', 'error')
    else if (fresh.length) toast(`👹 ${fresh.map((p) => p.name).join('、')} 被抓到了`, 'info')
  }, [tag, me, toast])
  const tagDo = (...args: Parameters<typeof callTag>) => callTag(...args).catch((e: Error) => toast(e.message, 'error'))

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

  // 聊天：說話的人頭上冒出泡泡
  const heard = useCallback(
    (l: ChatLine) => {
      if (l.user_id !== me && muted.current.has(l.user_id)) return
      game.current?.say(l.user_id, chatPlain(l.body))
      audio.current?.play('chat')
      if (l.user_id === me || chatOpen.current) return
      setUnread((n) => n + 1)
      if (mentions(l.body, me)) toast(`${l.name ?? '有人'} 在聊天中提到你`, 'info')
    },
    [me, muted, toast],
  )
  const unheard = useCallback((l: ChatLine) => game.current?.say(l.user_id, ''), [])
  const chat = useStreetChat(me, heard, unheard, takeTag, floorsChanged, avatars.changed, dolls.changed)
  const { events: chatEvents, missing: noChatTags } = useChatEvents()
  const lines = useMemo(() => {
    const hide = new Set(mutes.map((m) => m.user_id))
    return chat.lines.filter((l) => l.user_id === me || !hide.has(l.user_id))
  }, [chat.lines, mutes, me])

  useEffect(() => game.current?.setSpots(spots), [spots])

  const others = useMemo(() => walking.filter((id) => id !== me), [walking, me])
  const hereNow = useMemo(() => others.flatMap((id) => people[id] ?? []), [others, people])
  const idle = useMemo(() => online.filter((id) => id !== me && !walking.includes(id)), [online, walking, me])
  useEffect(() => game.current?.setCrowd(others, idle), [others, idle])
  useEffect(() => {
    const by = new Map(looks.map((l) => [l.user_id, l]))
    game.current?.setPeople(Object.values(people).map((p) => ({ ...p, look: by.get(p.id) })))
  }, [people, looks])
  useEffect(() => {
    game.current?.setDecors(
      looks.flatMap((l) => (l.decor && l.decor_x !== null ? [{ id: l.user_id, code: l.decor, x: l.decor_x, label: l.name }] : [])),
    )
  }, [looks])
  const placeDecor = async () => {
    const { error } = await supabase.rpc('shop_place_decor', { p_x: game.current?.position() ?? null })
    if (error) return toast(error.message, 'error')
    toast('裝飾搬到這裡了')
    void reloadLooks()
    void channel.current?.send({ type: 'broadcast', event: 'look', payload: {} })
  }
  // 傳送換樓層、這一層的內容更新、或主人退租時回到街上
  const inRoom = useRef<number | null>(null)
  useEffect(() => {
    const g = game.current
    if (!g) return
    if (room && inRoom.current === room.floor) return g.setRoom(room)
    const to = room?.floor ?? null
    if (to === inRoom.current) return
    inRoom.current = to
    g.enter(room)
    if (level !== null && !room) setLevel(null)
  }, [room, level])
  // 換地圖：放在進出大樓的後面，同時離開大樓時才會站在新地圖的起點
  useEffect(() => {
    mapNow.current = mapKey
    game.current?.travel(mapKey)
  }, [mapKey])
  useEffect(() => {
    game.current?.setNotices({ pinned: boards.pinned.map((n) => n.title), news: boards.news.map((n) => n.title) })
  }, [boards, mapKey])
  const travel = (key: MapKey) => {
    setMenu(false)
    if (key === mapKey) return
    if (tag && isPlaying(tag) && tag.players.some((p) => p.id === me)) return toast('鬼抓人進行中，結束後才能換地圖', 'info')
    stop.current()
    audio.current?.play('bell')
    saveMap(key)
    setLevel(null)
    setMapKey(key)
    toast(`來到${maps[key].name}了`)
  }
  useEffect(() => game.current?.setDolls(dolls.list), [dolls.list])
  useEffect(() => game.current?.setAvatars(avatars.specs), [avatars.specs])
  const hasDecor = looks.some((l) => l.user_id === me && l.decor)

  // 進街道後才查到新的伺服器暱稱時，自己頭上的名字也要跟著換
  useEffect(() => {
    if (profile) setPeople((p) => ({ ...p, [profile.id]: profile }))
  }, [profile])

  // 還沒看過的人才去查名字與頭像
  const asked = useRef(new Set([me]))
  useEffect(() => {
    const missing = [...others, ...idle, ...(floor ? [floor.owner] : [])].filter((id) => !asked.current.has(id))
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
  }, [others, idle, floor])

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
      toast('你目前被禁聲，不能聊天、播語音和發表情', 'error')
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
    audio.current?.play('emote')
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
  const spot = spots.find((s) => s.id === atSpot)
  const look = () => {
    if (!spot) return
    stop.current()
    audio.current?.play('open')
    setReading(spot.id)
  }
  // 和裝飾互動：街上的人看到同一個結果。被禁聲的人自己玩得到，但不會打擾別人
  const pokedAt = useRef(-Infinity)
  const pokeAt = (id: string) => {
    if (performance.now() - pokedAt.current < POKE_GAP) return
    pokedAt.current = performance.now()
    const r = Math.floor(Math.random() * 10000)
    game.current?.poke(id, r)
    if (!muted.current.has(me)) void channel.current?.send({ type: 'broadcast', event: 'poke', payload: { id: me, d: id, r } })
  }
  const poke = () => {
    if (!atDecor) return
    if (atDecor.id !== HELPER.id) return pokeAt(atDecor.id)
    stop.current()
    audio.current?.play('open')
    setChatting(false)
    setHelping(true)
  }
  const visit = () => {
    if (!atPlace) return
    stop.current()
    audio.current?.play('open')
    if (atPlace.kind === 'game' || atPlace.kind === 'links') setTouring({ game: atPlace.kind === 'game' ? atPlace.index : null })
    else if (atPlace.kind === 'notice') setBoard(atPlace.board)
    else if (atPlace.kind === 'channels') setBoard('channels')
    else if (atPlace.kind === 'exit') setLevel(null)
    else if (atPlace.kind === 'door') {
      if (tag && isPlaying(tag) && tag.players.some((p) => p.id === me)) toast('鬼抓人進行中，不能躲進大樓', 'info')
      else setLevel(LOBBY)
    } else if (noFloors) toast('樓上還沒開放，請管理員先執行 0069 的 SQL', 'info')
    else setLift(game.current?.crowdByFloor() ?? new Map())
  }
  const use = () => (near ? game.current?.roast() : atPlace ? visit() : spot ? look() : poke())
  const openChat = (open: boolean) => {
    if (open && silenced()) return
    if (open) stop.current()
    setChatting(open)
  }
  const act = useRef({ press, emote, use, openChat })
  useEffect(() => {
    act.current = { press, emote, use, openChat }
  })
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (!freeKeys(e)) return
      const key = keyMap[e.code]
      if (key) {
        e.preventDefault()
        if (key !== 'jump') act.current.press(key, true)
        else if (!e.repeat) game.current?.jump()
      } else if (e.key === 'Shift') game.current?.setRun(true)
      else if (e.code === 'KeyE') {
        if (!e.repeat) act.current.use()
      } else if (e.key === 'Enter' && !e.repeat && !(e.target as HTMLElement).closest?.('button, a')) {
        e.preventDefault()
        act.current.openChat(true)
      } else if (!e.repeat && /^(Digit|Numpad)[1-5]$/.test(e.code)) act.current.emote(Number(e.code.slice(-1)) - 1)
    }
    const onUp = (e: KeyboardEvent) => {
      const key = keyMap[e.code]
      if (key && key !== 'jump') act.current.press(key, false)
      if (e.key === 'Shift') game.current?.setRun(false)
    }
    // 切走視窗時停下來，不然角色會一直走
    const halt = () => {
      if (!matchMedia('(pointer: coarse)').matches) game.current?.setRun(false)
      if (!Object.values(held.current).some(Boolean)) return
      for (const key of ['left', 'right', 'up', 'down'] as const) act.current.press(key, false)
      game.current?.sync()
    }
    stop.current = halt
    const onHide = () => document.hidden && halt()
    window.addEventListener('keydown', onDown)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', halt)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('keydown', onDown)
      window.removeEventListener('keyup', onUp)
      window.removeEventListener('blur', halt)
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
  const [running, setRunning] = useState(() => localStorage.getItem(RUN_KEEP) === 'on')
  const toggleRun = () => {
    localStorage.setItem(RUN_KEEP, running ? 'off' : 'on')
    setRunning(!running)
  }

  // 手機直拿時把畫面轉 90 度，所以鎖定直向也能玩；平板和筆電不轉
  const touch = useMedia('(pointer: coarse)')
  const phone = useMedia('(pointer: coarse) and (max-width: 640px), (pointer: coarse) and (max-height: 500px)')
  useEffect(() => game.current?.setRun(touch && running), [touch, running])
  const portrait = useMedia('(orientation: portrait)')
  const rotated = phone && portrait
  useEffect(() => {
    document.documentElement.classList.add('street-lock')
    return () => document.documentElement.classList.remove('street-lock')
  }, [])
  // 放在舞台外面的通知與視窗，靠這兩個 class 一起轉向
  useEffect(() => {
    const { classList } = document.documentElement
    classList.toggle('street-phone', phone)
    classList.toggle('street-turned', rotated)
    return () => classList.remove('street-phone', 'street-turned')
  }, [phone, rotated])

  const nameOf = (id: string) => people[id]?.display_name ?? '…'
  // 從別頁進來就回到那一頁，直接打開網址的回首頁
  const exit = () => ((window.history.state as { idx?: number } | null)?.idx ? navigate(-1) : navigate('/'))
  const openMenu = () => {
    stop.current()
    setMenu(true)
  }
  const placeVerb = !atPlace
    ? ''
    : atPlace.kind === 'game'
      ? `🎮 看${floor?.games[atPlace.index]?.title || '海報'}`
      : atPlace.kind === 'notice'
        ? { pinned: '📌 看置頂公告', news: '📢 看重要公告' }[atPlace.board]
        : { channels: '💬 看 Discord 頻道', door: '🚪 進入開發者大樓', exit: '🚪 回到街上', lift: '🌀 選擇樓層', links: '🔗 看連結' }[atPlace.kind]
  const open = spots.find((s) => s.id === reading)
  const [noteClosed, setNoteClosed] = useState(false)

  const top = (
    <HudTop
      stars={stars}
      walking={others.length + 1}
      unread={unread}
      touch={touch}
      onExit={exit}
      onChat={() => openChat(!chatting)}
      onMenu={openMenu}
    />
  )
  const talk = chat.ready !== false && (
    <StreetChat
      lines={lines}
      me={me}
      admin={admin}
      sheet={touch}
      dock={phone}
      open={chatting}
      muted={!!myMute}
      here={hereNow}
      events={chatEvents}
      tags={!noChatTags}
      onOpen={openChat}
      onSay={chat.say}
      onUnsay={chat.unsay}
    />
  )

  return (
    <div className={`street-page ${touch ? 'touch' : ''}`} onClickCapture={openTab}>
      <div className={`street-stage ${rotated ? 'rotated' : ''}`}>
        <canvas ref={stage} className="street-canvas street-3d" aria-hidden="true" />
        <canvas ref={canvas} className="street-canvas" role="img" aria-label="夜城街道遊戲畫面" />
        {touch ? (
          <StreetHud rotated={rotated} top={top} sounds={active ?? []} onDir={steer} onJump={jump} running={running} onRun={toggleRun} onEmote={emote} onPlay={shout} />
        ) : (
          <div className="hud">
            {top}
            <div className="desk-bar">
              <div className="desk-sounds">
                {EMOTES.map((e, i) => (
                  <button
                    key={e}
                    className="hud-btn emote"
                    aria-label={`表情 ${e}`}
                    onPointerDown={(ev) => ev.button === 0 && emote(i)}
                    onMouseDown={(ev) => ev.preventDefault()}
                    onClick={(ev) => ev.detail === 0 && emote(i)}
                  >
                    {e}
                    <kbd>{i + 1}</kbd>
                  </button>
                ))}
              </div>
              <SoundBoard sounds={active} onPlay={shout} />
            </div>
          </div>
        )}
        {touch && <SoundBoard sounds={active} hidden onPlay={shout} />}
        {!touch && talk}

        {tag && (
          <StreetTagBar
            game={tag}
            me={me}
            admin={admin}
            onJoin={(join) => tagDo('join', { p_join: join })}
            onStart={(oni) => tagDo('start', { p_oni: oni })}
            onStop={() => tagDo('stop')}
            onClose={closeTag}
          />
        )}

        <div className="street-notes">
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
          {admin && (soundError || chat.ready === false || spotError || noTag || noFloors || avatars.missing || dolls.missing || noChatTags) && (
            <p className="street-note">
              <TriangleAlert size={15} />
              {[soundError && '語音（0031）', chat.ready === false && '聊天（0060）', spotError && '佈告欄（0061）', noTag && '鬼抓人（0068）', noFloors && '大樓樓層（0069）', avatars.missing && '自訂角色（0070）', dolls.missing && '編輯像素角色（0089）', noChatTags && '聊天標記（0092）'].filter(Boolean).join('、')}
              還沒開啟，請先執行括號裡的 SQL。
            </p>
          )}
          {myMute && (
            <p className="street-note">
              <VolumeX size={15} /> 你被管理員禁聲
              {myMute.until ? `到 ${formatDateTime(myMute.until)}` : '，直到管理員解除'}，暫時不能聊天、播語音和發表情。
              {myMute.reason && `原因：${plainText(myMute.reason)}`}
            </p>
          )}
          {!live && next && !noteClosed && (
            <p className="street-note next">
              <CalendarClock size={15} /> 下一場活動：{next.name}，{formatDateTime(next.starts_at)} 開始
              <button className="icon-btn" aria-label="關閉" onClick={() => setNoteClosed(true)}>
                <X size={14} />
              </button>
            </p>
          )}
          {!canHear && <p className="street-note next">🔈 {touch ? '點一下畫面' : '點一下或按任意鍵'}，開啟音樂和音效</p>}
        </div>

        {(near || atPlace || spot || atDecor) && (
          <button
            className={`roast-btn ${near ? '' : 'look'}`}
            // 翻面要能連打，按下就算；查看會打開面板，等放開才算，不然同一下會按到面板外面把它關掉
            onPointerDown={() => near && use()}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => (!near || e.detail === 0) && use()}
          >
            {near ? '🔥 翻面' : atPlace ? placeVerb : spot ? `${spot.emoji} 查看${spot.name}` : atDecor!.id.startsWith('npc:') ? `💬 跟${atDecor!.label}說話` : decorInfo[atDecor!.code].verb}
            {!touch && <kbd>E</kbd>}
          </button>
        )}

        {menu && (
          <StreetMenu
            admin={admin}
            map={mapKey}
            onMap={travel}
            touch={touch}
            people={[...others, ...idle].map((id) => ({
              id,
              name: nameOf(id),
              here: others.includes(id),
              muted: mutes.some((m) => m.user_id === id),
            }))}
            connecting={state === 'joining'}
            mutes={mutes.length}
            total={total}
            best={best}
            stars={stars}
            spotNote={spotError}
            onMute={(id) => {
              setMenu(false)
              setMuting(id)
            }}
            onAddSpot={() => {
              setMenu(false)
              setEditing('new')
            }}
            onTag={
              admin && !noTag && (!tag || tag.phase === 'over')
                ? (minutes) => {
                    setMenu(false)
                    void tagDo('open', { p_minutes: minutes })
                  }
                : undefined
            }
            onDoll={
              dolls.missing
                ? undefined
                : () => {
                    setMenu(false)
                    setStyling(true)
                  }
            }
            onAvatar={
              avatars.missing
                ? undefined
                : () => {
                    setMenu(false)
                    setDressing(true)
                  }
            }
            avatars={avatars.list.filter((a) => a.user_id !== me)}
            showAvatars={avatars.showAll}
            onShowAvatars={avatars.setShowAll}
            onBlockAvatar={(id, blocked) => void avatars.block(id, blocked).catch((e: Error) => toast(e.message, 'error'))}
            onPlaceDecor={hasDecor ? () => void placeDecor() : undefined}
            onResetStars={() => game.current?.resetStars()}
            onClose={() => setMenu(false)}
          />
        )}
        {lift && (
          <Suspense fallback={null}>
            <StreetLift
              floors={floors}
              me={me}
              here={level}
              crowd={lift}
              onGo={(f) => {
                setLift(null)
                audio.current?.play('bell')
                setLevel(f)
              }}
              onEdit={
                staff
                  ? () => {
                      setLift(null)
                      setDecorating({ floor: floors.find((f) => f.owner === me) ?? null, owner: me })
                    }
                  : undefined
              }
              onClose={() => setLift(null)}
            />
          </Suspense>
        )}
        {touring && floor && (
          <Suspense fallback={null}>
            <StreetFloorPanel
              floor={floor}
              game={touring.game}
              onEdit={
                admin || floor.owner === me
                  ? () => {
                      setTouring(null)
                      setDecorating({ floor, owner: floor.owner })
                    }
                  : undefined
              }
              onHide={
                admin
                  ? async (hidden) => {
                      await callFloor('hide', { p_owner: floor.owner, p_hidden: hidden }).then(
                        () => toast(hidden ? '這一層收起來了' : '這一層重新開放了'),
                        (e: Error) => toast(e.message, 'error'),
                      )
                    }
                  : undefined
              }
              onClose={() => setTouring(null)}
            />
          </Suspense>
        )}
        {board && (
          <Suspense fallback={null}>
            {board === 'channels' ? (
              <StreetChannelPanel
                spots={spots}
                onOpen={(id) => {
                  setBoard(null)
                  setReading(id)
                }}
                onClose={() => setBoard(null)}
              />
            ) : (
              <StreetNoticePanel title={board === 'pinned' ? '📌 置頂公告' : '📢 重要公告'} notices={boards[board]} onClose={() => setBoard(null)} />
            )}
          </Suspense>
        )}
        {open && (
          <Suspense fallback={null}>
            <StreetSpotPanel
              key={open.id}
              spot={open}
              onEdit={
                admin
                  ? () => {
                      setReading(null)
                      setEditing(open)
                    }
                  : undefined
              }
              onClose={() => setReading(null)}
            />
          </Suspense>
        )}

        {/* 聊天視窗跟著畫面一起轉。手機靠在左邊，直拿時就是螢幕上方，不會被鍵盤蓋住 */}
        {touch && talk}
        {helping && (
          <Suspense fallback={null}>
            <PetChat
              open
              as={HELPER.label}
              dock={phone}
              // 電腦上靠右邊，才不會蓋住自己和小腸腸
              anchor={window.innerWidth * (touch ? 0.5 : 0.75)}
              onAct={() => pokeAt(HELPER.id)}
              onClose={() => setHelping(false)}
              onThinking={(on) => on && game.current?.tell('讓我想想……')}
              onAnswer={(text) => game.current?.tell(plain(text))}
            />
          </Suspense>
        )}
      </div>

      {/* 其他視窗放在外面，手機直拿時由 html.street-turned 的樣式轉向 */}
      {styling && (
        <Suspense fallback={null}>
          <StreetDollDialog
            me={me}
            mine={dolls.list.get(me)}
            // 正在顯示上傳的角色時，街上看不到像素角色
            covered={avatars.specs.has(me)}
            onSave={async (doll) => {
              await dolls.save(doll)
              setStyling(false)
              toast(doll ? '換上新造型了' : '換回原本的長相了')
            }}
            onClose={() => setStyling(false)}
          />
        </Suspense>
      )}
      {dressing && (
        <Suspense fallback={null}>
          <StreetAvatarDialog
            mine={avatars.mine}
            onSave={async (next) => {
              await avatars.save(next, avatars.mine)
              setDressing(false)
              toast('換上新角色了')
            }}
            onRemove={async () => {
              await avatars.remove(avatars.mine!)
              setDressing(false)
              toast('換回原本的角色了')
            }}
            onClose={() => setDressing(false)}
          />
        </Suspense>
      )}
      {decorating && (
        <Suspense fallback={null}>
          <StreetFloorForm
            {...decorating}
            onSave={async (draft) => {
              const n = await callFloor('save', { p: draft, p_owner: decorating.owner })
              setDecorating(null)
              if (decorating.floor) return void toast('樓層布置好了')
              toast(`🎉 你住進 ${n} 樓了`)
              setLevel(n)
            }}
            onLeave={async () => {
              await callFloor('leave', { p_owner: decorating.owner })
              setDecorating(null)
              toast('已經退租了')
            }}
            onClose={() => setDecorating(null)}
          />
        </Suspense>
      )}
      {editing && (
        <StreetSpotForm
          spot={editing === 'new' ? null : editing}
          spots={spots}
          onSaved={() => {
            setEditing(null)
            void reloadSpots()
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {muting !== null && (
        <StreetMuteDialog target={muting} online={online} mutes={mutes} loadError={muteError} onChanged={mutesChanged} onClose={closeMuting} />
      )}
      <UpdateBanner />
    </div>
  )
}
