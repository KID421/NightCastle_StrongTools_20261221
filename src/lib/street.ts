/** 夜城街道：2.5D 小鎮的規則、物理與疊在上面的文字（不含 React 與連線）。3D 畫面在 streetScene.ts，地圖在 streetWorld.ts */
import { AVATAR_H, type AvatarSpec } from './streetAvatars'
import { createScene, type Card, type Figure } from './streetScene'
import type { DecorModel } from './streetDecor'
import { decorInfo, hasDecorModel } from './streetDecorInfo'
import { drawSausage, SAUSAGE_FACE } from './streetLooks'
import { drawBanner, drawGiantLabel, drawHat, drawMood, TURN_GAP, type LiveEvent } from './streetEvent'
import { EXIT, type RoomView } from './streetRoom'
import { clockText, type Sky } from './streetClock'
import { starter, type Doll } from './streetDoll'
import { drawSprite, frameOf, HEAD, keyOf, TALL, type Action, type Facing } from './streetSprites'
import { EDGE, floorAt, ground, inside, LOBBY, setBoards, ROOM, roomX, setDecorSolids, setFurniture, setRoast, standing, stars, surface, walk, WALL, WORLD_W } from './streetWorld'
import { maps, neonPlaces, type MapKey } from './streetMaps'
import { BACK, BANYAN, BAZAAR, CHAT, FRONT, inNeon, NEON, NEWS, PAVILION, PINNED, PLAZA, STEP_HALF, steps, TOWER } from './streetNeon'
import { isNewYear, newYearPets } from './streetNewYear'
import { BOARD, CITY_GATE, HELPER, HOME_KEYS, homes, MARKET, placeSpots, zones, ZONE_KEYS, type Placed, type ZoneSpot } from './streetZones'
import type { Sfx } from './streetAudio'

const VIEW_H = 420 // 疊在畫面上的文字用這個高度計算
const SPEED = 200
const RUN_SPEED = 345
const ONI_SPEED = 1.15 // 鬼跑得比人快一點，才抓得到
const CATCH = 34 // 鬼離人多近算抓到
const GRAVITY = 1500
const JUMP = 500
const STEP = 1 / 60
const SEND_GAP = 200 // 連續變換方向時，最多每 0.2 秒送一次
const RESYNC = 3000 // 一直走的時候，每 3 秒校正一次
const STRIDE = { walk: 30, run: 50 } // 每走這麼遠踏一步
const REDRAW = 85 // 香腸人每秒重畫約 12 次，動作有像素遊戲的感覺

/** 多久沒再按語音，連擊就中斷 */
export const COMBO_MS = 2000

/** 每累積這麼多連擊，全街一起變成香腸人 */
export const FEAST_COMBO = 100
const FEAST_MS = 30000
const BITE_MS = 10000 // 吃一根香腸變身多久，時間會累加
const SAUSAGE_MAX = 10 * 60000
const REGRILL_MS = 30000 // 吃掉的香腸多久後烤好下一根

/** 聊天泡泡停留多久 */
const SAY_MS = 7000
const POKE_MS = 4200
const SAY_FONT = '600 13px "Noto Sans TC", "Microsoft JhengHei", sans-serif'

export const EMOTES = ['👋', '😂', '❤️', '🔥', '🎉']

export type Dir = -1 | 0 | 1

/** 傳給其他人的狀態：只在方向改變或跳躍時送，其他人的畫面自己往下算 */
export interface MoveState {
  x: number
  /** 離地面 0 的高度，往上是正的 */
  y: number
  z: number
  vy: number
  /** 東西向、南北向（1＝往鏡頭走） */
  dir: Dir
  dz: Dir
  face: -1 | 1
  /** 正在跑步 */
  run: boolean
  /** 香腸人還剩幾毫秒，0＝沒有變身 */
  sausage: number
}

interface Body extends Omit<MoveState, 'sausage'> {
  grounded: boolean
  /** 校正位置時的視覺誤差，慢慢歸零，避免瞬移 */
  ox: number
  oy: number
  oz: number
  /** 走過的距離，用來換動作的圖 */
  step: number
  /** 面向哪裡；停下來時維持最後的方向 */
  view: Facing
  emote: number
  emoteUntil: number
  /** 語音連擊：最後按的語音、累積次數、什麼時候按的 */
  shout: string
  /** 聊天泡泡：已經斷行的內容、什麼時候說的 */
  words: string[]
  saidAt: number
  combo: number
  comboAt: number
  /** 香腸人：變到什麼時候、什麼時候開始變的 */
  sausageUntil: number
  sausageFrom: number
  /** 鬼抓人裡的鬼 */
  oni: boolean
}

export interface Person {
  id: string
  display_name: string | null
  /** 夜幣商店買來的外觀（0039） */
  look?: { skin?: string | null; title?: string | null }
}

/** 成員擺在街上的裝飾（0039） */
export interface Decor {
  /** 主人的 id，每個人最多擺一個 */
  id: string
  code: string
  x: number
  label: string
}

/** 大樓的大門與出口、每層樓的傳送電梯，房間裡的海報與連結架，或霓虹街區的公告板與頻道總覽 */
export type Place = { kind: 'notice'; board: 'pinned' | 'news' } | { kind: 'channels' } | { kind: 'door' } | { kind: 'exit' } | { kind: 'lift' } | { kind: 'game'; index: number } | { kind: 'links' }
/** 房間裡 NPC 的編號 */
export const npcId = (floor: number) => `npc:${floor}`
const HOST = 'npc-host'

export const STAR_TOTAL = stars.length

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const spawn = (x: number, z: number): Body => ({
  x,
  y: Math.max(0, Number.isFinite(ground(x, z)) ? ground(x, z) : 0),
  z,
  vy: 0,
  dir: 0,
  dz: 0,
  face: 1,
  run: false,
  grounded: true,
  ox: 0,
  oy: 0,
  oz: 0,
  step: 0,
  view: 'down',
  emote: -1,
  emoteUntil: 0,
  shout: '',
  words: [],
  saidAt: -Infinity,
  combo: 0,
  comboAt: -COMBO_MS,
  sausageUntil: 0,
  sausageFrom: -9999,
  oni: false,
})

const moving = (b: Body) => b.dir !== 0 || b.dz !== 0
const isSausage = (b: Body, now: number) => now < b.sausageUntil

/** 變成香腸人；已經是香腸人就把時間加上去 */
function addSausage(b: Body, ms: number, now: number) {
  if (!isSausage(b, now)) {
    b.sausageFrom = now
    b.sausageUntil = now
  }
  b.sausageUntil = Math.min(b.sausageUntil + ms, now + SAUSAGE_MAX)
}

function tick(b: Body) {
  if (moving(b)) {
    b.view = b.dir ? 'side' : b.dz < 0 ? 'up' : 'down'
    const d = (b.run ? RUN_SPEED : SPEED) * (b.oni ? ONI_SPEED : 1) * STEP * (b.dir && b.dz ? Math.SQRT1_2 : 1)
    walk(b, b.dir * d, b.dz * d)
    b.step += d
  }
  b.vy -= GRAVITY * STEP
  const floor = standing(b.x, b.y, b.z)
  b.y += b.vy * STEP
  // 站在地上時，下樓梯要貼著地面走，不要一路往下掉
  const land = b.vy <= 0 && (b.y <= floor || (b.grounded && b.y - floor < 14))
  b.grounded = land
  if (land) {
    b.y = floor
    b.vy = 0
  }
}

/** 其他人傳來的資料不能盡信，格式不對就丟掉 */
export function parseMove(raw: unknown): MoveState | null {
  const m = raw as Partial<MoveState> | null
  if (!m || ![m.x, m.y, m.vy, m.dir].every((n) => Number.isFinite(n))) return null
  // 還開著舊版（橫向卷軸）的人沒有 z，讓他走在主街上
  const old = !Number.isFinite(m.z)
  const at = inside(m.x!, old ? 0 : m.z!)
  return {
    x: at.x,
    y: old ? 0 : clamp(m.y!, 0, 700),
    z: at.z,
    vy: old ? 0 : clamp(m.vy!, -2000, JUMP),
    dir: Math.sign(m.dir!) as Dir,
    dz: Number.isFinite(m.dz) ? (Math.sign(m.dz!) as Dir) : 0,
    face: m.face === -1 ? -1 : 1,
    run: m.run === true,
    sausage: Number.isFinite(m.sausage) ? clamp(m.sausage!, 0, SAUSAGE_MAX) : 0,
  }
}

/** 名字與夜幣商店買來的外觀 */
interface Info {
  name: string
  look: Person['look']
}

interface Stop {
  place: Place
  x: number
  z: number
  y: number
}
/** 街上可以按 E 的地方：開發者大樓的大門，霓虹街區再加上公告板與頻道總覽 */
const streetPlaces = (key: MapKey): Stop[] => [{ place: { kind: 'door' }, ...maps[key].door }, ...(key === 'neon' ? neonPlaces : [])]
const NO_MODEL: DecorModel = { group: null!, update: () => {}, remove: () => {} }

/** 立牌的大小與腳底位置 */
const CARD = { w: 96, h: 104, foot: 94 }
/** 自訂圖片用的立牌：比較大、比較細緻 */
const BIG = { w: 170, h: 136, foot: 126, density: 3 }
/** 同時最多顯示幾個 3D 角色，超過的先用原本的樣子 */
const MAX_FIGURES = window.matchMedia('(pointer: coarse)').matches ? 8 : 16

export interface Street {
  setDir: (dir: Dir, dz: Dir) => void
  setRun: (on: boolean) => void
  jump: () => void
  /** 自己做表情 */
  emote: (i: number) => void
  receiveMove: (id: string, move: MoveState) => void
  receiveEmote: (id: string, i: number) => void
  /** 有人（含自己）按了語音，combo＝第幾連擊 */
  shout: (id: string, name: string, combo: number) => void
  /** 有人（含自己）說話，頭上冒出泡泡；空字串＝收回 */
  say: (id: string, text: string) => void
  /** 香腸時刻：街上所有人一起變成香腸人 */
  feast: () => void
  /** 進行中的限時活動，沒有就給 null */
  setEvent: (e: LiveEvent | null) => void
  /** 鬼抓人：oni 裡的值是「是不是鬼」；沒有在玩時給 null */
  setTag: (t: { oni: Map<string, boolean>; hideAt: number; endAt: number } | null) => void
  /** Discord 頻道的佈告欄 */
  setSpots: (list: ZoneSpot[]) => void
  /** 站在巨大香腸旁邊時翻一下 */
  roast: () => void
  /** 街上的人、在線但沒在街上的人（都不含自己） */
  /** 目前每一層各有幾個人（不含自己） */
  crowdByFloor: () => Map<number, number>
  setCrowd: (walking: string[], idle: string[]) => void
  setPeople: (people: Person[]) => void
  setDecors: (decors: Decor[]) => void
  /** 和某個人的裝飾互動；r 是 0–9999 的隨機數，決定結果 */
  poke: (owner: string, r: number) => void
  /** 自己編輯過的像素角色 */
  setDolls: (list: Map<string, Doll>) => void
  /** 成員上傳的自訂角色 */
  setAvatars: (list: Map<string, AvatarSpec>) => void
  /** 搭電梯：去哪一間房間，null＝回到街上的大樓門口 */
  enter: (view: RoomView | null) => void
  /** 換到另一張地圖 */
  travel: (key: MapKey) => void
  /** 公告板上的標題 */
  setNotices: (titles: Record<'pinned' | 'news', string[]>) => void
  /** 目前這一層的內容更新了 */
  setRoom: (view: RoomView) => void
  /** 讓小腸腸說話；只有自己看得到 */
  tell: (text: string) => void
  /** 自己現在站在哪裡 */
  position: () => number
  resetStars: () => void
  /** 立刻送出目前位置（有人剛進來、剛連上線、切走分頁） */
  sync: () => void
  destroy: () => void
}

export function createStreet(
  /** 上層：名字、表情與活動資訊 */
  canvas: HTMLCanvasElement,
  /** 下層：3D 小鎮 */
  stage: HTMLCanvasElement,
  me: string,
  /** 從哪張地圖開始 */
  first: MapKey,
  on: {
    move: (m: MoveState) => void
    stars: (count: number) => void
    eat: () => void
    near: (near: boolean) => void
    roast: () => void
    /** 走到哪個佈告欄旁邊；離開時是 null */
    spot: (id: string | null) => void
    /** 走到電梯、海報或連結架前面；離開時是 null */
    place: (p: Place | null) => void
    /** 走到哪個裝飾旁邊；離開時是 null */
    decor: (d: Decor | null) => void
    /** 自己是鬼，碰到了誰 */
    caught: (id: string) => void
    /** 自己的動作發出的聲音 */
    sound: (kind: Sfx) => void
    /** 每一格都告訴音效自己在哪裡，河邊聽得到水聲 */
    at: (x: number, z: number) => void
  },
): Street {
  const ctx = canvas.getContext('2d')!
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const scene = createScene(stage, calm, first)
  let map = maps[first]
  const start = map.spawn()
  const mine = spawn(start.x, start.z)
  const others = new Map<string, Body>()
  const sleepers = new Map<string, Body>()
  const people = new Map<string, Info>()
  const cards = new Map<string, { card: Card; paintedAt: number; big: boolean; drawn: string }>()
  let avatars = new Map<string, AvatarSpec>()
  /** 正在畫面上的自訂角色 */
  const customs = new Map<string, { spec: AvatarSpec; img: HTMLImageElement | null; figure: Figure | null; heading: number; at: number }>()
  let spots: Placed[] = []
  let atSpot: string | null = null
  interface Thing {
    decor: Decor
    x: number
    y: number
    z: number
    model: DecorModel
    pokedAt: number
    words: string[]
    /** NPC 會說的話 */
    lines?: string[]
  }
  let decors: Thing[] = []
  let atDecor: Thing | null = null
  let yours: Decor[] = [] // 成員的裝飾
  let room: RoomView | null = null
  let places = streetPlaces(first)
  let atPlace: Stop | null = null
  let notes: ZoneSpot[] = [] // 佈告欄的內容，換地圖時重新擺
  const got = new Set<number>()
  let walking: string[] = []
  let idle: string[] = []
  let readyAt = map.snacks.map(() => 0) // 每根香腸什麼時候烤好
  let feastUntil = 0
  let event: LiveEvent | null = null
  let tag: Parameters<Street['setTag']>[0] = null
  let wish: { dir: Dir; dz: Dir; run: boolean } = { dir: 0, dz: 0, run: false } // 玩家按著的方向；躲藏時間鬼不能動，之後要接著走
  const caughtAt = new Map<string, number>()
  const tagging = (now: number) => (tag && now < tag.endAt ? tag : null)
  /** 躲藏時間的鬼：不能動，也看不到大家往哪裡跑 */
  const blind = (now: number) => !!tag && mine.oni && now < tag.hideAt
  let atGiant = false // 在巨大香腸旁邊
  let turnedAt = -9999
  let jumpUntil = 0
  let dirty = false
  let lastSend = 0
  let last = performance.now()
  let left = 0
  let raf = 0
  let scale = 1
  let viewW = 640
  let shade: CanvasGradient[] = []
  let dolls = new Map<string, Doll>() // 編輯過像素角色的人
  let shadeOf: Sky | null = null // 這組光線是哪個天色的
  let roasting = false // 巨大香腸的烤架擺出來了

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    scale = canvas.height / VIEW_H
    viewW = canvas.width / scale
    scene.resize(w, h)
    shadeOf = null
  }
  /** 左上角灑下來的光、四周稍微壓暗；顏色跟著天色 */
  const tintAir = (sky: Sky) => {
    shadeOf = sky
    const light = ctx.createLinearGradient(0, 0, viewW * 0.34, VIEW_H * 0.95)
    light.addColorStop(0, `rgba(${sky.beam}, ${sky.beamAlpha})`)
    light.addColorStop(0.45, `rgba(${sky.beam}, ${sky.beamAlpha * 0.4})`)
    light.addColorStop(1, `rgba(${sky.beam}, 0)`)
    const edge = ctx.createRadialGradient(viewW / 2, VIEW_H * 0.46, VIEW_H * 0.5, viewW / 2, VIEW_H * 0.5, Math.hypot(viewW, VIEW_H) * 0.56)
    edge.addColorStop(0, `rgba(${sky.edge}, 0)`)
    edge.addColorStop(1, `rgba(${sky.edge}, 0.42)`)
    shade = [light, edge]
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  scene.look(mine.x, mine.y, mine.z, 1)

  const other = (id: string) => {
    let b = others.get(id)
    if (!b) {
      others.set(id, (b = spawn(-9999, 40))) // 還不知道在哪張地圖，先放在看不到的地方
      b.oni = !!tag?.oni.get(id)
    }
    return b
  }

  const send = (now: number) => {
    dirty = false
    lastSend = now
    on.move({
      x: Math.round(mine.x),
      y: Math.round(mine.y),
      z: Math.round(mine.z),
      vy: Math.round(mine.vy),
      dir: mine.dir,
      dz: mine.dz,
      face: mine.face,
      run: mine.run,
      sausage: Math.max(0, Math.round(mine.sausageUntil - now)),
    })
  }

  // ---------- 紙片人（畫在立牌上，原點在腳底） ----------
  const liveEvent = (now: number) => (event && now < event.until ? event : null)
  const costumeOf = (now: number) => liveEvent(now)?.costume ?? 'none'
  const asSausage = (b: Body, now: number, asleep: boolean) =>
    isSausage(b, now) || costumeOf(now) === 'sausage' || (asleep && now < feastUntil)

  const drawSausageBody = (c: CanvasRenderingContext2D, b: Body, now: number, skin?: string | null) => {
    const age = now - b.sausageFrom
    // 剛變身時冒一圈煙
    if (age < 450) {
      c.save()
      c.fillStyle = '#fff'
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        const d = 18 + age / 24
        c.beginPath()
        c.arc(Math.cos(a) * d, -38 + Math.sin(a) * d, Math.max(0, 9 - age / 55), 0, 7)
        c.fill()
      }
      c.restore()
    }
    c.save()
    c.translate(0, -11)
    c.rotate(moving(b) ? Math.sin(b.step / 9) * 0.07 + b.dir * 0.08 : 0)
    const pop = 1 + 0.2 * Math.exp(-age / 90)
    c.scale(pop, pop)
    // 走路或跳躍時手舉起來
    drawSausage(c, skin, calm ? 0 : now, moving(b) || !b.grounded ? -10 : 5)
    c.restore()
  }

  /** 主人的分身長得和主人一樣 */
  const looksLike = (id: string) => (id === HOST && room ? room.owner : id)
  const dollOf = (id: string) => dolls.get(looksLike(id)) ?? starter(looksLike(id))
  const actionOf = (b: Body): Action => (!b.grounded ? (b.vy > 0 ? 'jump' : 'fall') : moving(b) ? (b.run ? 'run' : 'walk') : 'idle')
  /** 現在該畫哪一張；睡著的人閉著眼睛 */
  const poseOf = (b: Body, now: number, asleep: boolean) => {
    const action = actionOf(b)
    return { action, n: asleep ? 3 : calm && action === 'idle' ? 0 : frameOf(action, b.step, now) }
  }

  const drawPerson = (c: CanvasRenderingContext2D, id: string, b: Body, now: number, asleep: boolean) => {
    const sausage = asSausage(b, now, asleep)
    const own = customs.get(id)
    if (own?.img && !sausage) return drawCustom(c, own.img, own.spec.size, b)
    if (!sausage) {
      const { action, n } = poseOf(b, now, asleep)
      drawSprite(c, dollOf(id), b.view, action, n, b.view === 'side' && b.face < 0)
      if (b.oni) {
        c.save()
        c.globalCompositeOperation = 'source-atop'
        c.fillStyle = 'rgba(224, 26, 44, 0.42)'
        c.fillRect(-40, -90, 80, 90)
        c.restore()
        drawHorns(c, 0, HEAD.y - 4, HEAD.r, false)
      } else drawHat(c, costumeOf(now), 0, HEAD.y - 4, HEAD.r + 1, b.face)
      return
    }
    // 腳：依照走過的距離擺動
    const swing = b.grounded ? (moving(b) ? Math.sin(b.step / (b.run ? 13 : 9)) * (b.run ? 9 : 6) : 0) : 5
    c.strokeStyle = '#d9d6ee'
    c.lineWidth = 5
    c.lineCap = 'round'
    c.beginPath()
    c.moveTo(-4, -13)
    c.lineTo(-4 + swing, -3)
    c.moveTo(4, -13)
    c.lineTo(4 - swing, -3)
    c.stroke()
    drawSausageBody(c, b, now, people.get(looksLike(id))?.look?.skin)
    // 像素風的眼睛、腮紅與嘴巴
    const [x, y] = [b.face * 3, SAUSAGE_FACE.y - 12]
    c.fillStyle = '#2a1016'
    c.fillRect(x - 8, y - 4, 4, 7)
    c.fillRect(x + 4, y - 4, 4, 7)
    c.fillRect(x - 3, y + 6, 6, 2)
    c.fillStyle = '#fff'
    c.fillRect(x - 8, y - 4, 2, 2)
    c.fillRect(x + 4, y - 4, 2, 2)
    c.fillStyle = 'rgba(255, 150, 140, 0.8)'
    c.fillRect(x - 11, y + 4, 4, 2)
    c.fillRect(x + 7, y + 4, 4, 2)
    if (b.oni) drawHorns(c, 0, y, SAUSAGE_FACE.r)
    else drawHat(c, costumeOf(now), 0, y, SAUSAGE_FACE.r, b.face)
  }

  /** 自訂圖片在立牌上多大 */
  const fit = (img: HTMLImageElement, size: number) => {
    const s = Math.min((AVATAR_H * size) / img.height, (BIG.w - 14) / img.width)
    return { w: img.width * s, h: img.height * s }
  }
  const drawCustom = (c: CanvasRenderingContext2D, img: HTMLImageElement, size: number, b: Body) => {
    const { w, h } = fit(img, size)
    c.save()
    const t = moving(b) ? b.step / 11 : 0
    c.translate(0, b.grounded ? -Math.abs(Math.sin(t)) * 4 : -3)
    c.rotate(Math.sin(t) * 0.07)
    c.scale(b.face, 1)
    c.drawImage(img, -w / 2, -h, w, h)
    c.restore()
    if (b.oni) drawHorns(c, 0, 12 - h, 13, false)
  }

  /** 鬼：紅色的臉與兩支角；自訂角色只長角 */
  const drawHorns = (c: CanvasRenderingContext2D, x: number, y: number, r: number, mask = true) => {
    c.save()
    c.translate(x, y)
    c.fillStyle = 'rgba(214, 30, 40, 0.42)'
    if (mask) {
      c.beginPath()
      c.arc(0, 0, r, 0, 7)
      c.fill()
      c.strokeStyle = '#ff3b3b'
      c.lineWidth = 3
      c.stroke()
    }
    c.fillStyle = mask ? '#ffd34d' : '#ff4a3a'
    for (const s of [-1, 1]) {
      c.beginPath()
      c.moveTo(s * r * 0.25, -r * 0.92)
      c.lineTo(s * r * 0.72, -r * 1.62)
      c.lineTo(s * r * 0.8, -r * 0.6)
      c.fill()
    }
    c.fillStyle = '#fff'
    if (mask) for (const s of [-1, 1]) {
      c.beginPath()
      c.moveTo(s * r * 0.2, r * 0.45)
      c.lineTo(s * r * 0.5, r * 0.45)
      c.lineTo(s * r * 0.35, r * 0.95)
      c.fill()
    }
    c.restore()
  }

  // ---------- 疊在畫面上的文字 ----------
  const box = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
  }
  /** 世界座標換成上層畫布的座標 */
  const onScreen = (x: number, y: number, z: number) => {
    const p = scene.project(x, y, z)
    return { x: p.x * viewW, y: p.y * VIEW_H, unit: p.unit * VIEW_H, seen: p.front && p.x > -0.1 && p.x < 1.1 && p.y > -0.1 && p.y < 1.25 }
  }

  /** 正在用自訂角色的樣子（不是香腸，也讀取完成） */
  const shownCustom = (id: string, b: Body, now: number, asleep: boolean) => {
    const own = customs.get(id)
    return own && !asSausage(b, now, asleep) && (own.img || own.figure?.ready()) ? own : null
  }
  /** 名字與泡泡要離腳底多高 */
  const tallOf = (id: string, b: Body, now: number, asleep: boolean) => {
    const own = shownCustom(id, b, now, asleep)
    if (own) return (own.img ? fit(own.img, own.spec.size).h : AVATAR_H * own.spec.size * 0.92) + (b.oni ? 18 : 6)
    return asSausage(b, now, asleep) || b.oni || ['party', 'santa'].includes(costumeOf(now)) ? 88 : TALL + 4
  }

  const outlined = (text: string, x: number, y: number, color: string, width = 4) => {
    ctx.lineJoin = 'round'
    ctx.lineWidth = width
    ctx.strokeStyle = 'rgba(11, 12, 19, 0.85)'
    ctx.fillStyle = color
    ctx.strokeText(text, x, y)
    ctx.fillText(text, x, y)
  }

  const drawTag = (id: string, b: Body, now: number, asleep: boolean) => {
    const tall = tallOf(id, b, now, asleep)
    const p = onScreen(b.x + b.ox, b.y + b.oy + tall * scene.stretch(), b.z + b.oz)
    if (!p.seen) return
    const { x } = p
    // y 是名字的中心，其他東西往上疊
    const y = p.y - 9
    const info = people.get(id)
    const name = info?.name ?? '…'
    ctx.save()
    if (asleep) ctx.globalAlpha = 0.65
    const label = [...name].length > 12 ? [...name].slice(0, 11).join('') + '…' : name
    ctx.font = '600 12px "Noto Sans TC", "Microsoft JhengHei", sans-serif'
    const w = ctx.measureText(label).width + 12
    // 鬼抓人時，參加的人不顯示名字，才躲得起來
    const secret = id !== me && !!tagging(now)?.oni.has(id)
    if (!secret) {
      ctx.fillStyle = id === me ? '#7262f5' : 'rgba(11, 12, 19, 0.75)'
      box(x - w / 2, y - 9, w, 18, 6)
      ctx.fill()
      ctx.fillStyle = '#fff'
      ctx.fillText(label, x, y + 0.5)
    }
    let top = y - 18
    const title = info?.look?.title
    if (title && !secret) {
      ctx.font = '700 11px "Noto Sans TC", "Microsoft JhengHei", sans-serif'
      outlined(title, x, top, '#f5c451', 3)
      top -= 15
    }
    if (asleep) {
      ctx.font = '15px sans-serif'
      ctx.fillText('💤', x + w / 2 + 9, y - 4 + Math.sin(now / 700) * 2)
    } else if (b.emote >= 0 && now < b.emoteUntil) {
      ctx.font = '28px sans-serif'
      ctx.fillText(EMOTES[b.emote], x, top - 10 + Math.sin(now / 130) * 3)
      top -= 34
    }
    if (id === me && isSausage(b, now)) {
      // 自己看得到還剩幾秒
      ctx.font = '700 12px "Noto Sans TC", "Microsoft JhengHei", sans-serif'
      outlined(`🌭 ${Math.ceil((b.sausageUntil - now) / 1000)} 秒`, x, top, '#ffd84d')
      top -= 19
    }
    if (now - b.comboAt < COMBO_MS) drawCombo(x, Math.max(top, 74), b, now, id === me)
    ctx.restore()
  }

  // 聊天泡泡：最後畫，才不會被其他人的名字蓋住
  const drawBubble = (id: string, b: Body, now: number) => {
    const age = now - b.saidAt
    if (!b.words.length || age > SAY_MS) return
    const tall = tallOf(id, b, now, false)
    const p = onScreen(b.x + b.ox, b.y + b.oy + tall * scene.stretch(), b.z + b.oz)
    if (!p.seen) return
    bubble(b.words, p.x, p.y - (people.get(id)?.look?.title ? 42 : 27), Math.min(1, age / 120, (SAY_MS - age) / 500), id === me ? '#efeaff' : '#fffaf0')
  }
  /** (px, bottom)＝尖角指向哪裡 */
  const bubble = (words: string[], px: number, bottom: number, alpha: number, color: string) => {
    ctx.save()
    ctx.globalAlpha = Math.max(0, alpha)
    ctx.font = SAY_FONT
    const line = 17
    const w = Math.max(...words.map((t) => ctx.measureText(t).width)) + 20
    const h = words.length * line + 12
    const x = clamp(px, w / 2 + 6, viewW - w / 2 - 6)
    const y = Math.max(40, bottom - h)
    ctx.fillStyle = color
    ctx.strokeStyle = 'rgba(44, 28, 51, 0.8)'
    ctx.lineWidth = 2
    box(x - w / 2, y, w, h, 10)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(px - 6, y + h - 1)
    ctx.lineTo(px, y + h + 7)
    ctx.lineTo(px + 6, y + h - 1)
    ctx.stroke()
    ctx.fill()
    box(x - w / 2, y, w, h, 10)
    ctx.fill()
    ctx.fillStyle = '#2c1c33'
    words.forEach((t, i) => ctx.fillText(t, x, y + 6 + line * (i + 0.5)))
    ctx.restore()
  }
  /** 裝飾被互動時：飛出來的小東西與它說的話 */
  const drawPoked = (d: Thing, now: number) => {
    const age = now - d.pokedAt
    if (age > POKE_MS) return
    const info = decorInfo[d.decor.code]
    const p = onScreen(d.x, d.y + info.size[2], d.z)
    if (!p.seen) return
    if (!calm && age < 1500) {
      ctx.save()
      ctx.font = '17px sans-serif'
      for (let i = 0; i < 9; i++) {
        const t = age / 1500 - (i % 3) * 0.08
        if (t < 0) continue
        const side = ((i * 0.618) % 1) * 2 - 1
        ctx.globalAlpha = Math.max(0, 1 - t) ** 0.7
        ctx.fillText(info.bits[i % info.bits.length], p.x + side * 62 * Math.sqrt(t), p.y + 30 - 74 * t + 62 * t * t)
      }
      ctx.restore()
    }
    bubble(d.words, p.x, p.y - 8, Math.min(1, age / 120, (POKE_MS - age) / 400), '#fff3c9')
  }
  /** 太長的話分成最多四行 */
  const wrap = (text: string) => {
    ctx.save()
    ctx.font = SAY_FONT
    const lines: string[] = []
    let now = ''
    for (const c of text) {
      if (now && ctx.measureText(now + c).width > 176) {
        lines.push(now)
        now = c.trimStart()
      } else now += c
    }
    if (now) lines.push(now)
    ctx.restore()
    return lines.length > 4 ? [...lines.slice(0, 3), `${[...lines[3]].slice(0, -1).join('')}…`] : lines
  }

  const drawCombo = (x: number, y: number, b: Body, now: number, own: boolean) => {
    const age = now - b.comboAt
    ctx.globalAlpha = Math.min(1, (COMBO_MS - age) / 400)
    ctx.font = '700 13px "Noto Sans TC", "Microsoft JhengHei", sans-serif'
    // 快到香腸時刻時，提示還差幾下
    const rest = FEAST_COMBO - (b.combo % FEAST_COMBO)
    outlined(own && rest <= FEAST_COMBO / 2 ? `再 ${rest} 下，香腸時刻！` : b.shout, x, y, '#fff')
    if (b.combo < 2) return
    // 每按一下彈跳一次，連擊越多字越大、顏色越熱
    const size = (17 + Math.min(b.combo, 30) * 0.5) * (1 + 0.45 * Math.exp(-age / 70))
    ctx.font = `900 ${size}px "Noto Sans TC", "Microsoft JhengHei", sans-serif`
    outlined(`${b.combo} 連擊！`, x, y - 24, b.combo < 5 ? '#fff' : b.combo < 10 ? '#ffd84d' : b.combo < 20 ? '#ff9d3c' : '#ff5c8a', 5)
  }

  /** 一根香腸（香腸時刻從天上掉下來的） */
  const drawSnack = (x: number, y: number, angle: number, size: number) => {
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(angle)
    ctx.scale(size, size)
    ctx.fillStyle = '#a93a26'
    ctx.beginPath()
    for (const d of [-1, 1]) {
      ctx.moveTo(d * 19, 0)
      ctx.lineTo(d * 26, -5)
      ctx.lineTo(d * 26, 5)
    }
    ctx.fill()
    ctx.fillStyle = '#d9603f'
    box(-20, -8, 40, 16, 8)
    ctx.fill()
    ctx.fillStyle = '#f2a07c'
    box(-12, -5.5, 20, 2.5, 1.2)
    ctx.fill()
    ctx.restore()
  }

  // 香腸時刻：天色變暖、天上掉香腸、倒數
  const drawFeast = (now: number) => {
    if (now >= feastUntil) return
    ctx.fillStyle = 'rgba(255, 90, 30, 0.16)'
    ctx.fillRect(0, 0, viewW, VIEW_H)
    if (!calm)
      for (let i = 0; i < 16; i++) {
        const y = ((now / 1000) * (55 + (i % 5) * 14) + i * 71) % (VIEW_H + 40)
        drawSnack(((i * 0.618) % 1) * viewW, y - 30, now / 700 + i, 0.8)
      }
  }
  const drawFeastTitle = (now: number) => {
    if (now >= feastUntil) return
    ctx.font = '900 24px "Noto Sans TC", "Microsoft JhengHei", sans-serif'
    outlined(`🌭 香腸時刻！ ${Math.ceil((feastUntil - now) / 1000)}`, viewW / 2, 84, '#ffd84d', 6)
  }

  // 光線、暗角，以及空氣中的光點
  const drawAir = (now: number) => {
    // 霓虹街區的光影畫在布景上，不用整個畫面再疊一層，手機比較省
    if (map.key === 'neon' && !room) return
    if (shadeOf !== scene.sky()) tintAir(scene.sky())
    const night = scene.sky().night
    for (const g of shade) {
      ctx.fillStyle = g
      ctx.fillRect(0, 0, viewW, VIEW_H)
    }
    if (calm) return
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = night > 0.5 ? (i % 2 ? '#7df0ff' : '#ff9ad8') : '#fff6dc'
      const x = (((i * 0.618 + now / (52000 + (i % 7) * 9000)) % 1) * 1.1 - 0.05) * viewW
      const y = ((i * 0.377 + Math.sin(now / 5200 + i) * 0.05) % 1) * VIEW_H
      ctx.globalAlpha = 0.18 + 0.32 * Math.max(0, Math.sin(now / 1300 + i * 2.1))
      ctx.fillRect(x, y, 1.6, 1.6)
    }
    ctx.globalAlpha = 1
  }

  // 上方小地圖：看得出大家在鎮上哪裡
  const drawMap = (now: number) => {
    if (room) {
      const here = walking.filter((id) => floorAt(other(id).x) === room!.floor).length + 1
      const text = `🗼 ${room.floor} 樓　${room.name}　👥 ${here}　${clockText()}`
      ctx.font = '700 13px "Noto Sans TC", "Microsoft JhengHei", sans-serif'
      const w = Math.min(viewW * 0.4, ctx.measureText(text).width + 28)
      ctx.fillStyle = 'rgba(30, 22, 48, 0.7)'
      box((viewW - w) / 2, 10, w, 28, 8)
      ctx.fill()
      ctx.fillStyle = '#fff'
      ctx.fillText(text, viewW / 2, 24.5, w - 16)
      return
    }
    const neon = map.key === 'neon'
    const w = Math.min(viewW * 0.36, neon ? 300 : 320)
    const h = neon ? 42 : 32
    const clock = 66 // 右邊留給時間
    const x0 = (viewW - w - clock) / 2
    const y0 = 10
    const land = neon ? NEON : { ...EDGE, x0: 0, x1: WORLD_W }
    const at = (x: number, z: number) => ({ x: x0 + ((x - land.x0) / (land.x1 - land.x0)) * w, y: y0 + 3 + ((z - land.z0) / (land.z1 - land.z0)) * (h - 6) })
    ctx.fillStyle = 'rgba(20, 14, 42, 0.68)'
    box(x0 - 8, y0, w + clock + 16, h, 8)
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.font = '700 12px "Noto Sans TC", "Microsoft JhengHei", sans-serif'
    // 霓虹街區永遠是雨夜，只顯示時間
    ctx.fillText(neon ? clockText().replace(/^\S+/, '🌧️') : clockText(), x0 + w + clock / 2 + 4, y0 + h / 2 + 0.5)
    // 城牆、主街、後巷、市集與河
    const area = (color: string, xa: number, za: number, xb: number, zb: number) => {
      const [a, b] = [at(xa, za), at(xb, zb)]
      ctx.fillStyle = color
      ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y)
    }
    if (neon) {
      area('rgba(200, 220, 255, 0.26)', NEON.x0, FRONT, NEON.x1, 110)
      area('rgba(89, 200, 255, 0.5)', NEON.x0, 110, NEON.x1, NEON.z1)
      area('rgba(200, 220, 255, 0.26)', NEON.x0, NEON.z0, NEON.x1, BACK)
      for (const x of steps) area('rgba(89, 232, 255, 0.55)', x - STEP_HALF, BACK, x + STEP_HALF, FRONT)
      area('rgba(255, 179, 71, 0.4)', BAZAAR.x - BAZAAR.half, BACK, BAZAAR.x + BAZAAR.half, FRONT)
      area('rgba(255, 110, 80, 0.4)', PLAZA.x - 104, BACK, PLAZA.x + 104, FRONT)
      ctx.font = '11px sans-serif'
      for (const [icon, x, z] of [['🌳', BANYAN.x, -20], ['🌸', PAVILION.x, -20], ['🏢', TOWER.x, -230], ['⛩️', PLAZA.x, -210], ['📌', PINNED.x, -90], ['📢', NEWS.x, -90], ['🏮', BAZAAR.x, -400], ['💬', CHAT.x, 130]] as const) {
        const p = at(x, z)
        ctx.fillStyle = '#fff'
        ctx.fillText(icon, p.x, p.y)
      }
      return drawDots(now, at)
    }
    area('rgba(190, 180, 230, 0.4)', 0, EDGE.z0, WALL.x1, WALL.z)
    area('rgba(190, 180, 230, 0.8)', CITY_GATE.x - 24, WALL.z, CITY_GATE.x + 24, CITY_GATE.south)
    area('rgba(200, 220, 255, 0.35)', 0, -60, WORLD_W, 128)
    area('rgba(200, 220, 255, 0.18)', WALL.x1, EDGE.z0, WORLD_W, -330)
    area('rgba(255, 179, 71, 0.32)', MARKET.x0, MARKET.z0, MARKET.x1, -60)
    area('rgba(89, 200, 255, 0.5)', 0, 330, WORLD_W, EDGE.z1)
    // 有佈告欄的區
    for (const k of ZONE_KEYS) {
      if (!spots.some((s) => s.spot.zone === k)) continue
      const p = at(zones[k].x, zones[k].z)
      ctx.fillStyle = zones[k].color
      ctx.globalAlpha = 0.55
      box(p.x - 14, p.y - 3.5, 28, 7, 3)
      ctx.fill()
      ctx.globalAlpha = 1
    }
    ctx.font = '11px sans-serif'
    for (const k of HOME_KEYS) {
      const p = at(homes[k].x, homes[k].z)
      ctx.fillStyle = '#fff'
      ctx.fillText(homes[k].icon, p.x, p.y - 4)
    }
    drawDots(now, at)
  }
  /** 小地圖上的人；在另一張地圖的不畫 */
  const drawDots = (now: number, at: (x: number, z: number) => { x: number; y: number }) => {
    const dot = (b: Body, color: string, r: number) => {
      if (floorAt(b.x) !== null || inNeon(b.x) !== (map.key === 'neon') || b.x < 0) return
      const p = at(b.x + b.ox, b.z + b.oz)
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(p.x, p.y, r, 0, 7)
      ctx.fill()
    }
    const chase = tagging(now)
    for (const id of walking) if (!chase?.oni.has(id)) dot(other(id), dollOf(id).coat, 3)
    if (liveEvent(now)?.goal) {
      ctx.font = '11px sans-serif'
      const p = at(map.giant.x, map.giant.z)
      ctx.fillText('🌭', p.x, p.y)
    }
    dot(mine, '#fff', 4)
  }

  // 每個人的立牌：沒有就做一個，離開的收掉
  const cardOf = (id: string, big: boolean) => {
    let c = cards.get(id)
    if (c && c.big !== big) {
      c.card.remove()
      c = undefined
    }
    const kind = { ghost: id === me }
    if (!c) cards.set(id, (c = { card: big ? scene.card(BIG.w, BIG.h, BIG.foot, BIG.density, kind) : scene.card(CARD.w, CARD.h, CARD.foot, 1, kind), paintedAt: -9999, big, drawn: '' }))
    return c
  }
  const dropCustom = (id: string) => {
    customs.get(id)?.figure?.remove()
    customs.delete(id)
  }
  const dropPerson = (id: string) => {
    cards.get(id)?.card.remove()
    cards.delete(id)
    dropCustom(id)
  }
  /** 這個人的自訂角色；走進畫面才開始下載 */
  const customOf = (id: string, near: boolean) => {
    const spec = avatars.get(id === HOST && room ? room.owner : id)
    const old = customs.get(id)
    if (old && old.spec === spec) return old
    if (old) dropCustom(id)
    if (!spec || !near) return null
    if (spec.kind === '3d' && id !== me && [...customs.values()].filter((c) => c.figure).length >= MAX_FIGURES) return null
    const own = { spec, img: null as HTMLImageElement | null, figure: spec.kind === '3d' ? scene.figure(spec) : null, heading: 0, at: 0 }
    customs.set(id, own)
    if (spec.kind === '2d') {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => (own.img = img)
      img.src = spec.url
    }
    return own
  }
  const showPerson = (id: string, b: Body, now: number, asleep: boolean) => {
    const [x, y, z] = [b.x + b.ox, b.y + b.oy, b.z + b.oz]
    const v = scene.center()
    const visible = Math.abs(x - v.x) < v.w * 0.75 + 100
    const own = customOf(id, visible)
    const c = cardOf(id, !!own?.img)
    c.card.place(x, y, z, b.grounded ? y : Math.min(y, standing(x, y, z)))
    if (own?.figure) {
      const on = visible && own.figure.ready() && !asSausage(b, now, asleep)
      own.figure.show(on)
      if (on) {
        if (moving(b)) own.heading = Math.atan2(b.dir, b.dz)
        own.figure.place(x, y, z)
        own.figure.update(calm ? 0 : Math.min(0.1, (now - own.at) / 1000), moving(b), own.heading, b.oni)
        own.at = now
        return c.card.show(false)
      }
    }
    c.card.show(visible)
    if (!visible) return
    const sausage = asSausage(b, now, asleep)
    if (!c.big && !sausage) {
      // 像素角色：換到下一張圖才重畫
      const { action, n } = poseOf(b, now, asleep)
      const look = [keyOf(dollOf(id)), b.view, action, n, b.face, b.oni, asleep, costumeOf(now)].join()
      if (look === c.drawn) return
      c.drawn = look
    } else {
      if (now - c.paintedAt < (asleep ? 1000 : REDRAW)) return
      c.paintedAt = now
      if (!c.big) c.drawn = ''
    }
    if (c.big) {
      // 大張的比較花時間，樣子沒變就不重畫
      const look = [own!.spec.path, moving(b) && Math.floor(b.step / 6), b.grounded, b.face, b.oni, asleep, asSausage(b, now, asleep) && now].join()
      if (look === c.drawn) return
      c.drawn = look
    }
    c.card.paint((g) => {
      if (asleep) g.filter = 'saturate(0.45) brightness(0.8)'
      drawPerson(g, id, b, now, asleep)
      g.filter = 'none'
    }, c.big || sausage)
  }

  // 攤位老闆：香腸本人
  let vendors: Card[] = []
  const putVendors = () => {
    for (const v of vendors) v.remove()
    vendors = map.grills.map((g, i) => {
      const card = scene.card(64, 86, 78, 1, { shadow: false })
      card.paint((c) => {
        drawSausage(c, null, 0, i % 2 ? -12 : -4)
        c.fillStyle = '#3a1710'
        c.fillRect(-7, -44, 4, 6)
        c.fillRect(4, -44, 4, 6)
        c.fillRect(-3, -34, 7, 2)
        c.fillStyle = '#fff6e4'
        c.fillRect(-12, -66, 24, 9)
        c.fillRect(-9, -73, 18, 9)
      })
      card.place(g.x, 9, g.z - 12)
      return card
    })
  }
  putVendors()

  const head = (dir: Dir, dz: Dir) => {
    const run = wish.run && (dir !== 0 || dz !== 0)
    if (dir === mine.dir && dz === mine.dz && run === mine.run) return
    mine.run = run
    mine.dir = dir
    mine.dz = dz
    if (dir) mine.face = dir
    dirty = true
  }

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    // 切走分頁再回來時，最多補算 0.25 秒
    const gap = (now - last) / 1000
    const dt = Math.min(gap, 0.25)
    last = now
    left += dt
    while (left >= STEP) {
      left -= STEP
      if (mine.grounded && now < jumpUntil && !blind(now)) {
        mine.vy = JUMP
        mine.grounded = false
        jumpUntil = 0
        dirty = true
        on.sound('jump')
      }
      const stride = STRIDE[mine.run ? 'run' : 'walk']
      const [air, foot] = [!mine.grounded, Math.floor(mine.step / stride)]
      const stay = blind(now)
      head(stay ? 0 : wish.dir, stay ? 0 : wish.dz)
      tick(mine)
      if (air && mine.grounded) on.sound('land')
      else if (mine.grounded && Math.floor(mine.step / stride) !== foot) on.sound(surface(mine.x, mine.z))
      for (const id of walking) tick(other(id))
    }
    const ease = Math.exp(-dt * 10)
    for (const id of walking) {
      const b = other(id)
      b.ox *= ease
      b.oy *= ease
      b.oz *= ease
    }

    map.stars.forEach(([sx, sy, sz], i) => {
      const near = Math.abs(sx - mine.x) < 26 && Math.abs(sz - mine.z) < 26 && Math.abs(sy - (mine.y + 30)) < 40
      if (got.has(i) || !near) return
      got.add(i)
      scene.star(i, false)
      on.stars(got.size)
      on.sound('star')
    })

    map.snacks.forEach((s, i) => {
      const ready = now >= readyAt[i]
      scene.snack(i, ready)
      if (!ready || Math.abs(s.x - mine.x) > 24 || Math.abs(s.z - mine.z) > 44 || mine.y > 60) return
      readyAt[i] = now + REGRILL_MS
      addSausage(mine, BITE_MS, now)
      dirty = true
      on.eat()
      on.sound('eat')
    })

    // 鬼碰到人；真正有沒有抓到由資料庫決定
    const chase = tagging(now)
    if (chase && mine.oni && now >= chase.hideAt)
      for (const id of walking) {
        if (chase.oni.get(id) !== false || now - (caughtAt.get(id) ?? -Infinity) < 1500) continue
        const b = other(id)
        if (Math.hypot(b.x - mine.x, b.z - mine.z) > CATCH || Math.abs(b.y - mine.y) > 50) continue
        caughtAt.set(id, now)
        on.caught(id)
      }

    const live = liveEvent(now)
    if (roasting !== !!live?.goal) setRoast((roasting = !!live?.goal) ? map.giant : null)
    const close = !!live && live.total < live.goal && Math.abs(mine.x - map.giant.x) < 140 && Math.abs(mine.z - map.giant.z) < 110
    if (close !== atGiant) on.near((atGiant = close))

    // 最近的佈告欄：站在正面才算
    let best: Placed | null = null
    let reach = 74
    for (const p of spots) {
      const d = Math.hypot(p.x - mine.x, (p.z + 30 - mine.z) * 1.15)
      if (d < reach) [best, reach] = [p, d]
    }
    // 裝飾：前後左右都可以摸得到
    let thing: Thing | null = null
    let close2 = 62
    for (const d of decors) {
      const r = Math.hypot(d.x - mine.x, d.z - mine.z)
      if (r < close2 && Math.abs(d.y - mine.y) < 70) [thing, close2] = [d, r]
    }
    // 兩種都搆得到時選比較近的
    if (thing && best && close2 < reach) best = null
    let spotHere: typeof atPlace = null
    let close3 = 70
    for (const p of places) {
      const d = Math.hypot(p.x - mine.x, p.z + 26 - mine.z)
      if (d < close3) [spotHere, close3] = [p, d]
    }
    if (spotHere && thing && close2 < close3) spotHere = null
    if (spotHere) thing = best = null
    if (spotHere !== atPlace) on.place((atPlace = spotHere)?.place ?? null)
    const id = best?.spot.id ?? null
    if (id !== atSpot) on.spot((atSpot = id))
    if (thing !== atDecor) {
      atDecor = thing
      on.decor(thing?.decor ?? null)
    }
    on.at(mine.x, mine.z)

    if (dirty ? now - lastSend > SEND_GAP : moving(mine) && now - lastSend > RESYNC) send(now)

    // 3D 畫面
    scene.look(mine.x, mine.y, mine.z, 1 - Math.exp(-dt * 7))
    showPerson(me, mine, now, false)
    for (const id of walking) showPerson(id, other(id), now, false)
    sleepers.forEach((b, id) => showPerson(id, b, now, true))
    if (host) showPerson(HOST, host, now, false)
    const v = scene.center()
    for (const d of decors) if (Math.abs(d.x - v.x) < v.w * 0.75 + 150) d.model.update(calm ? 0 : now, calm ? 1e6 : Math.min(now - d.pokedAt, 1e6))
    const giant = live && live.goal > 0 ? live : null
    scene.giant(giant && { progress: Math.min(1, giant.total / giant.goal), spin: Math.max(0, 1 - (now - turnedAt) / 260) })
    if (scene.render(now, gap, mine)) on.sound('firework')

    // 上層
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.clearRect(0, 0, viewW, VIEW_H)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    drawAir(now)
    drawFeast(now)
    if (live && !calm) drawMood(ctx, live.costume, now, viewW, VIEW_H)
    ctx.font = '500 10px "Noto Sans TC", "Microsoft JhengHei", sans-serif'
    for (const d of decors) {
      const p = onScreen(d.x, d.y, d.z + 24)
      if (p.seen) outlined(d.decor.label, p.x, p.y + 9, 'rgba(255, 250, 240, 0.92)', 3)
    }
    ctx.font = '700 13px "Noto Sans TC", "Microsoft JhengHei", sans-serif'
    for (const g of map.grills) {
      const p = onScreen(g.x, 172, g.z)
      if (p.seen) outlined('🌭', p.x, p.y, '#ffd84d')
    }
    if (giant) {
      const p = onScreen(map.giant.x, 150, map.giant.z)
      if (p.seen) drawGiantLabel(ctx, giant, p.x, p.y - 34)
    }
    // 走近的佈告欄上方有一個跳動的箭頭
    const spot = spots.find((p) => p.spot.id === atSpot)
    const target = atPlace ?? (spot && { x: spot.x, z: spot.z, y: BOARD.y + BOARD.h + 30 })
    if (target) {
      const p = onScreen(target.x, target.y, target.z)
      const y = p.y - 8 + (calm ? 0 : Math.sin(now / 180) * 3)
      ctx.fillStyle = '#ffd84d'
      ctx.strokeStyle = 'rgba(11, 12, 19, 0.85)'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(p.x - 8, y - 7)
      ctx.lineTo(p.x + 8, y - 7)
      ctx.lineTo(p.x, y + 5)
      ctx.closePath()
      ctx.stroke()
      ctx.fill()
    }
    // 遠的先畫，近的名字蓋在上面
    const crowd = [
      ...[...sleepers].map(([id, b]) => ({ id, b, asleep: true })),
      ...walking.map((id) => ({ id, b: other(id), asleep: false })),
    ].sort((a, b) => a.b.z - b.b.z)
    for (const { id, b, asleep } of [...crowd, { id: me, b: mine, asleep: false }]) {
      drawTag(id, b, now, asleep)
    }
    for (const d of decors) drawPoked(d, now)
    for (const { id, b } of crowd) drawBubble(id, b, now)
    drawBubble(me, mine, now)
    drawMap(now)
    if (blind(now)) {
      ctx.fillStyle = 'rgba(12, 6, 18, 0.93)'
      ctx.fillRect(0, 0, viewW, VIEW_H)
      ctx.font = '900 64px "Noto Sans TC", "Microsoft JhengHei", sans-serif'
      outlined(`👹 ${Math.ceil((tag!.hideAt - now) / 1000)}`, viewW / 2, VIEW_H / 2, '#ff6a5a', 8)
    }
    if (live && !chase) drawBanner(ctx, live, now, viewW / 2)
    drawFeastTitle(now)
  }
  raf = requestAnimationFrame(frame)

  /** 房間裡主人的分身 */
  let host: Body | null = null
  const putDecors = () => {
    const known = yours.filter((d) => hasDecorModel(d.code))
    const old = new Map(decors.map((d) => [d.decor.id, d]))
    for (const d of decors) d.model.remove()
    // 大樓門口的動物位置固定
    const pets = [{ ...HELPER, ...map.helper }, ...(map.key === 'neon' ? [] : HOME_KEYS.flatMap((k) => homes[k].pets)), ...(isNewYear() ? newYearPets[map.key] : [])].map((p) => ({ decor: p, x: p.x, y: ground(p.x, p.z), z: p.z }))
    // 目前這一層的擺設與 NPC
    const x0 = room ? roomX(room.floor) : 0
    const indoor = room
      ? [
          ...room.props.flatMap((code, i) => (code && ROOM.props[i] ? [{ decor: { id: `prop:${room!.floor}:${i}`, code, x: 0, label: '' }, x: x0 + ROOM.props[i].x, y: 0, z: ROOM.props[i].z }] : [])),
          ...(room.npc ? [{ decor: { id: npcId(room.floor), code: room.npc.look, x: 0, label: room.npc.name }, x: x0 + ROOM.npc.x, y: 0, z: ROOM.npc.z, lines: room.npc.lines }] : []),
        ]
      : []
    decors = [...map.decors(known), ...pets, ...indoor].flatMap((p) => {
      const model = p.decor.code === 'host' ? NO_MODEL : scene.decor(p.decor.code, p.x, p.y, p.z)
      const was = old.get(p.decor.id)
      return model ? [{ ...p, model, pokedAt: was?.pokedAt ?? -Infinity, words: was?.words ?? [] }] : []
    })
    setDecorSolids(decors.map((d) => ({ ...d, size: decorInfo[d.decor.code].size })))
  }
  /** 換房間，或同一間的內容更新 */
  const putRoom = (view: RoomView | null) => {
    room = view
    scene.setRoom(view)
    const x0 = view ? roomX(view.floor) : 0
    places = view
      ? [
          { place: { kind: 'lift' }, x: x0 + ROOM.lift, z: ROOM.back + 8, y: 130 },
          ...(view.floor === LOBBY ? [{ place: { kind: 'exit' as const }, x: x0 + EXIT, z: ROOM.back + 8, y: 130 }] : []),
          ...view.games.map((_, index) => ({ place: { kind: 'game' as const, index }, x: x0 + ROOM.posters[index], z: ROOM.back + 8, y: 142 })),
          ...(view.links ? [{ place: { kind: 'links' as const }, x: x0 + ROOM.kiosk.x, z: ROOM.kiosk.z, y: 98 }] : []),
        ]
      : streetPlaces(map.key)
    setFurniture(view?.links ? [{ x: x0 + ROOM.kiosk.x, z: ROOM.kiosk.z, w: 58, d: 20, h: 85 }] : [])
    host = view?.npc?.look === 'host' ? spawn(x0 + ROOM.npc.x, ROOM.npc.z) : null
    if (!host) dropPerson(HOST)
    putDecors()
  }

  const showEmote = (b: Body, i: number) => {
    if (!EMOTES[i]) return
    b.emote = i
    b.emoteUntil = performance.now() + 2500
  }

  return {
    setRun(on) {
      wish.run = on
    },
    setDir(dir, dz) {
      wish = { ...wish, dir, dz }
      if (!blind(performance.now())) head(dir, dz)
    },
    jump() {
      jumpUntil = performance.now() + 130
    },
    emote: (i) => showEmote(mine, i),
    receiveMove(id, m) {
      if (id === me) return
      const known = others.has(id)
      const b = other(id)
      const [px, py, pz] = [b.x + b.ox, b.y + b.oy, b.z + b.oz]
      const { sausage, ...move } = m
      Object.assign(b, move)
      const now = performance.now()
      if (sausage && !isSausage(b, now)) b.sausageFrom = now
      b.sausageUntil = now + sausage
      const near = known && Math.hypot(px - m.x, pz - m.z) < 300
      b.ox = near ? px - m.x : 0
      b.oy = near ? py - m.y : 0
      b.oz = near ? pz - m.z : 0
    },
    receiveEmote(id, i) {
      if (id !== me) showEmote(other(id), i)
    },
    shout(id, name, combo) {
      const b = id === me ? mine : other(id)
      b.shout = name
      b.combo = combo
      b.comboAt = performance.now()
    },
    say(id, text) {
      const b = id === me ? mine : others.get(id)
      if (!b) return
      b.words = text ? wrap(text) : []
      b.saidAt = performance.now()
    },
    setSpots(list) {
      notes = list
      // 霓虹街區不立佈告欄，全部收在河岸的頻道總覽
      spots = map.key === 'neon' ? [] : placeSpots(list)
      setBoards(spots.filter((p) => !p.door))
      scene.setBoards(spots.map(({ spot, x, z, door }) => ({ x, z, door, zone: spot.zone, zone_name: spot.zone_name, emoji: spot.emoji, name: spot.name })))
    },
    feast() {
      const now = performance.now()
      feastUntil = Math.max(feastUntil, now) + FEAST_MS
      addSausage(mine, FEAST_MS, now)
      for (const id of walking) addSausage(other(id), FEAST_MS, now)
    },
    setEvent(e) {
      event = e
    },
    setTag(t) {
      tag = t
      mine.oni = !!t?.oni.get(me)
      for (const id of new Set([...others.keys(), ...(t?.oni.keys() ?? [])])) if (id !== me) other(id).oni = !!t?.oni.get(id)
    },
    roast() {
      const now = performance.now()
      if (!atGiant || now - turnedAt < TURN_GAP) return
      turnedAt = now
      on.roast()
    },
    setCrowd(w, i) {
      walking = w
      idle = i
      for (const id of others.keys()) if (!w.includes(id)) others.delete(id)
      sleepers.clear()
      idle.forEach((id, n) => {
        const at = map.sleeper(n)
        sleepers.set(id, spawn(at.x, at.z))
      })
      for (const id of cards.keys()) if (id !== me && id !== HOST && !w.includes(id) && !sleepers.has(id)) dropPerson(id)
    },
    crowdByFloor() {
      const count = new Map<number, number>()
      for (const id of walking) {
        const floor = floorAt(other(id).x)
        if (floor !== null) count.set(floor, (count.get(floor) ?? 0) + 1)
      }
      return count
    },
    setPeople(list) {
      for (const p of list) {
        people.set(p.id, { name: p.display_name ?? '未命名', look: p.look })
      }
    },
    setDecors(list) {
      yours = list
      putDecors()
    },
    poke(owner, r) {
      const d = decors.find((x) => x.decor.id === owner)
      if (!d) return
      const { say, sound } = decorInfo[d.decor.code]
      d.pokedAt = performance.now()
      d.words = wrap(d.lines ? d.lines[r % d.lines.length] : say(r))
      // 太遠的聽不到
      if (Math.hypot(d.x - mine.x, d.z - mine.z) < 700) on.sound(sound)
    },
    tell(text) {
      const d = decors.find((x) => x.decor.id === HELPER.id)
      if (!d) return
      d.pokedAt = performance.now()
      d.words = wrap(text)
    },
    setDolls(list) {
      dolls = list
    },
    setAvatars(list) {
      // 內容一樣的留著，不用重新下載
      const same = (a?: AvatarSpec, b?: AvatarSpec) => a && b && a.path === b.path && a.size === b.size && a.turn === b.turn
      avatars = new Map([...list].map(([id, a]) => [id, same(avatars.get(id), a) ? avatars.get(id)! : a]))
    },
    travel(key) {
      if (key === map.key) return
      map = maps[key]
      if (room) putRoom(null)
      scene.setMap(key)
      if (roasting) setRoast(map.giant)
      got.clear()
      on.stars(0)
      readyAt = map.snacks.map(() => 0)
      putVendors()
      places = streetPlaces(key)
      this.setSpots(notes)
      this.setCrowd(walking, idle)
      putDecors()
      Object.assign(mine, map.spawn(), { y: 0, vy: 0, dir: 0, dz: 0, run: false, view: 'down', grounded: true })
      scene.look(mine.x, mine.y, mine.z, 1)
      send(performance.now())
    },
    setNotices: (titles) => scene.setNotices(titles),
    enter(view) {
      // 從街上走進大廳時站在門口，搭電梯時站在電梯前
      const door = !room && view?.floor === LOBBY
      putRoom(view)
      Object.assign(mine, view ? { x: roomX(view.floor) + (door ? EXIT : ROOM.lift), z: ROOM.back + 46 } : { x: map.door.x, z: map.door.z + 34 }, { y: 0, vy: 0, dir: 0, dz: 0, run: false, view: 'down', grounded: true })
      scene.look(mine.x, mine.y, mine.z, 1)
      send(performance.now())
    },
    setRoom(view) {
      // 別的樓層更新時，這一層不用重蓋
      if (room?.floor === view.floor && JSON.stringify(room) !== JSON.stringify(view)) putRoom(view)
    },
    // 在大樓裡時算大樓門口
    position: () => map.toDecorX(room ? map.door.x : mine.x),
    resetStars() {
      got.clear()
      stars.forEach((_, i) => scene.star(i, true))
      on.stars(0)
    },
    sync: () => send(performance.now()),
    destroy() {
      cancelAnimationFrame(raf)
      observer.disconnect()
      setBoards([])
      setDecorSolids([])
      setFurniture([])
      setRoast(null)
      scene.destroy()
    },
  }
}
