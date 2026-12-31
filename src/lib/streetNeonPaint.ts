import * as THREE from 'three'
import { rng } from './streetKit'
import {
  ARCH, BACK, BANYAN, BAZAAR, CHAT, FAR, FOUNTAIN, FRONT, MID, NEWS, neonPads, NEON_PAD, PAVILION, PINNED, PLAZA, QUAY, sakuras, STEP_HALF, steps, stores, TOWER,
} from './streetNeon'

/**
 * 霓虹街區的像素畫：路面、河、天空、招牌與大樓的螢幕，開場時用程式畫成幾張小圖，不用下載任何圖檔。
 * 房子、樹、列車等立體的東西在 streetNeonModels.ts。一格像素＝世界的 2 個單位，濕地的倒影直接畫在圖上
 */

export const Q = 2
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

const px = (x: number) => (x - FAR.x0) / Q
const WIDE = (FAR.x1 - FAR.x0) / Q

/** 一塊招牌：文字、顏色與大小；upright＝直的 */
export interface Board {
  text: string
  color: string
  back: string
  w: number
  h: number
  upright?: boolean
}
const SHEET = 1024
/** 所有店家的招牌畫在同一張圖，街上只要一個模型；回傳每塊的貼圖座標（左、下、右、上） */
export function signSheet(list: Board[]) {
  const k = 2 // 畫得細一點，字才清楚
  let [x, y, row] = [0, 0, 0]
  const spots = list.map((b, i) => ({ b, i })).sort((p, q) => q.b.h - p.b.h).map(({ b, i }) => {
    const [w, h] = [b.w * k, b.h * k]
    if (x + w > SHEET) [x, y, row] = [0, y + row + 2, 0]
    const at = { b, i, x, y, w, h }
    x += w + 2
    row = Math.max(row, h)
    return at
  })
  const tall = y + row
  const map = pixels(SHEET, tall, (c) => {
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    for (const { b, x, y } of spots) {
      c.save()
      c.translate(x, y)
      c.scale(k, k)
      c.beginPath()
      c.rect(0, 0, b.w, b.h)
      c.clip()
      frame(c, b.w, b.h, b.color, b.back)
      const letters = b.upright ? [...b.text] : [b.text]
      const step = (b.h - 8) / letters.length
      letters.forEach((t, n) => words(c, t, b.w / 2, 4 + step * (n + 0.54), b.upright ? Math.min(b.w * 0.68, step * 0.9) : b.h * 0.64, '#fff8e4', b.color, b.w - 12))
      c.restore()
    }
  }, true)
  const uv = Array<[number, number, number, number]>(list.length)
  for (const { i, x, y, w, h } of spots) uv[i] = [x / SHEET, 1 - (y + h) / tall, (x + w) / SHEET, 1 - y / tall]
  return { map, uv }
}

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

export const SKY = { x0: FAR.x0 - 1500, x1: FAR.x1 + 1500, y0: 60, y1: 860, z: -2100 }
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
    // 月亮只有一個，掛在市集上空
    const [mx, my] = [((9700 - SKY.x0) / 4) | 0, h - 146]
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
  [BAZAAR.x - 190, BAZAAR.arch, WARM, 110, 1], [BAZAAR.x + 190, BAZAAR.arch, WARM, 110, 1], [BAZAAR.x, BAZAAR.arch, RED, 200, 0.6],
  ...neonPads.map(([x, z], i): Lamp => [x, z + 30, [CYAN, PINK, WARM][i % 3], 90, 0.55]),
  [CHAT.x, CHAT.z, CYAN, 150, 0.3],
  [FOUNTAIN.x, FOUNTAIN.z + 40, CYAN, 120, 0.7], [BANYAN.x - 90, BANYAN.z + 40, WARM, 60, 0.7], [BANYAN.x + 90, BANYAN.z + 40, WARM, 60, 0.7],
  [PAVILION.x, PAVILION.z + 80, WARM, 130, 0.8], ...sakuras.map((t): Lamp => [t.x, t.z + 30, PINK, 120, 0.6]),
]
export const FLOOR = { z0: BACK, z1: QUAY + 10 }
export const floor = () =>
  pixels(WIDE, (FLOOR.z1 - FLOOR.z0) / Q, (c) => {
    const r = rng(5)
    const h = c.canvas.height
    const py = (z: number) => (z - FLOOR.z0) / Q
    // 石板：遠近兩側是小塊的人行道，中間是大塊的路面
    paving(c, r, h, (y) => y > py(-126) && y < py(96))
    for (const z of [-126, 96]) {
      fill(c, '#7d74ac', 0, py(z), WIDE, 1)
      fill(c, '#1a143a', 0, py(z) + 1, WIDE, 2)
    }
    // 兩側的廣場：一圈石磚，後半邊是花園
    for (const [x, z, rx, rz, flowers] of [[FOUNTAIN.x, -44, 330, 176, ['#ff8fd0', '#ffe07a']], [PAVILION.x, -44, 350, 176, ['#ff8fd0', '#ffc2e6', '#ffffff']]] as const) {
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
      for (let i = 0; i < 4200; i++) {
        const [a, d] = [Math.PI + r() * Math.PI, Math.sqrt(r()) * 0.88]
        fill(c, r() < 0.07 ? flowers[(r() * flowers.length) | 0] : ['#1d5a48', '#2b7550', '#174038', '#3f9455'][(r() * 4) | 0], gx + (Math.cos(a) * rx * d) / Q, gy + (Math.sin(a) * rz * d) / Q - 4, 3, 2)
      }
      fill(c, '#8d86b8', gx - (rx / Q) * 0.9, gy - 3, (rx / Q) * 1.8, 3)
      // 通往中間的步道
      for (let y = gy - 60; y < gy + 6; y += 6) fill(c, '#8d86b8', gx - 13 + ((y / 6) % 2) * 3, y, 22, 4)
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
    arrow(NEWS.x + 40, BAZAAR.x - 170, 26, '#ff9a3a')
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
      if (Math.abs(x - ARCH.x) < ARCH.alley || Math.abs(x - TOWER.x) < TOWER.w / 2 || Math.abs(x - BAZAAR.x) < BAZAAR.half || steps.some((s) => Math.abs(x - s) < STEP_HALF)) continue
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
    paving(c, r, h, (y) => y > 34 && y < h - 30)
    for (const y of [34, h - 30]) {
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
/** 側面的玻璃：左邊 60 格給斜切的轉角，其餘給側牆 */
export const TOWER_SIDE = 180
export const towerSide = () => pixels(TOWER_SIDE, 316, (c) => {
  glass(c, rng(8), TOWER_SIDE, 316)
  fill(c, 'rgba(8, 10, 50, 0.34)', 0, 0, TOWER_SIDE, 316)
  fill(c, CYAN, 0, 20, TOWER_SIDE, 3)
  fill(c, CYAN, 0, 238, TOWER_SIDE, 3)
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
