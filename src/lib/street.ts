/** 夜城街道：橫向卷軸小遊戲的世界、物理與繪圖（不含 React 與連線） */
import { drawDecor, drawSausage } from './streetLooks'
import { drawBanner, drawGiant, drawHat, drawMood, GIANT_X, TURN_GAP, type LiveEvent } from './streetEvent'

export const WORLD_W = 4800
const VIEW_H = 360
const GROUND = 300
const SPEED = 200
const GRAVITY = 1500
const JUMP = 580
const STEP = 1 / 60
const SEND_GAP = 200 // 連續變換方向時，最多每 0.2 秒送一次
const RESYNC = 3000 // 一直走的時候，每 3 秒校正一次

/** 多久沒再按語音，連擊就中斷 */
export const COMBO_MS = 2000

/** 每累積這麼多連擊，全街一起變成香腸人 */
export const FEAST_COMBO = 100
const FEAST_MS = 30000
const BITE_MS = 10000 // 吃一根香腸變身多久，時間會累加
const SAUSAGE_MAX = 10 * 60000
const REGRILL_MS = 30000 // 吃掉的香腸多久後烤好下一根

export const EMOTES = ['👋', '😂', '❤️', '🔥', '🎉']

/** 傳給其他人的狀態：只在方向改變或跳躍時送，其他人的畫面自己往下算 */
export interface MoveState {
  x: number
  y: number
  vy: number
  dir: -1 | 0 | 1
  face: -1 | 1
  /** 香腸人還剩幾毫秒，0＝沒有變身 */
  sausage: number
}

interface Body extends Omit<MoveState, 'sausage'> {
  grounded: boolean
  /** 校正位置時的視覺誤差，慢慢歸零，避免瞬移 */
  ox: number
  oy: number
  emote: number
  emoteUntil: number
  /** 語音連擊：最後按的語音、累積次數、什麼時候按的 */
  shout: string
  combo: number
  comboAt: number
  /** 香腸人：變到什麼時候、什麼時候開始變的 */
  sausageUntil: number
  sausageFrom: number
}

export interface Person {
  id: string
  display_name: string | null
  avatar_url: string | null
  /** 夜幣商店買來的外觀（0039） */
  look?: { skin?: string | null; title?: string | null }
}

/** 成員擺在街上的裝飾（0039） */
export interface Decor {
  code: string
  x: number
  label: string
}

const platforms = [
  { x: 900, y: 232, w: 130 },
  { x: 1080, y: 168, w: 120 },
  { x: 1480, y: 226, w: 110 },
  { x: 1640, y: 160, w: 110 },
  { x: 1800, y: 226, w: 110 },
  { x: 2300, y: 230, w: 160 },
  { x: 2520, y: 166, w: 140 },
  { x: 3020, y: 228, w: 120 },
  { x: 3190, y: 164, w: 110 },
  { x: 3860, y: 230, w: 120 },
  { x: 4020, y: 164, w: 120 },
  { x: 4180, y: 100, w: 150 },
]
const stars = [
  [450, 270],
  [965, 202],
  [1140, 138],
  [1535, 196],
  [1695, 130],
  [2000, 270],
  [2590, 136],
  [2900, 270],
  [3245, 134],
  [3620, 210],
  [4080, 134],
  [4255, 70],
]
// 烤香腸攤，每攤兩根
const grills = [540, 1900, 3120, 3980]
const snacks = grills.flatMap((x) => [x - 20, x + 20])
const SNACK_Y = GROUND - 57

export const STAR_TOTAL = stars.length

const places = [
  { x: 60, w: 210, h: 170, label: '夜城大門', color: '#8b7bff' },
  { x: 640, w: 190, h: 120, label: '夜城廣場', color: '#5fb8ff' },
  { x: 1230, w: 200, h: 140, label: '深夜食堂', color: '#ff9d5c' },
  { x: 2040, w: 220, h: 165, label: 'GAME JAM 基地', color: '#4fe0a0' },
  { x: 2700, w: 200, h: 135, label: '器材倉庫', color: '#f2c94c' },
  { x: 3390, w: 260, h: 170, label: '尾牙會場', color: '#ff6f91' },
  { x: 4420, w: 240, h: 150, label: '觀星台', color: '#8be0ff' },
]

// 固定亂數：每個人看到的街景都一樣
function rng(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}
function skyline(seed: number, minH: number, maxH: number) {
  const r = rng(seed)
  const list: { x: number; w: number; h: number; lights: [number, number][] }[] = []
  for (let x = 0; x < WORLD_W; ) {
    const w = 50 + r() * 70
    const h = minH + r() * (maxH - minH)
    const lights: [number, number][] = []
    for (let lx = 9; lx < w - 10; lx += 14)
      for (let ly = 12; ly < h - 8; ly += 18) if (r() < 0.28) lights.push([lx, ly])
    list.push({ x, w, h, lights })
    x += w + r() * 14
  }
  return list
}
const far = skyline(7, 90, 190)
const near = skyline(42, 50, 130)
const skyStars = (() => {
  const r = rng(99)
  return Array.from({ length: 90 }, () => [r(), r() * 170, 0.5 + r() * 1.1, r() * 6])
})()

const coats = ['#8b7bff', '#5fb8ff', '#3ec47e', '#f2a93b', '#f0746b', '#e879c7', '#4dd0c4']
const coatOf = (id: string) => coats[[...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0) % coats.length]

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
const spawn = (x: number): Body => ({
  x,
  y: GROUND,
  vy: 0,
  dir: 0,
  face: 1,
  grounded: true,
  ox: 0,
  oy: 0,
  emote: -1,
  emoteUntil: 0,
  shout: '',
  combo: 0,
  comboAt: -COMBO_MS,
  sausageUntil: 0,
  sausageFrom: -9999,
})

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
  b.x = clamp(b.x + b.dir * SPEED * STEP, 20, WORLD_W - 20)
  const before = b.y
  b.vy += GRAVITY * STEP
  b.y += b.vy * STEP
  b.grounded = false
  if (b.vy < 0) return
  // 平台只能從上面踩，從下面可以穿過去
  let floor = GROUND
  for (const p of platforms)
    if (before <= p.y && b.y >= p.y && b.x > p.x - 8 && b.x < p.x + p.w + 8) floor = Math.min(floor, p.y)
  if (b.y >= floor) {
    b.y = floor
    b.vy = 0
    b.grounded = true
  }
}

/** 其他人傳來的資料不能盡信，格式不對就丟掉 */
export function parseMove(raw: unknown): MoveState | null {
  const m = raw as Partial<MoveState> | null
  if (!m || ![m.x, m.y, m.vy, m.dir].every((n) => Number.isFinite(n))) return null
  return {
    x: clamp(m.x!, 20, WORLD_W - 20),
    y: clamp(m.y!, -400, GROUND),
    vy: clamp(m.vy!, -JUMP, 2000),
    dir: Math.sign(m.dir!) as MoveState['dir'],
    face: m.face === -1 ? -1 : 1,
    sausage: Number.isFinite(m.sausage) ? clamp(m.sausage!, 0, SAUSAGE_MAX) : 0,
  }
}

export interface Street {
  setDir: (dir: -1 | 0 | 1) => void
  jump: () => void
  /** 自己做表情 */
  emote: (i: number) => void
  receiveMove: (id: string, move: MoveState) => void
  receiveEmote: (id: string, i: number) => void
  /** 有人（含自己）按了語音，combo＝第幾連擊 */
  shout: (id: string, name: string, combo: number) => void
  /** 香腸時刻：街上所有人一起變成香腸人 */
  feast: () => void
  /** 進行中的限時活動，沒有就給 null */
  setEvent: (e: LiveEvent | null) => void
  /** 站在巨大香腸旁邊時翻一下 */
  roast: () => void
  /** 街上的人、在線但沒在街上的人（都不含自己） */
  setCrowd: (walking: string[], idle: string[]) => void
  setPeople: (people: Person[]) => void
  setDecors: (decors: Decor[]) => void
  /** 自己現在站在哪裡 */
  position: () => number
  resetStars: () => void
  /** 立刻送出目前位置（有人剛進來、剛連上線、切走分頁） */
  sync: () => void
  destroy: () => void
}

export function createStreet(
  canvas: HTMLCanvasElement,
  me: string,
  on: { move: (m: MoveState) => void; stars: (count: number) => void; eat: () => void; near: (near: boolean) => void; roast: () => void },
): Street {
  const ctx = canvas.getContext('2d')!
  const mine = spawn(300 + Math.random() * 220)
  const others = new Map<string, Body>()
  const people = new Map<string, { name: string; img: HTMLImageElement | null; url: string | null; look: Person['look'] }>()
  let decors: Decor[] = []
  const got = new Set<number>()
  let walking: string[] = []
  let idle: string[] = []
  const readyAt = snacks.map(() => 0) // 每根香腸什麼時候烤好
  let feastUntil = 0
  let event: LiveEvent | null = null
  let atGiant = false // 在巨大香腸旁邊
  let turnedAt = -9999
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  let jumpUntil = 0
  let dirty = false
  let lastSend = 0
  let last = performance.now()
  let left = 0
  let raf = 0
  let cam = 0
  let scale = 1
  let viewW = 640

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
    scale = canvas.height / VIEW_H
    viewW = canvas.width / scale
    cam = clamp(mine.x - viewW / 2, 0, WORLD_W - viewW)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()

  const other = (id: string) => {
    let b = others.get(id)
    if (!b) others.set(id, (b = spawn(300)))
    return b
  }

  const send = (now: number) => {
    dirty = false
    lastSend = now
    on.move({
      x: Math.round(mine.x),
      y: Math.round(mine.y),
      vy: Math.round(mine.vy),
      dir: mine.dir,
      face: mine.face,
      sausage: Math.max(0, Math.round(mine.sausageUntil - now)),
    })
  }

  // ---------- 繪圖 ----------
  const box = (x: number, y: number, w: number, h: number, r: number | number[]) => {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
  }

  const drawSky = (now: number) => {
    const g = ctx.createLinearGradient(0, 0, 0, GROUND)
    g.addColorStop(0, '#0a0b1a')
    g.addColorStop(0.65, '#1c1740')
    g.addColorStop(1, '#3a2560')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, viewW, VIEW_H)
    ctx.fillStyle = '#fff'
    for (const [x, y, r, phase] of skyStars) {
      ctx.globalAlpha = 0.45 + 0.35 * Math.sin(now / 900 + phase)
      ctx.fillRect(x * viewW, y, r, r)
    }
    ctx.globalAlpha = 1
    const mx = viewW * 0.78
    ctx.fillStyle = 'rgba(255, 240, 200, 0.08)'
    ctx.beginPath()
    ctx.arc(mx, 74, 46, 0, 7)
    ctx.fill()
    ctx.fillStyle = '#f8ecc8'
    ctx.beginPath()
    ctx.arc(mx, 74, 27, 0, 7)
    ctx.fill()
  }

  const drawSkyline = (list: typeof far, speed: number, wall: string, light: string) => {
    const off = cam * speed
    for (const b of list) {
      const x = b.x - off
      if (x > viewW) break
      if (x + b.w < 0) continue
      ctx.fillStyle = wall
      ctx.fillRect(x, GROUND - b.h, b.w, b.h)
      ctx.fillStyle = light
      for (const [lx, ly] of b.lights) ctx.fillRect(x + lx, GROUND - b.h + ly, 5, 7)
    }
  }

  const drawPlaces = () => {
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const p of places) {
      const x = p.x - cam
      if (x > viewW + 20 || x + p.w < -20) continue
      const top = GROUND - p.h
      ctx.fillStyle = '#171629'
      box(x, top, p.w, p.h, [8, 8, 0, 0])
      ctx.fill()
      ctx.fillStyle = p.color
      ctx.fillRect(x, top, p.w, 3)
      // 招牌
      ctx.fillStyle = '#0d0d18'
      box(x + 14, top + 16, p.w - 28, 32, 6)
      ctx.fill()
      ctx.strokeStyle = p.color
      ctx.lineWidth = 1.5
      ctx.stroke()
      ctx.fillStyle = p.color
      ctx.font = '700 16px "Noto Sans TC", "Microsoft JhengHei", sans-serif'
      ctx.fillText(p.label, x + p.w / 2, top + 33)
      // 門窗
      ctx.fillStyle = 'rgba(255, 214, 140, 0.75)'
      ctx.fillRect(x + 20, GROUND - 56, 34, 26)
      ctx.fillRect(x + p.w - 54, GROUND - 56, 34, 26)
      ctx.fillStyle = '#0d0d18'
      box(x + p.w / 2 - 19, GROUND - 56, 38, 56, 4)
      ctx.fill()
    }
    // 路燈
    for (let lx = 380; lx < WORLD_W; lx += 420) {
      const x = lx - cam
      if (x < -60 || x > viewW + 60) continue
      ctx.fillStyle = 'rgba(255, 220, 150, 0.07)'
      ctx.beginPath()
      ctx.moveTo(x, 196)
      ctx.lineTo(x - 48, GROUND)
      ctx.lineTo(x + 48, GROUND)
      ctx.fill()
      ctx.fillStyle = '#4a4768'
      ctx.fillRect(x - 2, 196, 4, GROUND - 196)
      ctx.fillStyle = '#ffe2a0'
      box(x - 9, 189, 18, 8, 4)
      ctx.fill()
    }
  }

  const drawGround = () => {
    ctx.fillStyle = '#211f38'
    ctx.fillRect(0, GROUND, viewW, VIEW_H - GROUND)
    ctx.fillStyle = '#4b4572'
    ctx.fillRect(0, GROUND, viewW, 3)
    ctx.fillStyle = '#39355a'
    for (let x = -(cam % 80); x < viewW; x += 80) ctx.fillRect(x, 332, 40, 3)
    for (const p of platforms) {
      const x = p.x - cam
      if (x > viewW || x + p.w < 0) continue
      ctx.fillStyle = '#2d2950'
      box(x, p.y, p.w, 13, 5)
      ctx.fill()
      ctx.fillStyle = '#8b7bff'
      box(x, p.y, p.w, 3, 2)
      ctx.fill()
    }
  }

  // 成員擺的裝飾，下面寫是誰的
  const drawDecors = (now: number) => {
    for (const d of decors) {
      const x = d.x - cam
      if (x < -80 || x > viewW + 80) continue
      ctx.save()
      ctx.translate(x, GROUND)
      drawDecor(ctx, d.code, calm ? 0 : now)
      ctx.restore()
      ctx.font = '500 10px "Noto Sans TC", "Microsoft JhengHei", sans-serif'
      ctx.fillStyle = 'rgba(236, 234, 246, 0.7)'
      ctx.fillText(d.label, x, GROUND + 15)
    }
  }

  const drawStars = (now: number) => {
    ctx.font = '20px sans-serif'
    stars.forEach(([sx, sy], i) => {
      const x = sx - cam
      if (got.has(i) || x < -20 || x > viewW + 20) return
      ctx.fillText('⭐', x, sy + Math.sin(now / 350 + i) * 4)
    })
  }

  const drawCape = (x: number, y: number, b: Body, id: string) => {
    // 披風與身體
    ctx.fillStyle = coatOf(id)
    ctx.beginPath()
    ctx.moveTo(x, y - 31)
    ctx.lineTo(x - b.face * (b.dir || !b.grounded ? 20 : 12), y - 10)
    ctx.lineTo(x + b.face * 4, y - 11)
    ctx.fill()
    box(x - 9, y - 32, 18, 22, 7)
    ctx.fill()
  }

  const drawSausageBody = (x: number, y: number, b: Body, now: number, skin?: string | null) => {
    const age = now - b.sausageFrom
    // 剛變身時冒一圈煙
    if (age < 450) {
      ctx.save()
      ctx.globalAlpha *= 1 - age / 450
      ctx.fillStyle = '#fff'
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        const d = 18 + age / 12
        ctx.beginPath()
        ctx.arc(x + Math.cos(a) * d, y - 38 + Math.sin(a) * d, 9 - age / 70, 0, 7)
        ctx.fill()
      }
      ctx.restore()
    }
    ctx.save()
    ctx.translate(x, y - 11)
    ctx.rotate(b.dir ? Math.sin(b.x / 9) * 0.07 + b.face * 0.08 : 0)
    const pop = 1 + 0.35 * Math.exp(-age / 90)
    ctx.scale(pop, pop)
    // 走路或跳躍時手舉起來
    drawSausage(ctx, skin, calm ? 0 : now, b.dir || !b.grounded ? -10 : 5)
    ctx.restore()
  }

  /** 一根香腸（攤位上的、天上掉下來的） */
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

  const drawGrills = (now: number) => {
    grills.forEach((gx, g) => {
      const x = gx - cam
      if (x < -60 || x > viewW + 60) return
      ctx.strokeStyle = '#6a6785'
      ctx.lineWidth = 4
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(x - 34, GROUND)
      ctx.lineTo(x - 26, GROUND - 32)
      ctx.moveTo(x + 34, GROUND)
      ctx.lineTo(x + 26, GROUND - 32)
      ctx.stroke()
      ctx.fillStyle = '#34324c'
      box(x - 44, GROUND - 46, 88, 16, 5)
      ctx.fill()
      ctx.fillStyle = '#ff7a30'
      ctx.globalAlpha = 0.8 + 0.2 * Math.sin(now / 180 + g)
      ctx.fillRect(x - 38, GROUND - 47, 76, 4)
      ctx.globalAlpha = 1
      for (const i of [g * 2, g * 2 + 1])
        if (now >= readyAt[i]) drawSnack(snacks[i] - cam, SNACK_Y + Math.sin(now / 400 + i) * 1.5, 0, 0.7)
      ctx.font = '700 13px "Noto Sans TC", "Microsoft JhengHei", sans-serif'
      ctx.lineWidth = 4
      ctx.lineJoin = 'round'
      ctx.strokeStyle = 'rgba(11, 12, 19, 0.85)'
      ctx.fillStyle = '#ffd84d'
      ctx.strokeText('烤香腸', x, GROUND - 76)
      ctx.fillText('烤香腸', x, GROUND - 76)
    })
  }

  // 香腸時刻：天色變暖、天上掉香腸、倒數
  const liveEvent = (now: number) => (event && now < event.until ? event : null)

  const drawFeast = (now: number) => {
    if (now >= feastUntil) return
    ctx.fillStyle = 'rgba(255, 110, 40, 0.15)'
    ctx.fillRect(0, 0, viewW, VIEW_H)
    if (!calm)
      for (let i = 0; i < 16; i++) {
        const y = ((now / 1000) * (55 + (i % 5) * 14) + i * 71) % (GROUND + 40)
        drawSnack(((i * 0.618) % 1) * viewW, y - 30, now / 700 + i, 0.8)
      }
  }
  const drawFeastTitle = (now: number) => {
    if (now >= feastUntil) return
    const text = `🌭 香腸時刻！ ${Math.ceil((feastUntil - now) / 1000)}`
    ctx.font = '900 24px "Noto Sans TC", "Microsoft JhengHei", sans-serif'
    ctx.lineWidth = 6
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#3a1208'
    ctx.fillStyle = '#ffd84d'
    ctx.strokeText(text, viewW / 2, 64)
    ctx.fillText(text, viewW / 2, 64)
  }

  const drawPerson = (id: string, b: Body, now: number, asleep = false) => {
    const x = b.x + b.ox - cam
    const y = b.y + b.oy
    if (x < -60 || x > viewW + 60) return
    const costume = liveEvent(now)?.costume ?? 'none'
    const sausage = isSausage(b, now) || costume === 'sausage' || (asleep && now < feastUntil)
    const info = people.get(id)
    const name = info?.name ?? '…'
    ctx.save()
    if (asleep) ctx.globalAlpha = 0.5
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
    ctx.beginPath()
    ctx.ellipse(x, y + 1, 14, 3.5, 0, 0, 7)
    ctx.fill()
    // 腳：依照走過的距離擺動
    const swing = b.grounded ? (b.dir ? Math.sin(b.x / 9) * 6 : 0) : 5
    ctx.strokeStyle = '#d9d6ee'
    ctx.lineWidth = 5
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(x - 4, y - 13)
    ctx.lineTo(x - 4 + swing, y - 3)
    ctx.moveTo(x + 4, y - 13)
    ctx.lineTo(x + 4 - swing, y - 3)
    ctx.stroke()
    if (sausage) drawSausageBody(x, y, b, now, info?.look?.skin)
    else drawCape(x, y, b, id)
    // 頭：用成員頭像。香腸人的臉在香腸上，比較小
    const hy = y - 45
    const fx = sausage ? x + b.face : x
    const fy = sausage ? y - 51 : hy
    const fr = sausage ? 12.5 : 16
    ctx.save()
    ctx.beginPath()
    ctx.arc(fx, fy, fr, 0, 7)
    ctx.fillStyle = '#30334a'
    ctx.fill()
    ctx.clip()
    const img = info?.img
    if (img?.complete && img.naturalWidth) ctx.drawImage(img, fx - fr, fy - fr, fr * 2, fr * 2)
    else {
      ctx.fillStyle = '#eceaf6'
      ctx.font = `700 ${fr - 1}px "Noto Sans TC", sans-serif`
      ctx.fillText([...name][0] ?? '?', fx, fy + 1)
    }
    ctx.restore()
    ctx.strokeStyle = id === me ? '#fff' : sausage ? 'rgba(255, 255, 255, 0.55)' : coatOf(id)
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(fx, fy, fr, 0, 7)
    ctx.stroke()
    drawHat(ctx, costume, fx, fy, fr, b.face)
    // 香腸人比較高、帽子也佔位置，名字往上移
    const hat = costume === 'party' || costume === 'santa'
    if (sausage || hat) ctx.translate(0, hat ? -17 : -9)
    // 名字
    const label = [...name].length > 12 ? [...name].slice(0, 11).join('') + '…' : name
    ctx.font = '600 12px "Noto Sans TC", "Microsoft JhengHei", sans-serif'
    const w = ctx.measureText(label).width + 12
    ctx.fillStyle = id === me ? '#7262f5' : 'rgba(11, 12, 19, 0.75)'
    box(x - w / 2, hy - 38, w, 18, 6)
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.fillText(label, x, hy - 28.5)
    const title = info?.look?.title
    if (title) {
      ctx.font = '700 11px "Noto Sans TC", "Microsoft JhengHei", sans-serif'
      ctx.lineWidth = 3
      ctx.lineJoin = 'round'
      ctx.strokeStyle = 'rgba(11, 12, 19, 0.85)'
      ctx.fillStyle = '#f5c451'
      ctx.strokeText(title, x, hy - 46)
      ctx.fillText(title, x, hy - 46)
    }
    // 有稱號時，頭上的東西往上移
    const up = title ? 15 : 0
    if (asleep) {
      ctx.font = '15px sans-serif'
      ctx.fillText('💤', x + 21, hy - 12 + Math.sin(now / 700) * 2)
    } else if (b.emote >= 0 && now < b.emoteUntil) {
      ctx.font = '28px sans-serif'
      ctx.fillText(EMOTES[b.emote], x, hy - 58 - up + Math.sin(now / 130) * 3)
    }
    let top = hy - up - (now < b.emoteUntil ? 84 : 50)
    if (id === me && isSausage(b, now)) {
      // 自己看得到還剩幾秒
      ctx.font = '700 12px "Noto Sans TC", "Microsoft JhengHei", sans-serif'
      ctx.lineWidth = 4
      ctx.lineJoin = 'round'
      ctx.strokeStyle = 'rgba(11, 12, 19, 0.85)'
      ctx.fillStyle = '#ffd84d'
      const text = `🌭 ${Math.ceil((b.sausageUntil - now) / 1000)} 秒`
      ctx.strokeText(text, x, top)
      ctx.fillText(text, x, top)
      top -= 19
    }
    if (now - b.comboAt < COMBO_MS) drawCombo(x, Math.max(top, 62), b, now, id === me)
    ctx.restore()
  }

  const drawCombo = (x: number, y: number, b: Body, now: number, own: boolean) => {
    const age = now - b.comboAt
    ctx.globalAlpha = Math.min(1, (COMBO_MS - age) / 400)
    ctx.lineJoin = 'round'
    ctx.strokeStyle = 'rgba(11, 12, 19, 0.85)'
    ctx.fillStyle = '#fff'
    ctx.font = '700 13px "Noto Sans TC", "Microsoft JhengHei", sans-serif'
    ctx.lineWidth = 4
    // 快到香腸時刻時，提示還差幾下
    const rest = FEAST_COMBO - (b.combo % FEAST_COMBO)
    const text = own && rest <= FEAST_COMBO / 2 ? `再 ${rest} 下，香腸時刻！` : b.shout
    ctx.strokeText(text, x, y)
    ctx.fillText(text, x, y)
    if (b.combo < 2) return
    // 每按一下彈跳一次，連擊越多字越大、顏色越熱
    const size = (17 + Math.min(b.combo, 30) * 0.5) * (1 + 0.45 * Math.exp(-age / 70))
    ctx.fillStyle = b.combo < 5 ? '#fff' : b.combo < 10 ? '#ffd84d' : b.combo < 20 ? '#ff9d3c' : '#ff5c8a'
    ctx.font = `900 ${size}px "Noto Sans TC", "Microsoft JhengHei", sans-serif`
    ctx.lineWidth = 5
    ctx.strokeText(`${b.combo} 連擊！`, x, y - 24)
    ctx.fillText(`${b.combo} 連擊！`, x, y - 24)
  }

  // 上方小地圖：看得出大家在街上哪裡
  const drawMap = () => {
    const w = Math.min(viewW * 0.4, 320)
    const x0 = (viewW - w) / 2
    ctx.fillStyle = 'rgba(139, 123, 255, 0.18)'
    box(x0 - 8, 10, w + 16, 14, 7)
    ctx.fill()
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)'
    box(x0 + (cam / WORLD_W) * w, 12, (viewW / WORLD_W) * w, 10, 5)
    ctx.fill()
    const dot = (b: Body, color: string, r: number) => {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(x0 + ((b.x + b.ox) / WORLD_W) * w, 17, r, 0, 7)
      ctx.fill()
    }
    for (const id of walking) dot(other(id), coatOf(id), 3)
    if (event?.goal && liveEvent(performance.now())) {
      ctx.font = '11px sans-serif'
      ctx.fillText('🌭', x0 + (GIANT_X / WORLD_W) * w, 17.5)
    }
    dot(mine, '#fff', 4)
  }

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    // 切走分頁再回來時，最多補算 0.25 秒
    const dt = Math.min((now - last) / 1000, 0.25)
    last = now
    left += dt
    while (left >= STEP) {
      left -= STEP
      if (mine.grounded && now < jumpUntil) {
        mine.vy = -JUMP
        jumpUntil = 0
        dirty = true
      }
      tick(mine)
      for (const id of walking) tick(other(id))
    }
    const ease = Math.exp(-dt * 10)
    for (const id of walking) {
      const b = other(id)
      b.ox *= ease
      b.oy *= ease
    }

    stars.forEach(([sx, sy], i) => {
      if (got.has(i) || Math.abs(sx - mine.x) > 24 || Math.abs(sy - (mine.y - 28)) > 38) return
      got.add(i)
      on.stars(got.size)
    })

    snacks.forEach((sx, i) => {
      if (now < readyAt[i] || Math.abs(sx - mine.x) > 20 || Math.abs(SNACK_Y - (mine.y - 28)) > 40) return
      readyAt[i] = now + REGRILL_MS
      addSausage(mine, BITE_MS, now)
      dirty = true
      on.eat()
    })

    const live = liveEvent(now)
    const close = !!live && live.total < live.goal && Math.abs(mine.x - GIANT_X) < 105 && mine.y > GROUND - 60
    if (close !== atGiant) on.near((atGiant = close))

    if (dirty ? now - lastSend > SEND_GAP : mine.dir !== 0 && now - lastSend > RESYNC) send(now)

    const target = clamp(mine.x - viewW / 2, 0, WORLD_W - viewW)
    cam += (target - cam) * (1 - Math.exp(-dt * 8))

    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    drawSky(now)
    drawSkyline(far, 0.25, '#1d1a3a', 'rgba(255, 214, 140, 0.22)')
    drawSkyline(near, 0.5, '#15142a', 'rgba(255, 214, 140, 0.4)')
    drawPlaces()
    drawGround()
    drawDecors(now)
    drawGrills(now)
    if (live && live.goal > 0 && Math.abs(GIANT_X - cam - viewW / 2) < viewW / 2 + 110)
      drawGiant(ctx, live, GIANT_X - cam, GROUND, now, turnedAt)
    drawStars(now)
    drawFeast(now)
    if (live && !calm) drawMood(ctx, live.costume, now, viewW, GROUND)
    // 在線但沒進遊戲的人，在廣場旁打瞌睡
    idle.forEach((id, i) => drawPerson(id, spawn(600 + ((i * 74) % (WORLD_W - 700))), now, true))
    for (const id of walking) drawPerson(id, other(id), now)
    drawPerson(me, mine, now)
    drawMap()
    if (live) drawBanner(ctx, live, now, viewW / 2)
    drawFeastTitle(now)
  }
  raf = requestAnimationFrame(frame)

  const showEmote = (b: Body, i: number) => {
    if (!EMOTES[i]) return
    b.emote = i
    b.emoteUntil = performance.now() + 2500
  }

  return {
    setDir(dir) {
      if (dir === mine.dir) return
      mine.dir = dir
      if (dir) mine.face = dir
      dirty = true
    },
    jump() {
      jumpUntil = performance.now() + 130
    },
    emote: (i) => showEmote(mine, i),
    receiveMove(id, m) {
      if (id === me) return
      const known = others.has(id)
      const b = other(id)
      const [px, py] = [b.x + b.ox, b.y + b.oy]
      const { sausage, ...move } = m
      Object.assign(b, move)
      const now = performance.now()
      if (sausage && !isSausage(b, now)) b.sausageFrom = now
      b.sausageUntil = now + sausage
      const near = known && Math.abs(px - m.x) < 300
      b.ox = near ? px - m.x : 0
      b.oy = near ? py - m.y : 0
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
    feast() {
      const now = performance.now()
      feastUntil = Math.max(feastUntil, now) + FEAST_MS
      addSausage(mine, FEAST_MS, now)
      for (const id of walking) addSausage(other(id), FEAST_MS, now)
    },
    setEvent(e) {
      event = e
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
    },
    setPeople(list) {
      for (const p of list) {
        const old = people.get(p.id)
        const name = p.display_name ?? '未命名'
        if (old && old.url === p.avatar_url) {
          old.name = name
          old.look = p.look
          continue
        }
        let img: HTMLImageElement | null = null
        if (p.avatar_url) {
          img = new Image()
          img.src = p.avatar_url
        }
        people.set(p.id, { name, img, url: p.avatar_url, look: p.look })
      }
    },
    setDecors(list) {
      decors = list
    },
    position: () => Math.round(mine.x),
    resetStars() {
      got.clear()
      on.stars(0)
    },
    sync: () => send(performance.now()),
    destroy() {
      cancelAnimationFrame(raf)
      observer.disconnect()
    },
  }
}
