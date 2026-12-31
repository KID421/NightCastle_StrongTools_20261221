import * as THREE from 'three'
import { Kit, rng, type createMaterials, type P } from './streetKit'
import { lantern, redLantern } from './streetTown'
import {
  ARCH, AWNING, BACK, BAZAAR, eaveOf, FAR, FOUNTAIN, FRONT, gateRoofs, MID, NEON_PAD, PAVILION, peakOf, pillars, RIDGE, roofAt, STEP_BACK, STEP_HALF, TOWER, TRACK,
  type GateRoof, type House,
} from './streetNeon'
import type { Board } from './streetNeonPaint'

/** 霓虹街區的立體模型：房子、大門、樹、攤位、列車與遠方的城市，全部用積木（Kit）組成，沒有下載任何模型 */

export const CYAN = '#35e8ff'
export const PINK = '#ff4fa3'
export const WARM = '#ffcf78'
export const DARK = '#231d38'
export const STEEL = '#565c78'
export const STONE = '#8a83ae'
const GREENS = ['#6cc85a', '#3f9c50', '#8fdc62', '#2f8a56']
const PINKS = ['#ffb8e2', '#ff8fcf', '#ffd6ee', '#f078bc']
type R = () => number
/** 掛一塊招牌：(x, y, z) 是中心；turn 是朝哪一面 */
export type Hang = (b: Board, x: number, y: number, z: number, turn?: number) => void

const pick = <T,>(r: R, list: readonly T[]) => list[(r() * list.length) | 0]

// ---------- 小東西 ----------
export function flowerBox(k: Kit, r: R, x: number, y: number, z: number, w: number, d = 22, h = 14) {
  k.shell('stone', x, y, z, w, h, d, '#a59dc6')
  k.shell('flat', x, y + h, z, w - 5, 1, d - 5, '#3a2a3c')
  const n = Math.max(1, Math.round(w / 24))
  for (let i = 0; i < n; i++) {
    const at = x - w / 2 + ((i + 0.5) / n) * w
    k.foliage(r, at, y + h + 8, z, 14, 10, 13, 15, GREENS)
    for (let f = 0; f < 5; f++) k.card('flower', at + (r() - 0.5) * 22, y + h + 8 + r() * 11, z + 6 + r() * 6, 6, pick(r, PINKS), r(), [0, 0.8, 0.6])
  }
}
export function tub(k: Kit, r: R, x: number, z: number) {
  k.cyl('flat', x, 0, z, 9, 13, 22, 10, '#c4643f')
  k.cyl('flat', x, 19, z, 14, 14, 4, 10, '#e08a5c')
  k.foliage(r, x, 38, z, 17, 18, 26, 17, GREENS)
}
export function bench(k: Kit, x: number, y: number, z: number) {
  k.at(x, y, z, () => {
    for (const q of [-5, 1, 7]) k.shell('plank', 0, 15, q, 100, 3, 5, '#d8955c')
    for (const q of [24, 31]) k.shell('plank', 0, q, -8, 100, 5, 3, '#c98350')
    for (const s of [-1, 1]) {
      k.shell('metal', s * 40, 0, 0, 5, 15, 16, '#3a3560')
      k.shell('metal', s * 40, 15, -10, 5, 22, 3, '#3a3560')
      k.shell('metal', s * 46, 22, 0, 4, 3, 17, '#3a3560')
    }
  })
}
export function scooter(k: Kit, x: number, y: number, z: number, color: string, turn = 0) {
  k.at(x, y, z, () => {
    for (const q of [-15, 15]) k.at(-3, 7, q, () => k.cyl('flat', 0, 0, 0, 7, 7, 6, 10, '#1c1828'), -Math.PI / 2, 'z')
    k.box('flat', 0, 8, 0, 9, 8, 30, color)
    k.box('flat', 0, 16, -8, 9, 9, 17, color)
    k.box('flat', 0, 25, -8, 8, 3, 18, DARK)
    k.box('flat', 0, 14, 13, 8, 20, 5, color)
    k.box('flat', 0, 33, 12, 20, 2.5, 3, DARK)
    k.box('glow', 0, 25, 16, 5, 5, 1.5, '#fff4d0')
    k.box('glow', 0, 18, -17, 6, 3, 1.5, '#ff5a4a')
  }, turn)
}
export function cat(k: Kit, x: number, y: number, z: number, turn: number) {
  const [fur, spot] = ['#f4eadc', '#e0893e']
  k.at(x, y, z, () => {
    for (const a of [-6, 6]) for (const b of [-3, 3]) k.shell('flat', a, 0, b, 2.6, 6, 2.6, fur)
    k.box('flat', 0, 5, 0, 19, 8, 9, fur)
    k.box('flat', -2, 11, 0, 9, 2.6, 9.4, spot)
    k.box('flat', 11, 10, 0, 9, 9, 10, fur)
    for (const s of [-1, 1]) {
      k.box('flat', 11, 18, s * 3, 3, 4, 3, spot)
      k.box('flat', 15.6, 14, s * 2.4, 0.6, 2, 1.8, '#241a30')
    }
    k.box('flat', -10, 10, 0, 3, 13, 3, spot)
  }, turn)
}
/** 行道樹：石頭花臺、樹幹與四團葉子 */
export function tree(k: Kit, r: R, x: number, y: number, z: number, s: number) {
  k.box('stone', x, y, z, 44, 10, 40, '#a59dc6')
  k.shell('flat', x, y + 10, z, 38, 1, 34, '#3a2a3c')
  k.cyl('plank', x, y, z, 7 * s, 5 * s, 76 * s, 7, '#b87848')
  for (const [bx, by, bz, br] of [[0, 122, 0, 38], [-30, 98, 4, 30], [30, 100, 4, 30], [2, 92, 22, 26]]) {
    const q = br * s
    k.cyl('flat', x + bx * s, y + by * s - q * 0.5, z + bz * s, q * 0.55, q * 0.5, q, 7, '#1f6a4a')
    k.foliage(r, x + bx * s, y + by * s, z + bz * s, q, q * 0.84, 34, 22 * s, GREENS)
  }
}
/** 斜斜的枝幹：從 a 到 b，越來越細 */
function limb(k: Kit, a: P, b: P, r0: number, r1: number, color: string) {
  const n = 6
  const ring = (p: P, r: number, i: number): P => [p[0] + Math.sin((i / n) * Math.PI * 2) * r, p[1], p[2] + Math.cos((i / n) * Math.PI * 2) * r]
  for (let i = 0; i < n; i++) k.quad('plank', ring(a, r0, i), ring(a, r0, i + 1), ring(b, r1, i + 1), ring(b, r1, i), color)
}
/** 老榕樹：糾結的樹幹、氣根與一大片樹冠，樹下掛著燈籠 */
export function banyan(k: Kit, r: R, x: number, z: number) {
  k.at(x, 0, z, () => {
    k.box('stone', 0, 0, 0, 150, 12, 90, '#8880b4')
    k.shell('flat', 0, 12, 0, 142, 1, 82, '#2f4a3c')
    for (const [dx, dz] of [[-44, 14], [-20, 28], [12, 28], [40, 12], [-34, -18], [32, -18]]) limb(k, [dx, 12, dz], [dx * 0.3, 74, dz * 0.3], 11, 9, '#a8704a')
    for (const [dx, dz] of [[-13, 0], [12, 4], [0, -10]]) limb(k, [dx, 12, dz], [dx * 1.3, 142, dz], 19, 13, '#b87848')
    const crown: [number, number, number, number][] = [[-116, 150, 6, 42], [112, 152, 4, 42], [-70, 182, 18, 48], [66, 184, 16, 48], [0, 200, 10, 54], [-34, 158, 42, 38], [38, 158, 42, 38], [-62, 214, -20, 42], [58, 216, -20, 42], [0, 236, -14, 42]]
    for (const [cx, cy, cz, q] of crown) {
      if (cy < 200) limb(k, [cx * 0.12, 118, 0], [cx * 0.8, cy - q * 0.2, cz * 0.8], 9, 4, '#a8704a')
      k.cyl('flat', cx, cy - q * 0.45, cz, q * 0.6, q * 0.5, q * 0.9, 7, '#1f6a4a')
      k.foliage(r, cx, cy, cz, q, q * 0.72, 46, 28, GREENS)
    }
    for (let i = 0; i < 26; i++) {
      const [a, d] = [r() * 6.3, 46 + r() * 74]
      const long = 26 + r() * 46
      k.shell('flat', Math.cos(a) * d, 134 - long, Math.sin(a) * d * 0.45, 1.6, long, 1.6, r() < 0.5 ? '#8a6a48' : '#5a4a48')
    }
    for (const [dx, y, dz] of [[-104, 92, 30], [-62, 76, 46], [60, 80, 46], [102, 94, 28], [-24, 98, 54], [26, 96, 54]]) {
      k.shell('flat', dx, y + 14, dz, 1.4, 34, 1.4, DARK)
      lantern(k, dx, y, dz, '#ffb84a', 1)
    }
  })
}
export function sakura(k: Kit, r: R, x: number, z: number, flip: number) {
  k.at(x, 0, z, () => {
    k.cyl('stone', 0, 0, 0, 40, 38, 8, 12, '#8880b4')
    k.cyl('flat', 0, 8, 0, 34, 34, 1, 12, '#6a4a5c')
    for (const [dx, dz] of [[-15, 8], [14, 9], [0, -13]]) limb(k, [dx, 8, dz], [0, 44, 0], 7, 9, '#7a4a5c')
    limb(k, [0, 26, 0], [-4 * flip, 112, 0], 12, 9, '#8a5a6a')
    for (const [cx, cy, cz, q] of [[-84, 132, 6, 40], [78, 136, 4, 40], [-46, 164, 16, 46], [44, 168, 14, 46], [0, 188, 0, 48], [-18, 146, 38, 36], [30, 148, 36, 34]]) {
      limb(k, [-3 * flip, 96, 0], [cx * 0.8 * flip, cy - q * 0.2, cz * 0.8], 7, 3, '#8a5a6a')
      k.cyl('flat', cx * flip, cy - q * 0.45, cz, q * 0.56, q * 0.5, q * 0.85, 7, '#b85a94')
      k.foliage(r, cx * flip, cy, cz, q, q * 0.74, 44, 25, PINKS)
    }
  })
}

// ---------- 房子 ----------
const WALLS = ['#a39ac8', '#8f96c4', '#b89ab0', '#a8a2b4', '#b8918e', '#8c9cb8', '#c0a890']
const NEONS = [CYAN, PINK, '#ffb347', '#7dff9a', '#c08bff', '#ff7a4a']
const SHOPS = ['麵店', '理髮廳', '書店', '茶行', '五金行', '漫畫店', '咖啡', '照相館', '文具行', '玩具店', '豆花', '早餐店', '電玩', '唱片行', '裁縫', '花店', '小酒館', '鐘錶行']

/** 一扇窗，裝在 z = 0 的牆上：窗框、玻璃、窗臺，有些有鐵窗、花臺或冷氣 */
function pane(k: Kit, r: R, x: number, y: number, w: number, h: number) {
  const lit = r() < 0.7
  k.shell('flat', x, y - 2, 1.5, w + 7, h + 5, 3, DARK)
  k.quad(lit ? 'glow' : 'flat', [x - w / 2, y, 3.4], [x + w / 2, y, 3.4], [x + w / 2, y + h, 3.4], [x - w / 2, y + h, 3.4], lit ? pick(r, ['#ffcf7e', '#ffd9a0', '#ffc061', '#a8f0ff']) : '#3a4478', [0.72, 0.78, 1.05, 1])
  k.shell('flat', x, y, 4, 2, h, 1.6, DARK)
  k.shell('flat', x, y + h * 0.6, 4, w, 2, 1.6, DARK)
  k.shell('stone', x, y - 6, 5, w + 12, 4, 10, '#a59dc6')
  const extra = r()
  if (extra < 0.34) {
    for (let b = 0; b <= 5; b++) k.shell('flat', x - w / 2 + (b / 5) * w, y - 2, 11, 1.5, h + 3, 1.5, '#9aa2c8')
    for (const q of [-2, h * 0.5, h]) k.shell('flat', x, y + q, 11, w + 2, 1.5, 1.5, '#9aa2c8')
    for (const s of [-1, 1]) k.shell('flat', x + (s * w) / 2, y + h, 6, 1.5, 1.5, 11, '#9aa2c8')
  } else if (extra < 0.62) {
    k.shell('flat', x, y - 3, 11, w + 4, 7, 9, '#8f5a4a')
    k.foliage(r, x, y + 6, 12, w * 0.46, 6, 13, 13, GREENS)
    for (let i = 0; i < 4; i++) k.card('flower', x + (r() - 0.5) * w * 0.8, y + 6 + r() * 6, 19, 5, pick(r, PINKS), r(), [0, 0.8, 0.6])
  } else if (extra < 0.84) {
    k.shell('flat', x + w * 0.16, y - 18, 8, 20, 13, 14, '#d4d9e6')
    k.shell('flat', x + w * 0.16, y - 16, 15.4, 12, 9, 0.8, '#7f86a0')
  }
}
/** 一面牆的窗：從 y0 到 y1，寬 w，中心在原點 */
function windows(k: Kit, r: R, w: number, y0: number, y1: number) {
  const rows = Math.max(1, Math.floor((y1 - y0) / 48))
  const cols = Math.max(1, Math.floor(w / 50))
  for (let j = 0; j < rows; j++) {
    const y = y0 + ((y1 - y0) / rows) * j + 12
    for (let i = 0; i < cols; i++) pane(k, r, ((i + 0.5) / cols - 0.5) * w, y, 28, Math.min(30, (y1 - y0) / rows - 16))
  }
}
/** 垂下來的藤蔓 */
function vines(k: Kit, r: R, x: number, y: number, z: number, w: number) {
  const n = Math.round(w / 11)
  for (let i = 0; i < n; i++) {
    const long = 10 + r() * 30 * Math.sin(((i + 0.5) / n) * Math.PI)
    for (let q = 0; q < long; q += 9) k.card('leaf', x - w / 2 + (i + r()) * 11, y - q, z + r() * 4, 15, pick(r, GREENS), r() * 6, [0, 0.5, 0.8])
  }
}

/** 一樓店面：往裡面凹 24，兩側有柱子 */
const RECESS = 24
function shopfront(k: Kit, r: R, w: number, h: House) {
  const inner = w - 22
  const glow = (x: number, y: number, ww: number, hh: number, color: string, z = -RECESS + 1.4) => k.quad('glow', [x - ww / 2, y, z], [x + ww / 2, y, z], [x + ww / 2, y + hh, z], [x - ww / 2, y + hh, z], color, [0.66, 0.66, 1, 1])
  k.box('flat', 0, 0, -RECESS / 2, w, 2, RECESS, '#4a4274')
  const kind = h.store?.kind ?? pick(r, ['door', 'counter', 'glass', 'shutter', 'door', 'counter'] as const)
  if (kind === 'mart') {
    glow(0, 4, inner, 74, '#d8fff0')
    for (let i = 0; i < 6; i++) {
      const x = ((i + 0.5) / 6 - 0.5) * (inner - 50) - 20
      k.shell('flat', x, 2, -RECESS + 8, 24, 40, 9, '#e8ecf8')
      for (let q = 0; q < 3; q++) for (let n = 0; n < 4; n++) k.shell('flat', x - 8 + n * 5.4, 6 + q * 12, -RECESS + 13, 4, 8, 2, pick(r, ['#ff5a4a', '#ffd45e', '#3fa8e8', '#5fc878', '#ff8fd0']))
    }
    for (const s of [-1, 0, 1]) k.shell('flat', inner / 2 - 24 + s * 20, 2, -2, 2, 76, 2, '#4a5a78')
    k.shell('flat', 0, 74, -2, inner, 5, 3, '#2fae78')
  } else if (kind === 'shutter') {
    k.box('metal', 0, 2, -RECESS + 3, inner, 78, 4, '#7f86b0')
    k.shell('flat', (r() - 0.5) * inner * 0.4, 30, -RECESS + 6, 24, 30, 1, pick(r, ['#ff6fa8', '#ffd45e', '#6fd8ff']))
    k.shell('glow', 0, 80, -6, 30, 2, 4, '#ffe2b0')
  } else if (kind === 'glass' || kind === 'door') {
    const cool = kind === 'glass'
    glow(0, 4, inner, 74, cool ? '#58d8f0' : '#ffbe62')
    const bars = cool ? 4 : 3
    for (let i = 0; i <= bars; i++) k.shell('flat', (i / bars - 0.5) * inner, 2, -RECESS + 4, 5, 78, 6, cool ? '#1f3a5c' : '#5a2f2e')
    k.shell('flat', 0, 54, -RECESS + 4, inner, 4, 6, cool ? '#1f3a5c' : '#5a2f2e')
    if (!cool) for (let i = 0; i < bars; i++) k.shell('flat', ((i + 0.5) / bars - 0.5) * inner, 2, -RECESS + 3, inner / bars - 14, 24, 4, '#8a4a34')
    else for (let i = 0; i < 5; i++) k.shell('flat', ((i + 0.5) / 5 - 0.5) * (inner - 16), 2, -RECESS + 8, 13, 14 + r() * 24, 9, pick(r, ['#e0584a', '#f0c04a', '#c08bff', '#6fc08a']))
  } else {
    // 開放式的檯子：後面是架子，前面是鍋子或杯子
    const color = kind === 'tea' ? '#a868d8' : kind === 'stew' ? '#a83a2c' : '#a8603a'
    glow(0, 4, inner, 74, kind === 'tea' ? '#ffc8f4' : '#ffc870')
    for (const y of [40, 56]) {
      k.shell('plank', 0, y, -RECESS + 6, inner - 8, 2, 8, '#7a4a3c')
      for (let x = -inner / 2 + 10; x < inner / 2 - 8; x += 11) k.shell('flat', x, y + 2, -RECESS + 6, 7, 7 + r() * 4, 6, pick(r, kind === 'tea' ? ['#ff8fd0', '#c8a0ff', '#ffe0a0', '#8fe0c8'] : ['#c84a34', '#e08a3c', '#8a4a30', '#6fa84e']))
    }
    k.box('plank', 0, 2, -5, inner, 26, 12, color)
    k.box('flat', 0, 28, -5, inner + 2, 3, 15, '#ffdca8')
    for (let x = -inner / 2 + 16; x < inner / 2 - 10; x += 27) {
      if (kind === 'tea') for (const q of [0, 8]) k.cyl('flat', x + q, 31, -4, 2.6, 3.4, 9, 7, pick(r, ['#fff2e0', '#ffc2e6', '#d8b8ff']))
      else {
        k.cyl('flat', x, 31, -4, 8, 9, 7, 10, '#565c78')
        k.cyl('glow', x, 38, -4, 7.6, 7.6, 0.6, 10, '#ff9a4a')
      }
    }
  }
}

const AWNINGS = [['#e8486a', '#fbeef0'], ['#2f8fb0', '#e8fbff'], ['#e08a3c', '#fff0d8'], ['#6a4ac0', '#ece4ff'], ['#3f9a6c', '#eafff0']]
const LOOK = { mart: ['#2fd08a', '#0f7a50'], snack: ['#ff7a4a', '#7a1a20'], tea: ['#ff8fe0', '#6a2a80'], stew: ['#ff9a4a', '#7a1e1c'] } as const

/** 一間房子：一樓店面、遮雨棚、樓上的窗、招牌與屋頂 */
export function house(k: Kit, h: House, i: number, hang: Hang) {
  const r = rng(h.seed)
  const { w } = h
  const deep = h.front - h.back
  const wall = pick(r, WALLS)
  const skin = r() < 0.55 ? 'stone' : 'mosaic'
  const neon = h.store ? LOOK[h.store.kind][0] : pick(r, NEONS)
  const floor = pick(r, ['#6f6894', '#85707c', '#5f7a8c', '#8a6c70', '#5f7d72'])
  const low = 86 // 一樓的高度
  k.at(h.x, h.y, h.front, () => {
    k.box(skin, 0, 0, -RECESS - (deep - RECESS) / 2, w, low, deep - RECESS, wall)
    k.box(skin, 0, low, -deep / 2, w, h.h - low, deep, wall)
    for (const s of [-1, 1]) {
      k.box('stone', s * (w / 2 - 5.5), 0, -5, 11, low, 10, '#6a6394')
      k.shell('glow', s * (w / 2 - 5.5), 56, 1.4, 5, 9, 3, WARM)
      k.card('aura', s * (w / 2 - 5.5), 60, 7, 44, WARM, 0, undefined, 0.3)
    }
    shopfront(k, r, w, h)
    // 遮雨棚：布的條紋或瓦片，上面站得住人
    const [a, b] = pick(r, AWNINGS)
    const n = Math.round((w - 8) / 15)
    const X = (i: number) => (i / n - 0.5) * (w - 8)
    const tiled = !h.store && r() < 0.4
    for (let i = 0; i < n; i++) {
      const color = tiled ? (i % 2 ? '#a8464a' : '#97404a') : i % 2 ? a : b
      k.slab(tiled ? 'shingle' : 'flat', [X(i), AWNING.y - 3, AWNING.d], [X(i + 1), AWNING.y - 3, AWNING.d], [X(i + 1), AWNING.y + 2, 0], [X(i), AWNING.y + 2, 0], 3, color, color)
      k.shell('flat', (X(i) + X(i + 1)) / 2, AWNING.y - 12, AWNING.d - 1, X(1) - X(0), 9, 2, tiled ? '#6a2a38' : color)
    }
    k.shell('glow', 0, AWNING.y - 14, AWNING.d - 4, w - 26, 2, 2, '#ffe2a8')
    // 樓上
    const top = h.h - 6
    const face = h.store ? 132 : AWNING.y + 10
    if (top - face > 26) windows(k, r, w - 14, face, top)
    h.open.forEach((open, i) => {
      if (!open) return
      const s = i ? 1 : -1
      k.at((s * w) / 2, 0, -deep / 2, () => windows(k, r, deep - 40, 14, h.h - 6), (s * Math.PI) / 2)
    })
    for (const x of [-w / 2 + 2, w / 2 - 2]) k.shell('metal', x, low, 2, 4, h.h - low, 4, '#4a4678') // 水管
    if (h.store) hang({ text: h.store.name, color: neon, back: LOOK[h.store.kind][1], w: w - 8, h: 32 }, 0, 114, 7)
    else {
      const text = SHOPS[(i * 5) % SHOPS.length] // 相鄰的店不會同名
      const back = pick(r, ['#2a1c58', '#5a1a30', '#14305a', '#1c4038'])
      const x = (r() < 0.5 ? -1 : 1) * (w / 2 - 12)
      const tall = text.length * 21 + 8
      const y = AWNING.y + 8 + tall / 2
      // 直的招牌往外伸，兩面都有字
      k.box('flat', x, y - tall / 2 - 2, 15, 6, tall + 4, 25, DARK)
      hang({ text, color: neon, back, w: 23, h: tall, upright: true }, x + 3.4, y, 15, Math.PI / 2)
      hang({ text, color: neon, back, w: 23, h: tall, upright: true }, x - 3.4, y, 15, -Math.PI / 2)
      k.box('flat', x, y - tall / 2 - 2, 29, 24, tall + 4, 3, DARK)
      hang({ text, color: neon, back, w: 23, h: tall, upright: true }, x, y, 31)
      k.card('aura', x, y, 34, tall * 1.5, neon, 0, undefined, 0.2)
    }
    // 屋頂
    if (h.roof === 'tile') {
      const m = -deep / 2
      const cols = Math.round(w / 24)
      const tiles = pick(r, [['#a24a52', '#93424e'], ['#b8644a', '#a85842'], ['#4a7a92', '#416e86'], ['#4f8a76', '#467c6a']])
      for (let i = 0; i < cols; i++) {
        const [l, q] = [(i / cols - 0.5) * (w + 6), ((i + 1) / cols - 0.5) * (w + 6)]
        const tone = tiles[i % 2]
        k.slab('shingle', [l, h.h - 1, 9], [q, h.h - 1, 9], [q, h.h + h.up, m], [l, h.h + h.up, m], 5, tone, '#5a2436')
        k.slab('shingle', [q, h.h - 1, -deep - 6], [l, h.h - 1, -deep - 6], [l, h.h + h.up, m], [q, h.h + h.up, m], 5, tone, '#5a2436')
      }
      for (const s of [-1, 1]) k.quad(skin, [(s * w) / 2, h.h - 2, s > 0 ? 0 : -deep], [(s * w) / 2, h.h - 2, s > 0 ? -deep : 0], [(s * w) / 2, h.h + h.up - 4, m], [(s * w) / 2, h.h + h.up - 4, m], wall)
      k.box('flat', 0, h.h + h.up - 3, m, w + 8, 8, 9, '#5a2436')
      k.box('glow', 0, h.h + h.up + 5, m, w + 4, 1.6, 2.4, neon)
      k.box('glow', 0, h.h - 5, 9.6, w + 4, 2, 1, neon)
    } else {
      const cut = h.roof === 'step' ? -STEP_BACK * (deep / 300) : -deep
      const rim = (y: number, z0: number, z1: number) => {
        const [mid, d] = [(z0 + z1) / 2, z0 - z1]
        k.shell('stone', 0, y - 4, z0 + 2, w + 6, 10, 7, '#a59dc6')
        for (const s of [-1, 1]) k.shell('stone', s * (w / 2), y - 4, mid, 6, 9, d, '#948cb8')
        k.shell('stone', 0, y - 4, z1, w + 6, 9, 6, '#948cb8')
        k.quad('stone', [-w / 2, y + 0.3, z0], [w / 2, y + 0.3, z0], [w / 2, y + 0.3, z1], [-w / 2, y + 0.3, z1], floor)
        k.shell('glow', 0, y + 1, z0 + 6, w - 8, 1.8, 1, neon)
      }
      rim(h.h, 0, cut)
      if (h.roof === 'step') {
        k.at(0, h.h, cut, () => {
          k.box(skin, 0, 0, (-deep - cut) / 2, w, h.up, deep + cut, wall)
          windows(k, r, w - 24, 2, h.up - 2)
        })
        rim(h.h + h.up, cut, -deep)
      }
      // 屋頂花園、曬衣架與天線
      const y = h.h
      if (r() < 0.6) flowerBox(k, r, (r() - 0.5) * w * 0.4, y, -26, w * 0.36, 16, 9)
      if (r() < 0.5) vines(k, r, (r() - 0.5) * w * 0.5, y + 4, 7, w * 0.4)
      const high = roofAt(h, h.back + 10) - h.y
      if (r() < 0.5) {
        const [z, x] = [-deep * 0.86, w * 0.1]
        k.shell('flat', x, high, z, 2, 50, 2, STEEL)
        for (const q of [30, 38, 46]) k.shell('flat', x, high + q, z, 26 - q * 0.3, 1.4, 1.4, STEEL)
        k.shell('glow', x, high + 50, z, 4, 4, 4, '#ff5a5a')
      } else {
        const z = -deep * 0.62
        for (const s of [-1, 1]) k.shell('flat', s * w * 0.32, high, z, 2, 32, 2, STEEL)
        k.shell('flat', 0, high + 31, z, w * 0.64, 1, 1, '#c8c4e0')
        for (let i = 0; i < 5; i++) k.box('flat', (i - 2) * w * 0.12, high + 13, z, w * 0.08, 18, 1, pick(r, ['#ff8fb8', '#8fd8ff', '#fff4e0', '#ffd45e', '#b8a0ff']))
      }
    }
  })
}
export function roofThing(k: Kit, t: { kind: 'tank' | 'shed'; x: number; y: number; z: number; w: number; d: number; h: number }) {
  k.at(t.x, t.y, t.z, () => {
    if (t.kind === 'shed') {
      k.box('metal', 0, 0, 0, t.w, t.h - 3, t.d, '#5f9a8c')
      k.box('metal', 0, t.h - 3, 0, t.w + 8, 3, t.d + 8, '#8fb8c0')
      k.shell('glow', 0, 8, t.d / 2, t.w * 0.4, 10, 1, WARM)
      return
    }
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.shell('flat', a * 9, 0, b * 9, 3, 10, 3, STEEL)
    k.cyl('metal', 0, 9, 0, 15, 15, 31, 12, '#cdd5e6')
    k.cyl('flat', 0, 40, 0, 15, 4, 6, 12, '#a7b0c8')
  })
}

/** 撐住中排平臺的牆：小巷的盡頭與市集的背後 */
export function terraceWall(k: Kit, r: R, x0: number, x1: number) {
  const [mid, w] = [(x0 + x1) / 2, x1 - x0]
  k.box('stone', mid, 0, BACK - 8, w, MID.y - 8, 16, '#6a6394')
  const n = Math.round(w / 104)
  for (let i = 0; i < n; i++) {
    const x = x0 + ((i + 0.5) / n) * w
    k.shell('stone', x0 + (i / n) * w + 5, 0, BACK + 4, 12, MID.y - 8, 9, '#8880b4')
    k.at(x, 0, BACK, () => windows(k, r, 96, 104, MID.y - 14))
    k.shell('flat', x, 0, BACK + 2, 62, 78, 5, '#4a2c38')
    k.quad('glow', [x - 26, 2, BACK + 5], [x + 26, 2, BACK + 5], [x + 26, 72, BACK + 5], [x - 26, 72, BACK + 5], pick(r, ['#ffbe62', '#ffcf7e', '#58d8f0']), [0.6, 0.6, 1, 1])
    for (const q of [-13, 0, 13]) k.shell('flat', x + q, 2, BACK + 6, 2.4, 70, 2, '#4a2c38')
    if (r() < 0.7) vines(k, r, x, MID.y - 10, BACK + 5, 80)
  }
  k.shell('glow', mid, 88, BACK + 6, w, 2, 2, PINK)
}
/** 一座石階：每一階都是立體的 */
export function flight(k: Kit, x: number) {
  const n = 20
  const [run, rise] = [(FRONT - BACK) / n, MID.y / n]
  for (let i = 0; i < n; i++) {
    const z = FRONT - (i + 0.5) * run
    k.shell('stone', x, 0, z, STEP_HALF * 2 - 12, (i + 1) * rise - 3, run, i % 2 ? '#8a82b4' : '#7d75a8')
    k.shell('glow', x, (i + 1) * rise - 4, z + run / 2, STEP_HALF * 2 - 16, 1.2, 1, i % 2 ? '#2f8fb8' : '#6a4ab0')
  }
  // 兩側斜斜的扶手
  for (const s of [-1, 1]) {
    const [l, q] = [x + s * (STEP_HALF - 1) - 5, x + s * (STEP_HALF - 1) + 5]
    k.slab('stone', [l, 22, FRONT + 4], [q, 22, FRONT + 4], [q, MID.y + 22, BACK], [l, MID.y + 22, BACK], 40, '#a59dc6', '#6a6394')
    k.slab('glow', [l + 3, 24, FRONT + 4], [q - 3, 24, FRONT + 4], [q - 3, MID.y + 24, BACK], [l + 3, MID.y + 24, BACK], 1.5, WARM, WARM)
  }
}

// ---------- 大門 ----------
/** 大門的柱子 */
export function gate(k: Kit) {
  const { half, top } = ARCH
  for (const s of [-1, 1]) {
    k.box('stone', s * half, 0, 0, 58, 26, 46, STONE)
    k.box('stone', s * half, 26, 0, 50, 8, 40, '#a59dc6')
    k.box('glow', s * half, 32, 20.5, 40, 2, 1, WARM)
    k.box('flat', s * half, 34, 0, 34, top - 34, 30, '#c42c38')
    k.box('flat', s * half, 34, 0, 38, 8, 34, '#e8a83c')
    k.box('flat', s * half, top - 12, 0, 42, 12, 36, '#e8a83c')
    // 柱面的青色迴紋
    k.box('flat', s * half, 48, 15.4, 22, top - 70, 1, '#0f3350')
    for (let i = 0; i < 4; i++) {
      const y = 52 + i * 20
      const d = i % 2 ? 1 : -1
      k.box('glow', s * half, y, 16.4, 14, 2, 1, CYAN)
      k.box('glow', s * half + d * 6, y, 16.4, 2, 14, 1, CYAN)
      k.box('glow', s * half - d * 2, y + 7, 16.4, 2, 7, 1, CYAN)
      k.box('glow', s * half + d * 2, y + 12, 16.4, 9, 2, 1, CYAN)
    }
    // 外側的副柱
    k.box('stone', s * (half + 52), 0, 0, 34, 22, 34, STONE)
    k.box('flat', s * (half + 52), 22, 0, 18, top - 46, 18, '#a82532')
    k.box('flat', s * (half + 26), top - 34, 0, 74, 14, 14, '#8f1f30')
    k.box('glow', s * (half + 26), top - 36, 8, 66, 2, 1, WARM)
    // 斗拱
    for (let i = 0; i < 3; i++) k.box('flat', s * (half - 24 - i * 9), top - 8 - i * 9, 6, 12, 8, 14, i % 2 ? '#e8a83c' : '#d1383a')
    redLantern(k, s * (half + 52), top - 72, 22, 1.7)
    redLantern(k, s * (half - 30), top - 44, 14, 1)
  }
}
/** 大門上半部：三段式的燕尾屋頂（前後都有），屋脊與屋簷描上霓虹；可以站在上面 */
export function gateTop(k: Kit) {
  const { half, top } = ARCH
  k.box('flat', 0, top - 2, 0, half * 2 + 30, 18, 28, '#a82532')
  k.box('glow', 0, top - 4, 15, half * 2 - 30, 2.5, 1, WARM)
  k.box('flat', 0, top + 16, -4, half * 2 - 10, 72, 22, '#6d1626')
  const roof = (g: GateRoof) => {
    const n = 14
    const at = (u: number, y: number, z: number): P => [g.cx + u * g.wide, y, z]
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i / n) * 2 - 1, ((i + 1) / n) * 2 - 1]
      const [ea, eb, pa, pb] = [eaveOf(g, a), eaveOf(g, b), peakOf(g, a), peakOf(g, b)]
      const tone = i % 2 ? '#d8573a' : '#c44a34'
      const [near, ridge, rear] = [RIDGE.z + RIDGE.half, RIDGE.z, RIDGE.z - RIDGE.half]
      k.slab('shingle', at(a, ea, near), at(b, eb, near), at(b, pb, ridge), at(a, pa, ridge), 6, tone, '#7a2430')
      k.slab('shingle', at(b, eb, rear), at(a, ea, rear), at(a, pa, ridge), at(b, pb, ridge), 6, tone, '#7a2430')
      k.slab('flat', at(a, ea - 5, near + 1), at(b, eb - 5, near + 1), at(b, eb - 5, near - 4), at(a, ea - 5, near - 4), 5, '#e8a83c', '#c8862c')
      k.slab('flat', at(a, pa + 5, ridge + 5), at(b, pb + 5, ridge + 5), at(b, pb + 5, ridge - 5), at(a, pa + 5, ridge - 5), 6, '#3a7fae', '#28587f')
      k.slab('glow', at(a, pa + 9, ridge + 4), at(b, pb + 9, ridge + 4), at(b, pb + 9, ridge - 4), at(a, pa + 9, ridge - 4), 4, CYAN, CYAN)
      for (const [z, d] of [[near + 1.4, -1.4], [rear, -1.4]]) k.slab('glow', at(a, ea + 2, z), at(b, eb + 2, z), at(b, eb + 2, z + d), at(a, ea + 2, z + d), 2.5, '#58c8ff', '#58c8ff')
      if (i % 2) k.box('glow', g.cx + a * g.wide, ea - 14, near - 4, 4, 5, 3, WARM)
    }
    // 翹起來的尾端
    for (const s of g.side ? [g.side] : [-1, 1]) {
      const [x, y] = [g.cx + s * g.wide, peakOf(g, s) + 5]
      for (let i = 0; i < 5; i++) k.box('glow', x + s * (i * 4 + 1), y + i * i * 1.3, -8, 6, 7, 5, CYAN)
      k.box('glow', x + s * 20, y + 30, -8, 4, 6, 4, '#ff9a5a')
    }
  }
  gateRoofs.forEach(roof)
  // 屋脊上的雙龍搶珠
  const y = top + 124
  k.cyl('glow', 0, y, -8, 9, 9, 16, 12, '#ff6a3a')
  k.box('glow', 0, y + 16, -8, 5, 9, 4, '#ffd45e')
  k.card('aura', 0, y + 8, 2, 90, '#ff7a2a', 0, undefined, 0.5)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const u = i / 8
      k.box('glow', s * (24 + u * 62), y - 2 + Math.sin(u * 7.4) * 8 + u * 8, -8, 9, 8 - u * 3, 6, i % 2 ? '#ff8a4a' : '#ffb45a')
      if (i % 2) k.box('glow', s * (24 + u * 62), y + 7 + Math.sin(u * 7.4) * 8 + u * 8, -8, 3, 5, 3, CYAN)
    }
    k.box('glow', s * 19, y + 6, -8, 11, 9, 8, '#ffb45a')
    k.box('glow', s * 21, y + 15, -8, 3, 7, 3, CYAN)
  }
}

/** 涼亭：六角形的石臺、紅柱與尖頂，可以走進去 */
export function pavilion(k: Kit) {
  const { r, step } = PAVILION
  k.at(0, 0, 0, () => {
    k.cyl('stone', 0, 0, 0, r + 4, r, step, 6, STONE)
    k.cyl('glow', 0, step - 3, 0, r + 2.5, r + 1.5, 2, 6, WARM)
    k.cyl('flat', 0, 112, 0, r + 26, r + 26, 5, 6, '#8f1f30')
    k.cyl('glow', 0, 110, 0, r + 27, r + 27, 2.5, 6, '#ffb35a')
    k.cyl('shingle', 0, 117, 0, r + 30, 34, 36, 6, '#6a63a8')
    k.cyl('shingle', 0, 153, 0, 36, 5, 34, 6, '#7a72bc')
    k.cyl('glow', 0, 153, 0, 37, 36, 2.5, 6, CYAN)
    k.cyl('glow', 0, 187, 0, 6, 3, 14, 8, '#ffd45e')
  }, Math.PI / 6)
  for (const p of pillars) {
    k.box('stone', p.x, step, p.z, 13, 5, 13, '#a59dc6')
    k.box('flat', p.x, step, p.z, 8, 100, 8, '#c42c38')
  }
  // 屋脊的亮邊與簷角的燈籠
  for (let i = 0; i < 6; i++) {
    const a = (i + 0.5) * (Math.PI / 3)
    const [x, z] = [Math.sin(a) * (r + 24), Math.cos(a) * (r + 24)]
    if (z > -40) redLantern(k, x, 88, z, 0.9)
    k.box('glow', x * 1.03, 114, z * 1.03, 6, 10, 6, CYAN)
  }
  k.card('aura', 0, 70, 20, 240, WARM, 0, undefined, 0.3)
}

/** 噴水池：石圈、水面與中間的水盤 */
export function fountain(k: Kit) {
  const { r } = FOUNTAIN
  k.cyl('stone', 0, 0, 0, r + 4, r + 2, 18, 20, STONE)
  k.cyl('glow', 0, 18, 0, r - 5, r - 6, 0.6, 20, '#2a9fd0')
  k.cyl('glow', 0, 19, 0, r * 0.55, r * 0.55, 0.4, 16, '#58d8f0')
  k.cyl('stone', 0, 14, 0, 13, 9, 30, 10, '#a59dc6')
  k.cyl('stone', 0, 42, 0, 14, 26, 8, 14, '#bcb4da')
  k.cyl('glow', 0, 50, 0, 22, 21, 0.8, 14, '#7df3ff')
  k.card('aura', 0, 50, 30, 210, CYAN, 0, undefined, 0.35)
}

// ---------- 市集 ----------
/** 預留的攤位：檯子、四根柱子與條紋棚子都搭好了，等攤主進駐 */
export function booth(k: Kit, x: number, z: number, i: number, hang: Hang) {
  const { w, d } = NEON_PAD
  const color = [CYAN, PINK, '#ffd45e', '#7dff9a', '#c08bff'][i % 5]
  const cloth = ['#2f8fb0', '#e0487c', '#e08a3c', '#3f9a6c', '#6a4ac0'][i % 5]
  k.at(x, i < 5 ? BAZAAR.deck : 0, z, () => {
    k.box('plank', 0, 0, 0, w, 3, d, '#6a4a5c')
    k.box('plank', 0, 3, 22, 96, 30, 20, '#9a6448')
    k.box('flat', 0, 33, 22, 102, 3, 26, '#ffdca8')
    k.shell('glow', 0, 8, 32.4, 90, 2, 1, color)
    k.box('plank', 0, 3, -30, 90, 44, 8, '#7a4a3c')
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.box('flat', a * (w / 2 - 3), 3, b * (d / 2 - 3), 5, 104, 5, STEEL)
    const n = 8
    for (let q = 0; q < n; q++) {
      const [l, m] = [(q / n - 0.5) * (w + 12), ((q + 1) / n - 0.5) * (w + 12)]
      const c = q % 2 ? '#fbf2f4' : cloth
      k.slab('flat', [l, 104, d / 2 + 8], [m, 104, d / 2 + 8], [m, 113, 0], [l, 113, 0], 2.5, c, c)
      k.slab('flat', [m, 104, -d / 2 - 6], [l, 104, -d / 2 - 6], [l, 113, 0], [m, 113, 0], 2.5, c, c)
      k.shell('flat', (l + m) / 2, 95, d / 2 + 7, m - l, 9, 2, c)
    }
    for (const s of [-1, 1]) redLantern(k, s * 34, 76, 24, 0.7)
    k.card('aura', 0, 62, 26, 130, color, 0, undefined, 0.22)
    k.box('flat', 0, 12, 33.6, 62, 18, 2, DARK)
    hang({ text: `${String(i + 1).padStart(2, '0')} 預留`, color, back: '#1c1644', w: 60, h: 18 }, 0, 21, 35)
  })
}
/** 市集入口的兩根柱子與上方的燈籠 */
export function bazaarGate(k: Kit) {
  for (const s of [-1, 1]) {
    k.box('plank', BAZAAR.x + s * 190, 0, BAZAAR.arch, 14, 250, 14, '#a83a34')
    k.box('stone', BAZAAR.x + s * 190, 0, BAZAAR.arch, 26, 14, 26, STONE)
    k.box('flat', BAZAAR.x + s * 190, 246, BAZAAR.arch, 24, 8, 24, '#e8a83c')
    for (const y of [84, 122, 160]) redLantern(k, BAZAAR.x + s * 190, y, BAZAAR.arch + 14, 1.1)
  }
  k.box('plank', BAZAAR.x, 236, BAZAAR.arch, 400, 12, 12, '#a83a34')
  // 後排的攤位在高三階的木臺上，從街上也看得到
  const { deck, half } = BAZAAR
  for (let i = 0; i < 3; i++) {
    const z = (BAZAAR.edge - i * 12 + BACK) / 2
    k.box('plank', BAZAAR.x, i * 18, z, half * 2, 18, BAZAAR.edge - i * 12 - BACK, ['#7a5266', '#875a6c', '#946474'][i])
    k.shell('glow', BAZAAR.x, (i + 1) * 18 - 2, BAZAAR.edge - i * 12, half * 2, 1.6, 1.4, i === 2 ? '#ffb347' : '#8a5ac0')
  }
  for (const [z, y] of [[-404, 150], [-540, deck + 142]])
    for (let i = 0; i < 15; i++) {
      const u = i / 14
      redLantern(k, BAZAAR.x + (u - 0.5) * (BAZAAR.half * 2 - 40), y - Math.sin(((u * 3) % 1) * Math.PI) * 16, z, 0.9)
    }
}

// ---------- 開發者大樓 ----------
/** 大樓的骨架；正面的螢幕與玻璃是貼圖，由場景貼上去 */
export function tower(k: Kit, r: R) {
  const { w, d, h, lift } = TOWER
  k.at(TOWER.x, 0, TOWER.z, () => {
    k.box('flat', 0, 0, -46 - (d - 46) / 2, w - 1, h, d - 46, '#1c4a78')
    k.box('flat', 0, 0, -24, 219, h, 47, '#1c4a78')
    // 每層樓的外框往外凸，看得出一層一層
    for (const y of [68, 78, 119, 158, 197, 236, h - 24]) {
      k.shell('metal', 0, y, 2, 226, 4, 7, '#3d8fb0')
      for (const s of [-1, 1]) k.quad('metal', s < 0 ? [-154, y, -46] : [113, y, 5], s < 0 ? [-113, y, 5] : [154, y, -46], s < 0 ? [-113, y + 4, 5] : [154, y + 4, -46], s < 0 ? [-154, y + 4, -46] : [113, y + 4, 5], '#2f7a9c')
    }
    for (const s of [-1, 1]) {
      k.shell('glow', s * 111, 0, 2, 3, h, 4, CYAN)
      k.shell('metal', s * 98, 78, 4, 9, h - 102, 8, '#28587f')
    }
    // 樓頂：女兒牆、機房、天線與空中花園
    k.quad('stone', [-110, h + 0.4, 0], [110, h + 0.4, 0], [150, h + 0.4, -46], [-150, h + 0.4, -46], '#4a6a94')
    k.quad('stone', [-150, h + 0.4, -46], [150, h + 0.4, -46], [150, h + 0.4, -d], [-150, h + 0.4, -d], '#4a6a94')
    k.shell('glow', 0, h, 1, 222, 3, 2, CYAN)
    k.box('metal', 0, h, -100, 170, 26, 70, '#2b7da6')
    k.shell('glow', 0, h + 22, -64, 160, 2.5, 2, CYAN)
    k.shell('flat', 50, h + 26, -104, 3, 74, 3, STEEL)
    k.shell('glow', 50, h + 100, -104, 6, 6, 6, '#ff5a5a')
    k.cyl('flat', -46, h + 26, -104, 5, 5, 10, 8, STEEL)
    k.cyl('stone', -46, h + 36, -104, 6, 22, 9, 12, '#bcd0e8')
    for (const s of [-1, 1]) flowerBox(k, r, s * 80, h, -18, 44, 16, 9)
    // 大廳的雨遮與臺階
    k.box('flat', 0, 68, 14, 126, 6, 28, '#123048')
    k.box('glow', 0, 67, 28.5, 126, 3, 1, CYAN)
    k.box('stone', 0, 0, 12, 150, 3, 24, '#6f8fae')
    for (const s of [-1, 1]) {
      k.box('glow', s * 58, 0.5, 34, 3, 1, 44, CYAN)
      k.cyl('metal', s * 56, 3, 24, 3, 3, 65, 8, '#8fc8e0')
    }
    k.card('aura', 0, 272, 20, 260, CYAN, 0, undefined, 0.16)
    // 旁邊的電梯井
    k.box('metal', lift.x, 0, -50, lift.w, lift.h, 60, '#28587f')
    k.box('stone', lift.x, lift.h - 4, -50, lift.w + 6, 5, 66, '#6f8fae')
    for (const y of [40, 209]) k.shell('glow', lift.x, y, -19, lift.w, 2, 2, CYAN)
    // 後面較低的裙樓
    k.box('stone', 0, 0, (-d + BACK - TOWER.z) / 2, w, 150, -d - BACK + TOWER.z, '#4a5a88')
    k.shell('glow', 0, 148, BACK - TOWER.z + 2, w - 10, 2, 2, CYAN)
  })
}

// ---------- 高架軌道、列車與城市 ----------
export function railway(k: Kit) {
  const { z, y } = TRACK
  const [mid, w] = [(FAR.x0 + FAR.x1) / 2, FAR.x1 - FAR.x0 + 1400]
  // 切成一段一段，看不到的就不用畫
  for (let x = mid - w / 2; x < mid + w / 2; x += 200) {
    k.box('stone', x + 100, y - 26, z, 200, 26, 96, '#7d76b0')
    k.shell('glow', x + 100, y - 14, z + 49, 200, 3, 1.5, CYAN)
    k.shell('stone', x + 100, y, z + 45, 200, 12, 6, '#a29cd0')
    k.shell('flat', x + 100, y + 24, z + 45, 200, 2, 2, '#8f8cc4')
    for (let i = 0; i < 8; i++) k.shell('flat', x + 12 + i * 25, y + 12, z + 45, 2, 12, 2, '#6a67a0')
    for (const s of [-1, 1]) k.shell('flat', x + 100, y, z + s * 12, 200, 5, 4, '#b8b4dc')
    k.box('stone', x + 100, 0, z, 44, y - 40, 40, '#4a447c')
    k.box('stone', x + 100, y - 44, z, 80, 20, 78, '#5d5894')
    k.shell('glow', x + 100, y - 32, z + 40, 60, 2.5, 1, PINK)
    k.shell('metal', x + 100, y, z - 44, 5, 96, 5, '#565288')
    k.shell('metal', x + 100, y + 92, z - 20, 4, 4, 52, '#565288')
  }
  k.shell('flat', mid, y + 90, z, w, 1.2, 1.2, '#8f8cc4')
}

/** 流線型的列車：車頭朝左，一節一節有車窗、車門與亮著的車廂 */
export function train(mats: ReturnType<typeof createMaterials>['list']) {
  const group = new THREE.Group()
  const k = new Kit()
  const [cars, long, wide, tall] = [5, 214, 40, 50]
  for (let i = 0; i < cars; i++) {
    const [x, tail] = [i * (long + 6), i === cars - 1]
    const nose = i === 0 || tail
    const body = nose ? long - 70 : long
    const cx = x + (i === 0 ? 70 : 0) + body / 2
    k.box('flat', cx, 8, 0, body, tall, wide, '#e8ecfb')
    k.box('flat', cx, tall + 8, 0, body - 4, 4, wide - 10, '#b8bfe0')
    k.shell('flat', cx, 8, 0, body + 0.5, 12, wide + 1.5, '#5c639a')
    k.shell('glow', cx, 20, 0, body, 2.5, wide + 2, CYAN)
    k.box('flat', cx, 2, 0, body - 16, 6, wide - 12, '#2a2650')
    for (let q = cx - body / 2 + 16; q < cx + body / 2 - 12; q += 26) {
      k.shell('flat', q, 29, 0, 21, 19, wide + 1, '#14304c')
      k.shell('glow', q, 31, 0, 18, 15, wide + 2, '#9ff2ff')
    }
    if (nose) {
      // 往前收成尖尖的車頭
      const s = tail ? 1 : -1
      const base = cx + (s * body) / 2
      const cut: [number, number, number][] = [[0, tall + 8, wide / 2], [26, tall + 2, wide / 2 - 2], [48, 38, wide / 2 - 6], [70, 18, wide / 2 - 13]]
      for (let c = 0; c < 3; c++) {
        const [[a, ha, za], [b, hb, zb]] = [cut[c], cut[c + 1]]
        const [xa, xb] = [base + s * a, base + s * b]
        const front: P[] = [[xa, 8, za], [xb, 8, zb], [xb, hb, zb], [xa, ha, za]]
        const [p0, p1, p2, p3] = s > 0 ? front : [front[1], front[0], front[3], front[2]]
        k.quad('flat', p0, p1, p2, p3, '#dfe4fa')
        const cap: P[] = [[xa, ha, za], [xb, hb, zb], [xb, hb, -zb], [xa, ha, -za]]
        const [q0, q1, q2, q3] = s > 0 ? cap : [cap[1], cap[0], cap[3], cap[2]]
        k.quad(c === 1 ? 'glow' : 'flat', q0, q1, q2, q3, c === 1 ? '#3a8fc0' : '#ffffff')
      }
      const tip = base + s * 70
      const face: P[] = [[tip, 8, 7], [tip, 8, -7], [tip, 18, -7], [tip, 18, 7]]
      k.quad('flat', ...((s > 0 ? face : [face[1], face[0], face[3], face[2]]) as [P, P, P, P]), '#c8d0ee')
      for (const z of [-9, 9]) k.box('glow', base + s * 60, 16, z, 8, 5, 6, tail ? '#ff5a4a' : '#fff6c0')
      k.card('aura', base + s * 74, 20, 10, 130, tail ? '#ff5a4a' : '#fff0b0', 0, undefined, 0.6)
    } else k.box('flat', x - 3, 12, 0, 6, tall - 8, wide - 8, '#3a4074')
  }
  k.build(mats, group)
  return { group, length: cars * (long + 6) }
}

/** 軌道後面的城市：三排大樓與 101，越遠越高 */
export function skyline(k: Kit) {
  const r = rng(27)
  const tones = ['#4a4590', '#3d4488', '#54458a', '#3a4f86', '#463c80']
  const words = [CYAN, PINK, '#ffe45c', '#7dff9a', '#c08bff']
  for (let row = 0; row < 3; row++)
    for (let x = FAR.x0 - 500 - row * 150; x < FAR.x1 + 500 + row * 150; ) {
      const w = 90 + r() * 110
      const h = 290 + row * 45 + r() * r() * 250
      const z = -1330 - row * 190
      const neon = pick(r, words)
      k.box('city', x + w / 2, 0, z, w, h, 100, pick(r, tones))
      k.box('flat', x + w / 2, h, z, w + 6, 6, 106, '#2b2748')
      if (r() < 0.5) k.box('flat', x + w * (0.3 + r() * 0.4), h + 6, z - 10, 24 + r() * 26, 12 + r() * 18, 36, '#383258')
      if (r() < 0.3) {
        k.shell('flat', x + w * 0.5, h + 6, z + 20, 3, 52, 3, '#4a4478')
        k.shell('glow', x + w * 0.5, h + 58, z + 20, 6, 6, 6, '#ff4a5e')
      }
      if (r() < 0.55) k.shell('glow', x + w / 2, h - 2, z + 51, w, 3.5, 1, neon)
      if (r() < 0.4) k.shell('glow', x + w * (0.15 + r() * 0.7), h * 0.4, z + 51, 6 + r() * 6, h * 0.45, 2, neon)
      x += w + 6 + r() * 34
    }
  // 101：一節一節往上，頂端是尖塔
  k.at(8560, 0, -1420, () => {
    const [body, edge] = ['#2a8fb0', '#59f0ff']
    k.cyl('city', 0, 0, 0, 76, 60, 330, 4, '#3f9ac0')
    for (let i = 0; i < 8; i++) {
      const y = 330 + i * 34
      k.cyl('city', 0, y, 0, 40, 56, 30, 4, body)
      k.cyl('glow', 0, y + 30, 0, 58, 58, 3, 4, edge)
    }
    k.cyl('flat', 0, 602, 0, 34, 26, 26, 4, body)
    k.cyl('glow', 0, 628, 0, 27, 27, 3, 4, edge)
    k.cyl('flat', 0, 630, 0, 7, 2, 74, 6, edge)
    k.box('glow', 0, 704, 0, 7, 7, 7, '#ff4a5e')
  }, Math.PI / 4)
  k.card('aura', 8560, 480, -1340, 620, CYAN, 0, undefined, 0.28)
}
