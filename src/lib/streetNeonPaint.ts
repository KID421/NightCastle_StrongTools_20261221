import * as THREE from 'three'
import { rng } from './streetKit'
import {
  ARCH, BACK, BANYAN, BAZAAR, blocks, CHAT, FOUNTAIN, FRONT, MID, NEWS, neonPads, NEON_PAD, PAVILION, PINNED, PLAZA, QUAY, STEP_HALF, steps, stores, TOWER,
} from './streetNeon'

/**
 * 霓虹街區的像素畫：整條街的牆面、路面、天空都在開場時用程式畫成幾張小圖，不用下載任何圖檔。
 * 一格像素＝世界的 2 個單位，光影與倒影直接畫在圖上，所以不需要即時的影子
 */

export const Q = 2
export const FAR = { x0: 5360, x1: 11320 }
type C = CanvasRenderingContext2D
type R = () => number
const FONT = '"Noto Sans TC", "Microsoft JhengHei", sans-serif'
const WARM = '#ffc668'
const CYAN = '#35e8ff'
const PINK = '#ff4fa3'
const RED = '#ff5a36'

/** 像素圖：放大時一格一格，縮小時才混色 */
export function pixels(w: number, h: number, draw: (c: C) => void, smooth = false) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w)
  canvas.height = Math.round(h)
  draw(canvas.getContext('2d')!)
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  if (!smooth) t.magFilter = THREE.NearestFilter
  return t
}

const fill = (c: C, color: string, x: number, y: number, w: number, h: number) => {
  c.fillStyle = color
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}
const shade = (n: number, a: number) => (n > 0 ? `rgba(255, 255, 255, ${a})` : `rgba(8, 4, 30, ${a})`)
/** 一團光 */
const glow = (c: C, color: string, x: number, y: number, rx: number, ry: number, a: number) => {
  c.save()
  c.globalCompositeOperation = 'lighter'
  c.globalAlpha = a
  c.translate(x, y)
  c.scale(rx, ry)
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1)
  g.addColorStop(0, color)
  g.addColorStop(1, 'rgba(0, 0, 0, 0)')
  c.fillStyle = g
  c.fillRect(-1, -1, 2, 2)
  c.restore()
}

// ---------- 牆面 ----------
/** 磚塊或水泥板 */
function bricks(c: C, r: R, x: number, y: number, w: number, h: number, base: string, bw = 8, bh = 4) {
  fill(c, base, x, y, w, h)
  for (let j = 0; j * bh < h; j++)
    for (let i = -1; i * bw < w; i++) {
      const left = Math.max(x, x + i * bw + (j % 2 ? bw / 2 : 0))
      const right = Math.min(x + w, x + (i + 1) * bw + (j % 2 ? bw / 2 : 0))
      const top = y + j * bh
      const tall = Math.min(bh, y + h - top)
      if (right <= left) continue
      const n = r()
      if (n < 0.4) fill(c, shade(n < 0.2 ? 1 : -1, 0.03 + n * 0.16), left, top, right - left, tall)
      fill(c, 'rgba(10, 4, 34, 0.26)', left, top + tall - 1, right - left, 1)
      fill(c, 'rgba(10, 4, 34, 0.2)', right - 1, top, 1, tall)
    }
}

function vines(c: C, r: R, x: number, y: number, w: number, long: number) {
  for (let i = 0; i < w; i += 2) {
    const n = long * (0.25 + r() * 0.75) * (0.5 + 0.5 * Math.sin((i / w) * Math.PI))
    for (let k = -2; k < n; k += 2) fill(c, ['#1e5a4a', '#2f7d56', '#4c9d5c', '#173f42'][(r() * 4) | 0], x + i + (r() * 3 - 1), y + k, 2 + r() * 2, 2)
    if (r() < 0.12) fill(c, r() < 0.5 ? '#ff7fc0' : '#d46bd8', x + i, y + r() * n * 0.6, 2, 2)
  }
}

function litWindow(c: C, r: R, x: number, y: number, w: number, h: number, on: boolean, bars: boolean) {
  fill(c, '#1a1430', x - 2, y - 2, w + 4, h + 4)
  fill(c, 'rgba(255, 255, 255, 0.14)', x - 2, y + h + 2, w + 4, 1)
  if (on) {
    fill(c, WARM, x, y, w, h)
    fill(c, '#ffe6a4', x, y + 1, w, h * 0.45)
    // 窗簾與屋內的東西
    fill(c, '#e08a48', x, y, 2 + r() * 3, h)
    fill(c, '#e08a48', x + w - 3, y, 3, h)
    fill(c, 'rgba(140, 60, 30, 0.5)', x + r() * w * 0.5 + 2, y + h - 4 - r() * 3, 4 + r() * 5, 6)
    glow(c, '#ff9a4a', x + w / 2, y + h / 2, w * 1.5, h * 1.7, 0.32)
  } else {
    fill(c, '#2b2750', x, y, w, h)
    fill(c, '#3c3a70', x, y, w, 2)
    fill(c, '#454588', x + 2, y + 3, 2, h - 5)
  }
  for (let i = 1; i < 3; i++) fill(c, '#241a3a', x + (w * i) / 3, y, 1, h)
  fill(c, '#241a3a', x, y + h * 0.4, w, 1)
  if (!bars) return
  // 鐵窗
  const metal = on ? '#54406a' : '#6d679a'
  for (let i = -1; i <= w + 1; i += 3) fill(c, metal, x + i, y - 3, 1, h + 6)
  for (const k of [-3, h * 0.33, h * 0.66, h + 2]) fill(c, metal, x - 1, y + k, w + 3, 1)
}

const aircon = (c: C, x: number, y: number) => {
  fill(c, '#1d1734', x - 1, y - 1, 19, 13)
  fill(c, '#a9a6c4', x, y, 17, 11)
  fill(c, '#d6d3ea', x, y, 17, 2)
  fill(c, '#4a4668', x + 2, y + 3, 8, 7)
  for (const k of [4, 6, 8]) fill(c, '#8582a6', x + 3, y + k, 6, 1)
  fill(c, '#6c688e', x + 12, y + 4, 3, 5)
}

const tank = (c: C, x: number, y: number) => {
  fill(c, '#4b4a70', x + 2, y + 18, 2, 8)
  fill(c, '#4b4a70', x + 15, y + 18, 2, 8)
  for (let i = 0; i < 20; i++) fill(c, ['#5b5f86', '#8f95bd', '#c9d0ee', '#a4abd0', '#7a80a8', '#565a80'][Math.min(5, (i / 3.4) | 0)], x + i, y + 2, 1, 17)
  fill(c, '#a9b0d4', x + 3, y, 14, 2)
  for (const k of [6, 12]) fill(c, 'rgba(20, 14, 50, 0.4)', x, y + k, 20, 1)
}

/** 一樓的店面：拱門、攤位、玻璃門、木門 */
function shopfront(c: C, r: R, x: number, w: number, floor: number, kind: number) {
  const top = floor - 32
  fill(c, '#171029', x, top, w, 32)
  if (kind === 0) {
    // 小吃店：暖光、櫃臺、紅白棚子與圓凳
    fill(c, WARM, x + 2, top + 2, w - 4, 20)
    fill(c, '#ffe9b0', x + 2, top + 2, w - 4, 6)
    for (let i = 4; i < w - 8; i += 7) fill(c, ['#b5532f', '#8a3f2c', '#d88a3c'][(r() * 3) | 0], x + i, top + 10 + r() * 3, 4, 8)
    fill(c, '#7a3b2c', x, top + 20, w, 12)
    fill(c, '#a9583a', x, top + 20, w, 2)
    for (let i = 0; i < w; i += 6) fill(c, (i / 6) % 2 ? '#f6e9e0' : '#d8453e', x + i, top - 3, 6, 7)
    for (let i = 6; i < w - 6; i += 12) {
      fill(c, '#5c2c2a', x + i, floor - 7, 6, 2)
      fill(c, '#3a1c28', x + i + 2, floor - 5, 2, 5)
    }
  } else if (kind === 1) {
    // 拱門與木門
    c.fillStyle = '#0f0a20'
    c.beginPath()
    c.arc(x + w / 2, top + 12, w / 2, Math.PI, 0)
    c.fill()
    fill(c, '#f0a850', x + 4, top + 2, w - 8, 30)
    c.fillStyle = '#ffd98a'
    c.beginPath()
    c.arc(x + w / 2, top + 9, w / 2 - 4, Math.PI, 0)
    c.fill()
    for (const s of [0.18, 0.54]) {
      fill(c, '#5a2f2e', x + w * s, top + 8, w * 0.28, 24)
      fill(c, '#ffcf7e', x + w * s + 2, top + 11, w * 0.28 - 4, 9)
    }
  } else if (kind === 2) {
    // 青色玻璃門
    fill(c, '#1c5a78', x + 2, top + 1, w - 4, 31)
    fill(c, '#46c6dc', x + 3, top + 3, w - 6, 11)
    fill(c, '#a4f4ff', x + 3, top + 3, w - 6, 3)
    for (let i = 3; i < w - 4; i += 11) fill(c, '#123048', x + i, top + 1, 1, 31)
    fill(c, '#123048', x + 2, top + 15, w - 4, 1)
  } else {
    // 鐵捲門
    fill(c, '#4a4672', x + 1, top + 1, w - 2, 31)
    for (let i = 3; i < 31; i += 3) fill(c, '#322d58', x + 1, top + i, w - 2, 1)
    fill(c, '#6d68a0', x + 1, top + 1, w - 2, 1)
    fill(c, '#e0508c', x + w * 0.3, top + 12, w * 0.4, 7)
  }
  if (kind !== 3) glow(c, kind === 2 ? '#2fb8d8' : '#ff8a3a', x + w / 2, floor - 10, w, 34, 0.42)
}

/** 一棟老公寓。floor＝地面在哪一列，h＝樓高（像素） */
function house(c: C, r: R, x: number, w: number, floor: number, h: number, first: number) {
  const base = ['#4c4474', '#564a70', '#443f6c', '#5c4c6c', '#4a4a78'][(r() * 5) | 0]
  const top = floor - h
  bricks(c, r, x, top, w, h, base, r() < 0.5 ? 10 : 7, 5)
  // 樓上的窗
  const cols = Math.max(2, Math.floor(w / 46))
  const each = w / cols
  for (let y = top + 13, row = 0; y < floor - 66; y += 38, row++) {
    for (let i = 0; i < cols; i++) {
      const wide = Math.min(30, each - 16)
      const wx = x + each * (i + 0.5) - wide / 2
      litWindow(c, r, wx, y, wide, 19, r() < 0.56, r() < 0.62)
      if (r() < 0.36) aircon(c, wx + wide - 4, y + 25)
      if (r() < 0.36) vines(c, r, wx - 2, y + 22, wide, 9)
    }
    fill(c, 'rgba(12, 6, 36, 0.4)', x, y + 33, w, 2)
    fill(c, 'rgba(255, 255, 255, 0.1)', x, y + 32, w, 1)
  }
  // 雨水管
  fill(c, '#2c2650', x + w - 6, top, 2, h - 38)
  fill(c, '#6d68a0', x + w - 6, top, 1, h - 38)
  // 女兒牆、欄杆、水塔與植物
  fill(c, '#6d669a', x - 1, top - 3, w + 2, 3)
  fill(c, '#231c42', x - 1, top, w + 2, 2)
  if (r() < 0.6) {
    for (let i = 2; i < w; i += 5) fill(c, '#5a5486', x + i, top - 12, 1, 9)
    fill(c, '#7d78ac', x, top - 13, w, 1)
  }
  if (r() < 0.62) tank(c, x + 8 + r() * (w - 40), top - 27)
  if (r() < 0.5) {
    fill(c, '#57517f', x + w * 0.7, top - 24, 1, 21)
    for (const k of [0, 4]) fill(c, '#57517f', x + w * 0.7 - 5, top - 22 + k, 11, 1)
  }
  if (r() < 0.7) vines(c, r, x + r() * (w - 44), top - 2, 40, 26)
  // 騎樓：屋簷、柱子與店面
  const eave = floor - 40
  for (let i = 0; i < w; i += 4) fill(c, (i / 4) % 2 ? '#7c3140' : '#97404a', x + i, eave - 4, 4, 6)
  fill(c, '#c46a5c', x, eave - 5, w, 1)
  fill(c, '#1c1434', x, eave + 2, w, 2)
  bricks(c, r, x, eave + 4, w, 36, '#5a5278', 8, 6)
  const n = Math.max(1, Math.round(w / 52))
  const gap = w / n
  for (let i = 0; i < n; i++) {
    shopfront(c, r, x + gap * i + 7, gap - 14, floor, (first + i) % 4)
    // 柱子旁的壁燈
    fill(c, '#ffe2a0', x + gap * i + 1, floor - 25, 3, 5)
    glow(c, '#ffab4e', x + gap * i + 2, floor - 23, 13, 17, 0.6)
  }
}

/** 一整排房子；gaps 是留空的地方 */
function terrace(c: C, r: R, floor: number, low: number, high: number, spans: [number, number][]) {
  let k = 0
  for (const [from, to] of spans) {
    // 太窄的空隙只夠放一根磚柱
    if (to - from < 40) {
      bricks(c, r, from, floor - low, to - from, low, '#4c4474')
      fill(c, '#6d669a', from, floor - low, to - from, 3)
      continue
    }
    for (let x = from; x < to; k++) {
      let w = 84 + r() * 66
      if (to - x - w < 60) w = to - x
      house(c, r, Math.round(x), Math.round(w), floor, Math.round(low + r() * (high - low)), k)
      x += Math.round(w)
    }
  }
}
const px = (x: number) => (x - FAR.x0) / Q
const WIDE = (FAR.x1 - FAR.x0) / Q

/** 前排房子的位置換成圖上的格子 */
const rows = () => blocks(FAR.x0, FAR.x1).map(([a, b]) => [px(a), px(b)] as [number, number])

// 比中排矮，站在前排才看得到後面的街
export const FACADE = 254
/** 街北的店面 */
export const facade = () =>
  pixels(WIDE, FACADE / Q, (c) => {
    terrace(c, rng(41), FACADE / Q, 82, 98, rows())
  })

export const REAR = MID.y
/** 撐住中排的那一面牆：畫成一排房子，加上大門裡面的小巷 */
export const rear = () =>
  pixels(WIDE, REAR / Q, (c) => {
    const r = rng(97)
    const floor = REAR / Q
    terrace(c, r, floor, floor, floor, [[0, WIDE]])
    c.globalCompositeOperation = 'source-atop'
    fill(c, 'rgba(22, 14, 62, 0.46)', 0, 0, WIDE, floor)
    c.globalCompositeOperation = 'source-over'
    for (let x = 20; x < WIDE; x += 50 + r() * 110) vines(c, r, x, 1, 18 + r() * 34, 22)
    alleyView(c, r, px(ARCH.x - ARCH.alley), floor, ARCH.alley)
  })

/** 往遠處延伸的老街：兩排房子向中間收，盡頭是藍紫色的天光 */
function alleyView(c: C, r: R, x: number, floor: number, w: number) {
  const top = 0
  const mid = x + w / 2
  const eye = floor - 32
  const sky = c.createLinearGradient(0, top, 0, eye)
  sky.addColorStop(0, '#18124a')
  sky.addColorStop(1, '#4a4ac0')
  c.fillStyle = sky
  c.fillRect(x, top, w, floor)
  // 遠方的樓
  for (let i = 0; i < 9; i++) fill(c, i % 2 ? '#2b2668' : '#352d78', mid - 16 + i * 4, eye - 12 - r() * 26, 4, 60)
  glow(c, '#5a7cff', mid, eye, 26, 30, 0.7)
  // 路面
  for (let y = eye; y < floor; y++) {
    const t = (y - eye) / (floor - eye)
    const half = 5 + t * (w / 2)
    fill(c, y % 4 ? '#3b3568' : '#2a2552', mid - half, y, half * 2, 1)
    for (const [d, color] of [[-0.5, WARM], [0.52, RED], [0.08, '#6a7cff'], [-0.2, PINK]] as const) if (r() < 0.62) fill(c, color, mid + d * half - 1 - t * 2 * r(), y, 1 + t * 4 * r(), 1)
  }
  // 兩側的房子：一欄一欄畫，越靠近中間越矮越小
  for (const side of [-1, 1])
    for (let i = 0; i < w / 2 - 5; i++) {
      const t = 1 - i / (w / 2 - 5) // 1＝最靠近
      const at = side < 0 ? x + i : x + w - 1 - i
      const roof = eye - 8 - t * 56
      const foot = eye + 1 + t * (floor - eye - 1)
      const unit = (Math.log(1 / Math.max(0.05, t)) * 3.1) % 1 // 透視的間隔
      fill(c, unit < 0.12 ? '#241d48' : '#453c70', at, roof, 1, foot - roof)
      if (unit > 0.24 && unit < 0.84) {
        fill(c, unit > 0.5 && unit < 0.55 ? '#5a2f2e' : WARM, at, foot - t * 27 - 1, 1, t * 23 + 1)
        fill(c, '#ffe9b0', at, foot - t * 27 - 1, 1, t * 7)
        fill(c, unit < 0.6 ? '#ffb95e' : '#2b2750', at, foot - t * 62, 1, t * 16)
      }
      fill(c, '#8f3c48', at, foot - t * 33, 1, Math.max(1, t * 4))
    }
  // 一串一串的燈籠
  for (let k = 0; k < 4; k++) {
    const t = 1 - k * 0.24
    for (let i = 0; i <= 8; i++) {
      const u = i / 8
      const lx = mid + (u - 0.5) * (w - 8) * t
      const ly = eye - t * 50 + Math.sin(u * Math.PI) * 9 * t
      const s = Math.max(1, Math.round(4 * t))
      fill(c, RED, lx, ly, s, s)
      fill(c, '#ffd070', lx, ly + s / 2, s, 1)
      glow(c, RED, lx + s / 2, ly + s / 2, s * 3, s * 3, 0.35)
    }
  }
}

/** 小巷與市集兩側的牆 */
export const SIDE = 176
export const sideWall = () =>
  pixels((FRONT - BACK) / Q, SIDE / Q, (c) => {
    const r = rng(12)
    house(c, r, 0, (FRONT - BACK) / Q, SIDE / Q, SIDE / Q, 0)
    fill(c, 'rgba(18, 10, 54, 0.3)', 0, 0, (FRONT - BACK) / Q, SIDE / Q)
  })

// ---------- 中排的商店街 ----------
export const SHOPS = 260
export const shops = () =>
  pixels(WIDE, SHOPS / Q, (c) => {
    const r = rng(133)
    const floor = SHOPS / Q
    terrace(c, r, floor, 78, 92, [[0, WIDE]])
    for (const s of stores) store(c, r, s.kind, px(s.x - s.w / 2), s.w / Q, floor)
  })

/** 有招牌的四家店，蓋在原本的店面上 */
function store(c: C, r: R, kind: (typeof stores)[number]['kind'], x: number, w: number, floor: number) {
  const top = floor - 36
  fill(c, '#171029', x - 2, top - 16, w + 4, 52)
  const mart = kind === 'mart'
  fill(c, mart ? '#fff4d0' : WARM, x, top, w, 34)
  fill(c, mart ? '#ffffff' : '#ffe9b0', x, top, w, 8)
  if (mart) {
    // 便利商店：貨架與自動門
    for (let i = 3; i < w - 6; i += 5) for (const y of [11, 18, 25]) fill(c, ['#e0584a', '#4fa8c8', '#6fc08a', '#f0a83c', '#b86ad0'][(r() * 5) | 0], x + i, top + y, 3, 4)
    for (const y of [15, 22, 29]) fill(c, '#b8a888', x + 2, top + y, w - 4, 1)
    fill(c, '#bfeef0', x + w / 2 - 15, top + 6, 30, 28)
    fill(c, '#ffffff', x + w / 2 - 12, top + 9, 4, 20)
    for (let i = 0; i <= 6; i++) fill(c, '#2c5a5c', x + (w * i) / 6 - (i === 6 ? 1 : 0), top, 1, 34)
    fill(c, '#2c5a5c', x + w / 2, top + 6, 1, 28)
    fill(c, '#5a7a80', x, top + 33, w, 3)
  } else {
    // 櫃臺、後面的架子與凳子
    const tea = kind === 'tea'
    for (let i = 4; i < w - 6; i += 6) fill(c, (tea ? ['#d88ac8', '#8a5fc0', '#f4c46a', '#8fd0a0'] : ['#b5532f', '#8a3f2c', '#d88a3c', '#6f8a4a'])[(r() * 4) | 0], x + i, top + 9 + r() * 3, 4, 8)
    fill(c, tea ? '#7a4a9a' : '#7a3b2c', x, top + 21, w, 15)
    fill(c, tea ? '#e0a8f0' : '#c4703a', x, top + 21, w, 2)
    for (let i = 0; i < w; i += 6) fill(c, (i / 6) % 2 ? '#f6e9e0' : tea ? '#b45ad0' : '#d8453e', x + i, top - 1, Math.min(6, w - i), 6)
    if (tea) for (let i = 8; i < w - 8; i += 14) {
      // 一杯一杯的手搖飲
      fill(c, '#f4dcc0', x + i, top + 14, 5, 7)
      fill(c, '#8a5a3c', x + i, top + 17, 5, 4)
      fill(c, '#ff6fb0', x + i + 3, top + 11, 1, 3)
    }
    else for (let i = 6; i < w - 8; i += 13) {
      fill(c, '#d8854a', x + i, floor - 9, 8, 2)
      fill(c, '#3a1c28', x + i + 3, floor - 7, 2, 7)
    }
    if (kind === 'stew') for (let i = 5; i < w - 6; i += 12) {
      fill(c, RED, x + i, top + 6, 5, 6)
      fill(c, '#ffd070', x + i + 1, top + 8, 3, 2)
    }
  }
  glow(c, mart ? '#8fffd0' : '#ff9a3a', x + w / 2, floor - 12, w * 0.8, 40, 0.34)
}

/** 四家店的招牌放在同一張圖，由上到下 */
export const SIGN = { w: 240, h: 30 }
const signLook = { mart: ['#2fd08a', '#0f7a50'], snack: ['#ff7a4a', '#7a1a20'], tea: ['#ff8fe0', '#6a2a80'], stew: ['#ff9a4a', '#7a1e1c'] } as const
export const storeSigns = () => sharp(SIGN.w, SIGN.h * stores.length, (c) => {
  stores.forEach(({ kind, name, w: wide }, i) => {
    const w = wide + 6
    c.save()
    c.translate(0, i * SIGN.h)
    frame(c, w, SIGN.h, signLook[kind][0], signLook[kind][1])
    if (kind === 'mart') for (const [y, color] of [[22, '#ffffff'], [24, '#ff8a3a']] as const) fill(c, color, 6, y, w - 12, 2)
    words(c, name, w / 2, kind === 'mart' ? 13 : 16.5, kind === 'mart' ? 18 : 21, '#fff8e4', signLook[kind][0])
    c.restore()
  })
})

/** 石階：一階一階往上，中間是青色的雙向箭頭 */
export const RISE = Math.hypot(FRONT - BACK, MID.y)
export const stairs = () =>
  pixels(STEP_HALF, RISE / Q, (c) => {
    const r = rng(29)
    const [w, h] = [STEP_HALF, RISE / Q]
    for (let y = 0; y < h; y += 7) {
      fill(c, '#6d659c', 0, y, w, 4)
      fill(c, '#9a92c8', 0, y, w, 1)
      fill(c, '#332c5a', 0, y + 4, w, 3)
      for (let x = (y * 5) % 14; x < w; x += 14) fill(c, 'rgba(20, 12, 50, 0.4)', x, y + 1, 1, 3)
      if (r() < 0.5) fill(c, 'rgba(255, 200, 110, 0.35)', r() * w * 0.8, y + 1, 5 + r() * 9, 2)
    }
    for (const x of [0, w - 5]) {
      fill(c, '#8880b4', x, 0, 5, h)
      fill(c, '#4a436e', x + (x ? 0 : 4), 0, 1, h)
      for (let y = 16; y < h; y += 34) glow(c, '#ffab4e', x + 2, y, 16, 16, 0.6)
    }
    const [mid, half] = [w / 2, 24]
    glow(c, CYAN, mid, h / 2, 20, 40, 0.5)
    fill(c, CYAN, mid - 2, h / 2 - half, 4, half * 2)
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) fill(c, CYAN, mid - i, h / 2 + s * (half + 6 - i) - 1, i * 2, 2)
  })

/** 高架軌道的一段：橋面、霓虹燈帶與橋墩，左右接起來重複 */
export const DECK = { w: 240, h: 260 }
export const deck = () => {
  const t = pixels(DECK.w / Q, DECK.h / Q, (c) => {
    const w = DECK.w / Q
    for (let i = 0; i < w; i += 6) fill(c, '#5a5890', i, 0, 1, 7)
    fill(c, '#8f8cc4', 0, 0, w, 1)
    fill(c, '#a29cd0', 0, 7, w, 2)
    fill(c, '#5f5a90', 0, 9, w, 10)
    fill(c, CYAN, 0, 12, w, 2)
    for (let i = 0; i < w; i += 20) fill(c, '#d8fbff', i, 12, 9, 2)
    fill(c, '#3a3468', 0, 19, w, 4)
    for (let i = 0; i < w; i += 15) fill(c, 'rgba(14, 8, 44, 0.5)', i, 7, 1, 16)
    // 橋墩
    fill(c, '#4a447c', 40, 23, 40, 5)
    fill(c, PINK, 44, 25, 32, 2)
    fill(c, '#3f3a70', 47, 28, 26, 102)
    fill(c, '#5d5894', 47, 28, 5, 102)
    fill(c, '#2a2554', 68, 28, 5, 102)
    for (let y = 40; y < 130; y += 14) fill(c, 'rgba(14, 8, 44, 0.45)', 47, y, 26, 1)
  })
  t.wrapS = THREE.RepeatWrapping
  return t
}

/** 列車與後面拖著的光；車頭朝左 */
export const TRAIN = { w: 1080, h: 62 }
export const train = () =>
  pixels(TRAIN.w / Q, TRAIN.h / Q, (c) => {
    const long = 372
    const end = TRAIN.w / Q
    for (const [y, tall, a] of [[6, 1, 0.5], [10, 6, 0.55], [19, 2, 0.8], [24, 1, 0.5]]) {
      const g = c.createLinearGradient(long, 0, end, 0)
      g.addColorStop(0, `rgba(80, 232, 255, ${a})`)
      g.addColorStop(1, 'rgba(80, 160, 255, 0)')
      c.fillStyle = g
      c.fillRect(long - 4, y, end - long, tall)
    }
    c.beginPath()
    for (const [x, y] of [[2, 25], [3, 20], [12, 13], [26, 6], [40, 2], [long - 6, 2], [long, 6], [long, 27], [6, 27]]) c.lineTo(x, y)
    c.closePath()
    c.save()
    c.clip()
    fill(c, '#dfe4fa', 0, 0, long, 28)
    fill(c, '#ffffff', 0, 2, long, 2)
    fill(c, '#9aa2d0', 0, 20, long, 8)
    fill(c, '#5c639a', 0, 25, long, 3)
    fill(c, CYAN, 0, 19, long, 1)
    // 擋風玻璃與車窗
    for (let i = 0; i < 9; i++) fill(c, '#14264c', 14 + i * 2, 13 - i, 26 - i * 2, 1)
    for (let x = 46; x < long - 8; x += 13) {
      if ([124, 248].some((j) => Math.abs(x + 5 - j) < 9)) continue
      fill(c, '#14304c', x - 1, 7, 12, 9)
      fill(c, '#48dcff', x, 8, 10, 7)
      fill(c, '#c8fbff', x, 8, 10, 2)
    }
    for (const x of [124, 248]) fill(c, '#3a4074', x - 1, 0, 3, 28)
    fill(c, '#fff6c0', 5, 19, 7, 3)
    c.restore()
  })

/** 路人：每列一個人，四張走路的圖 */
export const WALK = { w: 32, h: 44, frames: 4 }
export const crowd = (count: number, draw: (c: C, who: number, frame: number) => void) =>
  pixels(WALK.w * WALK.frames, WALK.h * count, (c) => {
    c.imageSmoothingEnabled = false
    for (let i = 0; i < count; i++)
      for (let f = 0; f < WALK.frames; f++) {
        c.save()
        c.translate((f + 0.5) * WALK.w, i * WALK.h + 41)
        c.scale(1 / Q, 1 / Q)
        draw(c, i, f)
        c.restore()
      }
  })

export const SKY = { x0: FAR.x0 - 1100, x1: FAR.x1 + 1100, y0: 130, y1: 850, z: -1100 }
/** 雨夜的天空、月亮與遠方的霓虹大樓 */
export const sky = () =>
  pixels((SKY.x1 - SKY.x0) / 4, (SKY.y1 - SKY.y0) / 4, (c) => {
    const r = rng(7)
    const [w, h] = [c.canvas.width, c.canvas.height]
    const g = c.createLinearGradient(0, 0, 0, h)
    for (const [at, color] of [[0, '#0b0a2c'], [0.5, '#17134a'], [1, '#3a2478']] as const) g.addColorStop(at, color)
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    for (let i = 0; i < 90; i++) fill(c, '#8f8ae0', r() * w, r() * h * 0.5, 1, 1)
    for (let i = 0; i < 60; i++) {
      const [x, y, n] = [r() * w, 14 + r() * 84, 18 + r() * 36]
      for (let k = 0; k < 4; k++) fill(c, 'rgba(82, 74, 168, 0.22)', x + r() * n * 0.5, y + k * 2, n * (0.4 + r() * 0.6), 2)
    }
    const tower = (x: number, wide: number, tall: number) => {
      const neon = [CYAN, PINK, '#7a6bff'][(r() * 3) | 0]
      fill(c, ['#241c5c', '#2b2168', '#1e1a52'][(r() * 3) | 0], x, h - tall, wide, tall)
      for (let y = h - tall + 4; y < h; y += 4) for (let i = 2; i < wide - 2; i += 3) if (r() < 0.42) fill(c, r() < 0.55 ? neon : WARM, x + i, y, 2, 2)
      if (r() < 0.6) fill(c, neon, x, h - tall, wide, 1)
      if (r() < 0.5) {
        fill(c, '#3b3488', x + wide / 2, h - tall - 9, 1, 9)
        fill(c, RED, x + wide / 2, h - tall - 10, 1, 2)
      }
    }
    for (let x = 0; x < w; ) {
      const wide = 14 + r() * 20
      tower(x, wide, 54 + r() * r() * 46)
      x += wide + r() * 7
    }
    // 101：一節一節往上，頂端是尖塔
    const cx = Math.round((8700 - SKY.x0) / 4)
    const [body, edge] = ['#1f6f8f', '#59f0ff']
    glow(c, CYAN, cx, h - 90, 40, 60, 0.4)
    fill(c, body, cx - 10, h - 76, 20, 76)
    for (let i = 0; i < 8; i++) {
      const y = h - 76 - (i + 1) * 6
      for (let k = 0; k < 6; k++) fill(c, body, cx - 6 - k * 0.5, y + 5 - k, 12 + k, 1)
      fill(c, edge, cx - 9, y, 18, 1)
      fill(c, '#a8fbff', cx - 4, y + 2, 2, 2)
      fill(c, '#a8fbff', cx + 2, y + 2, 2, 2)
    }
    fill(c, body, cx - 4, h - 130, 8, 7)
    fill(c, edge, cx - 4, h - 131, 8, 1)
    fill(c, edge, cx - 1, h - 144, 2, 13)
    fill(c, RED, cx - 1, h - 146, 2, 2)
    // 月亮只有一個，掛在市集上空
    const [mx, my] = [((9420 - SKY.x0) / 4) | 0, h - 112]
    glow(c, '#8f9cff', mx, my, 34, 34, 0.55)
    c.fillStyle = '#e4ecff'
    c.beginPath()
    c.arc(mx, my, 10, 0, 7)
    c.fill()
    for (const [x, y, n] of [[-4, -3, 3], [2, 2, 4], [3, -5, 2]]) fill(c, '#b9c6ec', mx + x, my + y, n, n - 1)
  })

// ---------- 路面 ----------
/** 會倒映在濕地上的光 [x, z, 顏色, 寬, 強度] */
export type Lamp = [x: number, z: number, color: string, wide: number, power: number]
const lights: Lamp[] = [
  [TOWER.x, TOWER.z, CYAN, 230, 1], [TOWER.x - 20, TOWER.z, WARM, 90, 1],
  [ARCH.x - 118, ARCH.z + 20, RED, 60, 1], [ARCH.x + 118, ARCH.z + 20, RED, 60, 1], [ARCH.x, ARCH.z - 20, WARM, 90, 0.7],
  [PINNED.x, PINNED.z, CYAN, 100, 0.9], [NEWS.x, NEWS.z, '#ff8a3a', 140, 1],
  [BAZAAR.x - 160, -60, WARM, 110, 1], [BAZAAR.x + 160, -60, WARM, 110, 1], [BAZAAR.x, -100, RED, 200, 0.6],
  [CHAT.x, CHAT.z, CYAN, 150, 0.3],
  [FOUNTAIN.x, FOUNTAIN.z + 40, CYAN, 120, 0.7], [BANYAN.x - 130, -30, WARM, 60, 0.7], [BANYAN.x + 150, -30, WARM, 60, 0.7],
  [PAVILION.x, PAVILION.z + 80, WARM, 130, 0.8], [9880, -40, PINK, 120, 0.6], [10270, -30, PINK, 120, 0.6],
]
export const FLOOR = { z0: BACK, z1: QUAY + 10 }
export const floor = () =>
  pixels(WIDE, (FLOOR.z1 - FLOOR.z0) / Q, (c) => {
    const r = rng(5)
    const h = c.canvas.height
    const py = (z: number) => (z - FLOOR.z0) / Q
    // 石板：遠近兩側是小塊的人行道，中間是大塊的路面
    paving(c, r, h, (y) => y > py(-66) && y < py(104))
    for (const z of [-66, 104]) {
      fill(c, '#7d74ac', 0, py(z), WIDE, 1)
      fill(c, '#1a143a', 0, py(z) + 1, WIDE, 2)
    }
    // 兩側的廣場：一圈石磚，後半邊是花園
    for (const [x, z, rx, rz, flowers] of [[FOUNTAIN.x, 6, 270, 118, ['#ff8fd0', '#ffe07a']], [PAVILION.x, 6, 296, 122, ['#ff8fd0', '#ffc2e6', '#ffffff']]] as const) {
      const [gx, gy] = [px(x), py(z)]
      const oval = (k: number, color: string, line?: number) => {
        c.beginPath()
        c.ellipse(gx, gy, (rx / Q) * k, (rz / Q) * k, 0, 0, 7)
        c[line ? 'strokeStyle' : 'fillStyle'] = color
        c.lineWidth = line ?? 1
        if (line) c.stroke()
        else c.fill()
      }
      oval(1, '#5b5088')
      oval(0.98, '#8d86b8', 2)
      oval(0.9, '#241d48', 1.5)
      for (let i = 0; i < 2600; i++) {
        const [a, d] = [Math.PI + r() * Math.PI, Math.sqrt(r()) * 0.88]
        fill(c, r() < 0.07 ? flowers[(r() * flowers.length) | 0] : ['#1d5a48', '#2b7550', '#174038', '#3f9455'][(r() * 4) | 0], gx + (Math.cos(a) * rx * d) / Q, gy + (Math.sin(a) * rz * d) / Q - 4, 3, 2)
      }
      // 通往中間的步道
      for (let y = gy - 34; y < gy + 6; y += 6) fill(c, '#8d86b8', gx - 13 + ((y / 6) % 2) * 3, y, 22, 4)
    }
    // 起點的圓形廣場
    const [cx, cy] = [px(PLAZA.x), py(PLAZA.z)]
    const ring = (k: number, color: string, line: number, from = 0, to = 7) => {
      c.strokeStyle = color
      c.lineWidth = line
      c.beginPath()
      c.ellipse(cx, cy, (PLAZA.rx / Q) * k, (PLAZA.rz / Q) * k, 0, from, to)
      c.stroke()
    }
    c.fillStyle = '#4a4478'
    c.beginPath()
    c.ellipse(cx, cy, PLAZA.rx / Q, PLAZA.rz / Q, 0, 0, 7)
    c.fill()
    for (const k of [1, 0.8, 0.6, 0.4]) ring(k, '#241d48', 1.5)
    for (let a = 0; a < 24; a++) {
      const t = (a / 24) * Math.PI * 2
      c.strokeStyle = 'rgba(36, 29, 72, 0.7)'
      c.lineWidth = 1
      c.beginPath()
      c.moveTo(cx + Math.cos(t) * PLAZA.rx * 0.2, cy + Math.sin(t) * PLAZA.rz * 0.2)
      c.lineTo(cx + Math.cos(t) * PLAZA.rx * 0.5, cy + Math.sin(t) * PLAZA.rz * 0.5)
      c.stroke()
    }
    for (const [k, color] of [[0.9, WARM], [0.7, WARM]] as const) for (let a = 0; a < 6; a++) ring(k, color, 1.4, a * 1.05, a * 1.05 + 0.62)
    ring(0.98, CYAN, 1, 2.6, 3.7)
    ring(0.22, '#ffd34a', 4)
    glow(c, '#ffb72e', cx, cy, 52, 34, 0.75)
    // 方向：左邊是開發者大樓，右邊先到重要公告、再到市集
    const arrow = (from: number, to: number, z: number, color: string) => {
      const dir = Math.sign(to - from)
      const y = py(z)
      glow(c, color, px((from + to) / 2), y, Math.abs(to - from) / Q / 1.7, 12, 0.26)
      for (let x = px(from); dir * (px(to) - x) > 12; x += dir * 13) fill(c, color, Math.min(x, x + dir * 8), y - 2, 8, 5)
      for (let i = 0; i < 9; i++) fill(c, color, px(to) - dir * i - 1, y - i, 3, i * 2 + 1)
    }
    arrow(PLAZA.x - 196, TOWER.x + 130, 26, CYAN)
    arrow(PLAZA.x + 196, NEWS.x - 60, 26, '#ff9a3a')
    arrow(NEWS.x + 40, BAZAAR.x - 150, 26, '#ff9a3a')
    // 市集預留攤位
    for (const [x, z] of neonPads) {
      const [l, t, w2, h2] = [px(x) - NEON_PAD.w / 4, py(z) - NEON_PAD.d / 4, NEON_PAD.w / 2, NEON_PAD.d / 2]
      fill(c, 'rgba(24, 18, 60, 0.55)', l, t, w2, h2)
      c.strokeStyle = '#efe9ff'
      c.lineWidth = 2
      c.setLineDash([5, 3])
      c.strokeRect(Math.round(l), Math.round(t), w2, h2)
      c.setLineDash([])
    }
    // 積水的倒影：顏色往鏡頭方向拖長，一列一列抖動
    const all: Lamp[] = [...lights]
    for (let x = FAR.x0 + 60; x < FAR.x1; x += 92 + r() * 60) {
      if (Math.abs(x - ARCH.x) < ARCH.alley || Math.abs(x - BAZAAR.x) < BAZAAR.half || steps.some((s) => Math.abs(x - s) < STEP_HALF)) continue
      all.push([x, FRONT + 6, r() < 0.68 ? WARM : r() < 0.5 ? CYAN : PINK, 34, 0.8])
    }
    reflect(c, r, all, py, 84)
  })

/** 石板路；road 是大塊的車道 */
function paving(c: C, r: R, h: number, road: (y: number) => boolean) {
  fill(c, '#2a2450', 0, 0, WIDE, h)
  for (let y = 0; y < h; ) {
    const big = road(y)
    const [bw, bh] = big ? [22, 10] : [13, 7]
    for (let x = -((y * 7) % bw); x < WIDE; x += bw) {
      const n = r()
      fill(c, big ? (n < 0.3 ? '#3a3464' : n < 0.8 ? '#403a6c' : '#484276') : n < 0.3 ? '#494072' : n < 0.8 ? '#50477c' : '#5b5088', x + 1, y + 1, bw - 1, bh - 1)
      fill(c, 'rgba(190, 180, 255, 0.1)', x + 1, y + 1, bw - 1, 1)
      if (n > 0.94) fill(c, 'rgba(120, 130, 255, 0.16)', x + 3, y + 2, bw - 6, bh - 4)
    }
    y += bh
  }
}
/** 濕地上的倒影 */
function reflect(c: C, r: R, all: Lamp[], py: (z: number) => number, far: number) {
  c.globalCompositeOperation = 'lighter'
  for (const [x, z, color, wide, power] of all) {
    glow(c, color, px(x), py(z) + 14, wide / 2.2, 44, 0.42 * power)
    const long = far + r() * 40
    c.fillStyle = color
    for (let y = 0; y < long; y += 1) {
      if (r() < 0.3) continue
      const w2 = (wide / 6) * (0.35 + r() * 0.75) * (1 - (y / long) * 0.4)
      c.globalAlpha = 0.6 * power * (1 - y / long) ** 0.8
      c.fillRect(Math.round(px(x) - w2 / 2 + (r() - 0.5) * 4), Math.round(py(z) + y), Math.round(w2), 1)
    }
    c.globalAlpha = 1
  }
  c.globalCompositeOperation = 'source-over'
}

/** 中排的路面 */
export const midFloor = () =>
  pixels(WIDE, (BACK - MID.shop) / Q, (c) => {
    const r = rng(37)
    const h = c.canvas.height
    const py = (z: number) => (z - MID.shop) / Q
    paving(c, r, h, (y) => y > 24 && y < h - 20)
    for (const y of [24, h - 20]) {
      fill(c, '#7d74ac', 0, y, WIDE, 1)
      fill(c, '#1a143a', 0, y + 1, WIDE, 2)
    }
    const all: Lamp[] = stores.map((s) => [s.x, MID.shop, s.kind === 'mart' ? '#9fffd8' : s.kind === 'tea' ? PINK : WARM, s.w * 0.8, 1])
    for (let x = FAR.x0 + 40; x < FAR.x1; x += 84 + r() * 70) if (!stores.some((s) => Math.abs(s.x - x) < s.w / 2)) all.push([x, MID.shop, r() < 0.7 ? WARM : r() < 0.5 ? CYAN : PINK, 34, 0.8])
    reflect(c, r, all, py, 56)
  })

/** 河堤：面向河的磚牆，垂著藤蔓 */
export const quay = () =>
  pixels(WIDE, 22, (c) => {
    const r = rng(19)
    bricks(c, r, 0, 0, WIDE, 22, '#4a436e', 12, 5)
    fill(c, '#8880b4', 0, 0, WIDE, 2)
    fill(c, 'rgba(14, 8, 44, 0.45)', 0, 14, WIDE, 8)
    for (let x = 10; x < WIDE; x += 60 + r() * 120) vines(c, r, x, 1, 16 + r() * 30, 18)
  })

/** 河面的倒影，流動由著色器處理 */
export const river = () =>
  pixels(WIDE / 2, 128, (c) => {
    const r = rng(23)
    const g = c.createLinearGradient(0, 0, 0, 128)
    g.addColorStop(0, '#0d1238')
    g.addColorStop(1, '#101f52')
    c.fillStyle = g
    c.fillRect(0, 0, WIDE / 2, 128)
    for (let i = 0; i < 2600; i++) fill(c, r() < 0.5 ? '#1b3a7c' : '#17285e', r() * WIDE * 0.5, r() * 128, 4 + r() * 12, 1)
    for (let x = 6; x < WIDE / 2; x += 14 + r() * 24) {
      const color = [CYAN, WARM, PINK, '#ff8a3a', '#38b8ff'][(r() * 5) | 0]
      const wide = 5 + r() * 6
      glow(c, color, x, 40, wide * 1.8, 60, 0.42)
      for (let y = 0; y < 112; y++) {
        if (r() < 0.36) continue
        c.globalAlpha = 0.95 * (1 - y / 124)
        const w = wide * (0.4 + r() * 0.9)
        fill(c, color, x - w / 2 + (r() - 0.5) * 3, y, w, 1)
      }
      c.globalAlpha = 1
    }
  })

// ---------- 開發者大樓 ----------
/** 正面 220×316，一格＝1 單位：四層樓各播一個作品 */
export const towerFront = () =>
  pixels(220, 316, (c) => {
    const r = rng(3)
    glass(c, r, 220, 316)
    // 頂樓的玻璃帽簷與招牌的底
    fill(c, '#0c1838', 6, 24, 208, 44)
    fill(c, CYAN, 0, 20, 220, 3)
    fill(c, CYAN, 0, 70, 220, 3)
    for (const x of [54, 110, 166]) {
      fill(c, '#fff', x - 8, 76, 16, 3)
      glow(c, '#fff2c8', x, 80, 24, 14, 0.7)
    }
    screens.forEach((draw, i) => {
      const y = 84 + i * 39
      fill(c, '#0a0f2a', 24, y - 3, 172, 39)
      fill(c, '#3d8fb0', 24, y - 3, 172, 1)
      c.save()
      c.beginPath()
      c.rect(28, y, 164, 33)
      c.clip()
      c.translate(28, y)
      draw(c, r)
      c.restore()
    })
    // 大廳
    fill(c, '#0c1838', 0, 240, 220, 76)
    fill(c, CYAN, 0, 238, 220, 3)
    for (const [x, w] of [[14, 40], [68, 84], [166, 40]]) {
      fill(c, '#e8a04c', x, 254, w, 60)
      fill(c, '#ffdf96', x, 254, w, 26)
      fill(c, '#a8643a', x + 6, 296, w - 12, 8)
      for (let i = 0; i <= w; i += w / 4) fill(c, '#14243e', x + i - 1, 254, 2, 62)
    }
    fill(c, '#d5fff8', 62, 246, 96, 4)
    glow(c, CYAN, 110, 246, 76, 22, 0.7)
    glow(c, WARM, 110, 290, 90, 50, 0.3)
  })
function glass(c: C, r: R, w: number, h: number) {
  const g = c.createLinearGradient(0, 0, 0, h)
  g.addColorStop(0, '#1d6f9c')
  g.addColorStop(1, '#17396c')
  c.fillStyle = g
  c.fillRect(0, 0, w, h)
  for (let y = 0; y < h; y += 13)
    for (let x = 0; x < w; x += 11) {
      const n = r()
      fill(c, n < 0.3 ? '#2a8fb8' : n < 0.55 ? '#1b4f86' : n < 0.62 ? '#7df3ff' : '#22669a', x + 1, y + 1, 9, 11)
      fill(c, 'rgba(160, 250, 255, 0.4)', x + 1, y + 1, 9, 1)
    }
  for (const x of [0, w - 2]) fill(c, '#5af0ff', x, 0, 2, h)
}
export const towerSide = () => pixels(60, 316, (c) => {
  glass(c, rng(8), 60, 316)
  fill(c, 'rgba(8, 10, 50, 0.34)', 0, 0, 60, 316)
  fill(c, CYAN, 0, 20, 60, 3)
  fill(c, CYAN, 0, 238, 60, 3)
})
const screens: ((c: C, r: R) => void)[] = [
  // 粉紅色的城堡
  (c, r) => {
    fill(c, '#ff8fd6', 0, 0, 164, 33)
    fill(c, '#c05ce0', 0, 0, 164, 12)
    for (let i = 0; i < 164; i += 7) fill(c, '#a045c4', i, 22 - r() * 9, 7, 30)
    for (const [x, w, h] of [[64, 6, 20], [72, 8, 26], [82, 14, 18], [96, 6, 24], [104, 5, 15]]) {
      fill(c, '#5a2590', x, 33 - h, w, h)
      for (let k = 0; k < 4; k++) fill(c, '#5a2590', x + k * (w / 8), 33 - h - k - 1, w - (k * w) / 4, 1)
      fill(c, '#ffd37a', x + w / 2, 37 - h, 1, 3)
    }
  },
  // 夕陽下的龍
  (c, r) => {
    fill(c, '#ff6fb0', 0, 0, 164, 33)
    fill(c, '#ffa078', 0, 16, 164, 17)
    for (let i = 0; i < 164; i += 9) fill(c, '#8c3f98', i, 27 - r() * 6, 9, 12)
    c.fillStyle = '#3a1450'
    c.beginPath()
    for (const [x, y] of [[62, 33], [66, 22], [58, 20], [40, 6], [58, 9], [70, 14], [76, 10], [82, 4], [90, 3], [98, 8], [90, 9], [86, 15], [92, 12], [118, 3], [104, 16], [96, 22], [104, 28], [120, 26], [106, 32]]) c.lineTo(x, y)
    c.fill()
    fill(c, '#ffe45c', 90, 5, 2, 1)
  },
  // 森林裡的冒險者
  (c, r) => {
    fill(c, '#46d8c0', 0, 0, 164, 33)
    for (let i = -4; i < 164; i += 10) {
      const h = 12 + r() * 12
      fill(c, r() < 0.5 ? '#1f8a6a' : '#2aa574', i, 26 - h, 12, h)
      fill(c, '#155a4c', i + 5, 20, 2, 8)
    }
    fill(c, '#6fd04a', 0, 25, 164, 3)
    fill(c, '#7a4a34', 0, 28, 164, 5)
    fill(c, '#8a3324', 84, 8, 10, 5)
    fill(c, '#ffd2a8', 85, 12, 8, 5)
    fill(c, '#e0463c', 85, 17, 8, 5)
    fill(c, '#2f3f8c', 85, 22, 3, 3)
    fill(c, '#2f3f8c', 90, 22, 3, 3)
  },
  // 太空船
  (c, r) => {
    fill(c, '#160e44', 0, 0, 164, 33)
    for (let i = 0; i < 60; i++) fill(c, r() < 0.3 ? '#ff8fe0' : '#cfd8ff', r() * 164, r() * 33, 1, 1)
    c.save()
    c.translate(82, 16)
    c.rotate(-0.34)
    fill(c, '#e8ecff', -22, -3, 40, 6)
    fill(c, '#a9b4e0', -22, 1, 40, 2)
    fill(c, '#e8ecff', 18, -2, 8, 3)
    fill(c, '#ff5a6a', -10, -10, 10, 7)
    fill(c, '#ff5a6a', -10, 3, 10, 7)
    fill(c, '#48d8ff', 6, -3, 7, 3)
    fill(c, '#ffb84a', -30, -2, 8, 4)
    c.restore()
  },
]

// ---------- 立在街上的小東西 ----------
/** 全部放在同一張圖，一次畫完 */
const ATLAS = 512
const props = {
  bench: { x: 0, y: 0, w: 50, h: 20 },
  planter: { x: 52, y: 0, w: 30, h: 44 },
  tub: { x: 84, y: 0, w: 24, h: 36 },
  bike: { x: 110, y: 0, w: 38, h: 28 },
  cat: { x: 150, y: 0, w: 20, h: 14 },
  lantern: { x: 172, y: 0, w: 14, h: 20 },
  stall: { x: 0, y: 60, w: 58, h: 66 },
  bike2: { x: 110, y: 30, w: 38, h: 28 },
  bed: { x: 188, y: 0, w: 50, h: 28 },
  tree: { x: 160, y: 40, w: 88, h: 96 },
  banyan: { x: 0, y: 140, w: 250, h: 186 },
  sakura: { x: 252, y: 140, w: 214, h: 180 },
}
export type Prop = keyof typeof props
/** 貼圖座標：左、下、右、上，以及實際大小 */
export const propAt = (key: Prop) => {
  const p = props[key]
  return { u0: p.x / ATLAS, v0: 1 - (p.y + p.h) / ATLAS, u1: (p.x + p.w) / ATLAS, v1: 1 - p.y / ATLAS, w: p.w * Q, h: p.h * Q }
}
export const atlas = () =>
  pixels(ATLAS, ATLAS, (c) => {
    const r = rng(61)
    const put = (key: Prop, draw: (w: number, h: number) => void) => {
      const p = props[key]
      c.save()
      c.beginPath()
      c.rect(p.x, p.y, p.w, p.h)
      c.clip()
      c.translate(p.x, p.y)
      draw(p.w, p.h)
      c.restore()
    }
    put('bench', (w) => {
      for (const [y, color] of [[1, '#c98350'], [5, '#b06f42'], [11, '#d8955c']] as const) {
        fill(c, '#3a1f30', 1, y - 1, w - 2, 4)
        fill(c, color, 2, y, w - 4, 2)
      }
      for (const x of [5, w - 8]) fill(c, '#2a2348', x, 3, 3, 17)
      fill(c, '#2a2348', 1, 14, w - 2, 1)
    })
    const bush = (cx: number, cy: number, n: number, rx: number, ry: number, flowers: string[]) => {
      for (let i = 0; i < n; i++) {
        const [a, d] = [r() * 7, Math.sqrt(r())]
        const y = cy + Math.sin(a) * ry * d
        fill(c, y < cy - ry * 0.2 ? ['#5fb45e', '#3f9455'][(r() * 2) | 0] : ['#1d5a48', '#2b7550', '#174038'][(r() * 3) | 0], cx + Math.cos(a) * rx * d - 1, y, 3, 3)
      }
      for (let i = 0; i < n / 8 && flowers.length; i++) {
        const [a, d] = [r() * 7, Math.sqrt(r())]
        fill(c, flowers[(r() * flowers.length) | 0], cx + Math.cos(a) * rx * d - 1, cy + Math.sin(a) * ry * d, 3, 2)
      }
    }
    put('bed', (w, h) => {
      for (const x of [12, 25, 38]) bush(x, 11, 110, 11, 10, ['#ff8fd0', '#ff5fa8', '#ffc2e6'])
      fill(c, '#241d40', 1, 18, w - 2, h - 18)
      fill(c, '#8d88b0', 2, 19, w - 4, h - 20)
      fill(c, '#bbb6da', 1, 18, w - 2, 2)
    })
    /** 一球葉子：左上亮、右下暗 */
    const puff = (x: number, y: number, n: number, colors: string[]) => {
      for (let i = 0; i < n * n * 0.9; i++) {
        const [a, d] = [r() * 7, Math.sqrt(r())]
        const [u, v] = [Math.cos(a) * d, Math.sin(a) * d]
        const lit = Math.min(colors.length - 1, Math.max(0, Math.floor(((u * 0.4 + v + 1.2) / 2.4) * colors.length + r() * 0.9 - 0.45)))
        fill(c, colors[lit], x + u * n - 1, y + v * n * 0.78 - 1, 3, 2)
      }
    }
    /** 由下往上變細的枝幹 */
    const limb = (x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, colors: string[]) => {
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0))
      for (let i = 0; i <= n; i++) {
        const u = i / n
        const wide = w0 + (w1 - w0) * u
        const [x, y] = [x0 + (x1 - x0) * u + Math.sin(u * 5) * wide * 0.12, y0 + (y1 - y0) * u]
        colors.forEach((color, k) => fill(c, color, x - wide / 2 + (wide * k) / colors.length, y, wide / colors.length + 1, 2))
      }
    }
    const bark = ['#e0a060', '#b87848', '#8a5438', '#4c2c34']
    const leaves = ['#a8e868', '#6cc85a', '#3f9c50', '#22704a', '#164a40']
    const pinks = ['#ffe4f4', '#ffb8e2', '#ff8fcf', '#e064b0', '#a84a94']
    put('tree', (w, h) => {
      limb(w / 2, h - 10, w / 2, 40, 9, 6, bark)
      limb(w / 2, 56, w / 2 - 20, 38, 5, 3, bark)
      limb(w / 2, 56, w / 2 + 20, 38, 5, 3, bark)
      for (const [x, y, n] of [[22, 40, 17], [66, 40, 17], [44, 44, 19], [32, 24, 18], [57, 24, 18], [44, 17, 16]]) puff(x, y, n, leaves)
      fill(c, '#241d40', 20, h - 13, w - 40, 13)
      fill(c, '#8d88b0', 21, h - 12, w - 42, 11)
      fill(c, '#bbb6da', 20, h - 13, w - 40, 2)
      bush(w / 2, h - 15, 60, 21, 4, ['#ff8fd0'])
    })
    put('banyan', (w, h) => {
      const mid = w / 2
      // 板根與糾結的樹幹
      for (const [d, y] of [[-62, 4], [-40, 1], [-16, 0], [14, 0], [42, 2], [64, 5]]) limb(mid + d, h - 2 - y, mid + d * 0.2, h - 48, 9, 13, bark)
      for (const d of [-20, 20, -8, 8]) limb(mid + d * 1.25, h - 5, mid + d, 84, 20, 13, bark)
      for (const [x, y] of [[36, 74], [70, 56], [mid, 50], [180, 56], [214, 74]]) limb(mid, 112, x, y, 13, 5, bark)
      for (const [x, y, n] of [[30, 82, 25], [220, 82, 25], [58, 88, 24], [192, 88, 24], [94, 84, 24], [154, 84, 24], [48, 56, 30], [202, 56, 30], [88, 56, 30], [162, 56, 30], [125, 62, 28], [80, 32, 28], [170, 32, 28], [125, 28, 27]]) puff(x, y, n, leaves)
      // 氣根，有些掛著燈籠
      for (let i = 0; i < 34; i++) {
        const x = 10 + r() * (w - 20)
        if (Math.abs(x - mid) < 22) continue
        fill(c, r() < 0.5 ? '#8a6a48' : '#5a4a48', x, 94 + r() * 8, 1, 14 + r() * 38)
      }
      for (const [x, y] of [[24, 116], [58, 134], [84, 114], [166, 116], [192, 136], [226, 116]]) {
        fill(c, '#3a2a40', x, 92, 1, y - 92)
        fill(c, '#7a3a1c', x - 5, y, 11, 13)
        fill(c, '#ffb03a', x - 4, y + 1, 9, 11)
        fill(c, '#ffe89a', x - 2, y + 3, 5, 6)
        glow(c, '#ff9a2a', x, y + 6, 24, 24, 0.5)
      }
    })
    put('sakura', (w, h) => {
      const dark = ['#a8707a', '#7a4a5c', '#4c2c44']
      const mid = w / 2
      for (const d of [-16, 0, 15]) limb(mid + d, h - 2, mid, h - 34, 6, 9, dark)
      limb(mid, h - 30, mid - 4, 90, 15, 11, dark)
      for (const [x, y] of [[40, 74], [82, 46], [132, 48], [176, 76]]) limb(mid - 3, 112, x, y, 9, 3, dark)
      for (const [x, y, n] of [[28, 88, 22], [186, 90, 22], [58, 96, 21], [156, 98, 21], [48, 66, 27], [166, 66, 27], [86, 72, 27], [128, 72, 27], [74, 40, 27], [140, 40, 27], [107, 30, 26]]) puff(x, y, n, pinks)
    })
    put('planter', (w, h) => {
      bush(w / 2, 17, 190, 13, 15, ['#ff8fd0', '#ff5fa8', '#ffc2e6'])
      fill(c, '#241d40', 4, 29, w - 8, h - 29)
      fill(c, '#8d88b0', 5, 30, w - 10, h - 32)
      fill(c, '#bbb6da', 4, 29, w - 8, 2)
    })
    put('tub', (w, h) => {
      bush(w / 2, 13, 130, 11, 12, [])
      fill(c, '#3a1a28', 5, 22, w - 10, h - 22)
      fill(c, '#b9593e', 6, 23, w - 12, h - 25)
      fill(c, '#dd7c54', 5, 22, w - 10, 3)
    })
    const bike = (body: string, light: string) => {
      const wheel = (x: number) => {
        c.fillStyle = '#14102a'
        c.beginPath()
        c.arc(x, 22, 5.5, 0, 7)
        c.fill()
        fill(c, '#8f8bb0', x - 1.5, 20.5, 3, 3)
      }
      wheel(8)
      wheel(29)
      fill(c, body, 4, 12, 15, 7)
      fill(c, body, 17, 17, 9, 3)
      fill(c, body, 24, 7, 4, 13)
      fill(c, light, 4, 12, 15, 2)
      fill(c, '#241d40', 5, 9, 13, 3)
      fill(c, '#241d40', 21, 4, 8, 2)
      fill(c, '#fff2b0', 27, 8, 3, 3)
      fill(c, '#ff5a4a', 2, 13, 2, 3)
    }
    put('bike', () => bike('#d9d4ee', '#ffffff'))
    put('bike2', () => bike('#e0709c', '#ffa6c8'))
    put('cat', () => {
      fill(c, '#f4eadc', 4, 5, 11, 5)
      fill(c, '#e0893e', 6, 5, 4, 3)
      fill(c, '#f4eadc', 13, 2, 6, 5)
      fill(c, '#e0893e', 13, 0, 2, 3)
      fill(c, '#e0893e', 17, 0, 2, 3)
      fill(c, '#241a30', 17, 4, 1, 1)
      for (const x of [4, 7, 11, 14]) fill(c, '#f4eadc', x, 9, 2, 4)
      fill(c, '#e0893e', 2, 1, 2, 5)
    })
    put('lantern', (w) => {
      fill(c, '#e8b84a', 4, 1, w - 8, 2)
      fill(c, '#d8321e', 2, 3, w - 4, 12)
      fill(c, '#ff6a3a', 3, 4, w - 6, 10)
      fill(c, '#ffc05a', 5, 5, w - 10, 8)
      fill(c, '#e8b84a', 4, 15, w - 8, 2)
      fill(c, '#e8b84a', 6, 17, 2, 3)
    })
    put('stall', (w, h) => {
      for (const x of [3, w - 6]) fill(c, '#3a2440', x, 14, 3, h - 22)
      fill(c, '#ffcf78', 6, 24, w - 12, 18)
      fill(c, '#fff0bc', 6, 24, w - 12, 6)
      for (let i = 9; i < w - 10; i += 6) fill(c, ['#c84a34', '#e08a3c', '#8a4a30', '#6fa84e'][(r() * 4) | 0], i, 33 + r() * 2, 4, 8)
      fill(c, '#3a1c2c', 1, 41, w - 2, 18)
      fill(c, '#8a4a34', 2, 42, w - 4, 15)
      fill(c, '#c47a48', 2, 42, w - 4, 2)
      for (let i = 6; i < w - 6; i += 9) fill(c, '#6a3428', i, 46, 1, 11)
      for (const x of [12, w - 14]) {
        c.fillStyle = '#17112c'
        c.beginPath()
        c.arc(x, 60, 5, 0, 7)
        c.fill()
        fill(c, '#a48c6c', x - 1, 59, 2, 2)
      }
      for (let i = 0; i < 10; i++) {
        const color = i % 2 ? '#fbeef0' : '#e8486a'
        for (let y = 0; y < 14; y++) fill(c, color, 5 + i * 4.8 - (y / 14) * 5 * (1 - i / 4.75), 4 + y, 6, 1)
        fill(c, i % 2 ? '#d8bccc' : '#b02a50', i * 5.8, 18, 6, 5)
      }
      glow(c, '#ffb04e', w / 2, 32, 32, 22, 0.35)
    })
  })

// ---------- 有字的招牌：畫得比較細，字才清楚 ----------
const sharp = (w: number, h: number, draw: (c: C) => void, k = 3) =>
  pixels(w * k, h * k, (c) => {
    c.scale(k, k)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.lineJoin = 'round'
    draw(c)
  }, true)
const words = (c: C, text: string, x: number, y: number, size: number, color: string, halo: string, max?: number) => {
  c.font = `900 ${size}px ${FONT}`
  c.shadowColor = halo
  c.shadowBlur = size * 0.7
  c.fillStyle = color
  c.fillText(text, x, y, max)
  c.shadowBlur = 0
  c.fillText(text, x, y, max)
}
const frame = (c: C, w: number, h: number, color: string, back: string) => {
  fill(c, back, 1, 1, w - 2, h - 2)
  c.strokeStyle = color
  c.shadowColor = color
  c.shadowBlur = 14
  c.lineWidth = 3
  c.strokeRect(3.5, 3.5, w - 7, h - 7)
  c.shadowBlur = 0
  c.strokeStyle = '#fff'
  c.globalAlpha = 0.5
  c.lineWidth = 1
  c.strokeRect(3.5, 3.5, w - 7, h - 7)
  c.globalAlpha = 1
}

export const gateSign = () => sharp(196, 58, (c) => {
  frame(c, 196, 58, '#ff8a3a', '#5a1420')
  words(c, '夜城大門', 98, 30.5, 38, '#ffe9a8', '#ff7a2a')
})
export const towerSign = () => sharp(196, 40, (c) => words(c, '開發者大樓', 98, 21, 31, '#ffffff', CYAN))
export const liftSign = () => sharp(38, 178, (c) => {
  frame(c, 38, 178, CYAN, '#0d1636')
  c.font = `900 26px ${FONT}`
  for (const [y, color, s] of [[20, '#3dff8a', 1], [40, '#ff5fb0', -1]] as const) {
    c.fillStyle = color
    c.beginPath()
    for (const [x, q] of [[0, -9], [8, -1], [3, -1], [3, 8], [-3, 8], [-3, -1], [-8, -1]]) c.lineTo(19 + x, y + q * s)
    c.fill()
  }
  ;[...'逐層看作品'].forEach((t, i) => words(c, t, 19, 67 + i * 23, 20, '#ffffff', CYAN))
})
export const chatSign = () => sharp(CHAT.w, CHAT.h, (c) => {
  frame(c, CHAT.w, CHAT.h, CYAN, '#0f2348')
  words(c, '河岸聊天區', CHAT.w / 2, CHAT.h / 2 + 1, 27, '#ffffff', CYAN)
})
/** 市集的拱形招牌與燈泡 */
export const bazaarSign = () => sharp(372, 116, (c) => {
  const bend = (x: number) => 26 + ((x - 186) / 186) ** 2 * 32
  const board = (grow: number) => {
    c.beginPath()
    for (let x = 44 - grow; x <= 328 + grow; x += 4) c.lineTo(x, bend(x) - 20 - grow)
    for (let x = 334 + grow; x >= 38 - grow; x -= 4) c.lineTo(x, bend(x) + 32 + grow)
    c.closePath()
    c.fill()
  }
  c.shadowColor = '#ff8a2a'
  c.shadowBlur = 24
  c.fillStyle = '#ff9a3a'
  board(3)
  c.shadowBlur = 0
  c.fillStyle = '#5c1a1c'
  board(0)
  ;[...'夜城市集'].forEach((t, i) => {
    const x = 186 + (i - 1.5) * 57
    c.save()
    c.translate(x, bend(x) + 7)
    c.rotate(((x - 186) / 186) * 0.34)
    words(c, t, 0, 0, 43, '#ffeeb4', '#ff8a2a')
    c.restore()
  })
  for (let x = 46; x <= 328; x += 14) {
    c.fillStyle = '#fff3b8'
    for (const d of [-16, 29]) c.fillRect(x - 1.5, bend(x) + d - 1.5, 3, 3)
  }
  c.fillStyle = '#ff9a3a'
  c.beginPath()
  c.roundRect(120, 70, 132, 34, 10)
  c.fill()
  c.fillStyle = '#4a1820'
  c.beginPath()
  c.roundRect(123, 73, 126, 28, 8)
  c.fill()
  words(c, '預留攤位', 186, 88, 21, '#ffe9b4', '#ff8a2a')
})
export const pin = () => sharp(76, 92, (c) => {
  const drop = () => {
    c.beginPath()
    c.arc(38, 36, 29, Math.PI * 0.86, Math.PI * 0.14)
    c.lineTo(38, 88)
    c.closePath()
    c.fill()
  }
  c.shadowColor = '#ffb72e'
  c.shadowBlur = 16
  c.fillStyle = '#ffcb2e'
  drop()
  c.shadowBlur = 0
  const g = c.createLinearGradient(0, 6, 0, 88)
  g.addColorStop(0, '#ffe45c')
  g.addColorStop(1, '#ff9d1e')
  c.fillStyle = g
  drop()
  c.fillStyle = '#2a1430'
  c.font = `900 25px ${FONT}`
  c.fillText('起點', 38, 37)
})

/** 公告板：標題加上最新消息的標題 */
export function notice(kind: 'pinned' | 'news', titles: string[]) {
  const { w, h } = kind === 'pinned' ? PINNED : NEWS
  const [color, back, line] = kind === 'pinned' ? [CYAN, '#14264c', '#ff6fd0'] : ['#ff9a4a', '#5a161e', '#ffb35a']
  return sharp(w, h, (c) => {
    frame(c, w, h, color, back)
    const size = kind === 'pinned' ? 19 : 26
    words(c, kind === 'pinned' ? '置頂公告' : '重要公告', w / 2, size * 0.98, size, '#fff6dc', color)
    const rows = kind === 'pinned' ? 2 : 3
    const [top, gap] = [size * 1.95, (h - size * 1.95 - 8) / rows]
    c.font = `700 ${Math.min(13, gap * 0.8)}px ${FONT}`
    c.textAlign = 'left'
    for (let i = 0; i < rows; i++) {
      const y = top + gap * (i + 0.5) - 2
      const text = titles[i]
      if (!text) {
        // 還沒有公告時先畫幾條線
        fill(c, line, 14, y - 2, (w - 28) * [0.9, 0.62, 0.4][i], 4)
        continue
      }
      fill(c, line, 11, y - 3, 4, 6)
      c.fillStyle = '#fff'
      let short = text
      while (short.length > 1 && c.measureText(short).width > w - 32) short = short.slice(0, -1)
      c.fillText(short === text ? text : `${short.slice(0, -1)}…`, 19, y)
    }
  })
}
