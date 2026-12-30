/** 街上的像素角色：長相由紙娃娃（streetDoll.ts）決定，動作有待機、走路、跑步、跳躍。平常用圖檔（streetArt.ts）；圖檔還沒讀好或讀不到時，用這裡的程式畫 */
import { artReady, drawArt, loadArt } from './streetArt'
import { darker, INK as LINE, type Doll } from './streetDoll'

type Ctx = CanvasRenderingContext2D
export type Facing = 'down' | 'up' | 'side'
export type Action = 'idle' | 'walk' | 'run' | 'jump' | 'fall'

/** 一張圖幾格寬、幾格高，腳底在第幾格；PX＝一格在街上多大 */
const W = 32
const H = 44
const FOOT = 41
export const PX = 2
/** 頭的中心（離腳底多高）與半徑，帽子和角用；整個人多高 */
export const HEAD = { y: -47, r: 15 }
export const TALL = 74

/** 每個動作幾張圖、一張停多久（毫秒）；走路和跑步依走過的距離換圖 */
const FRAMES: Record<Action, number> = { idle: 4, walk: 4, run: 6, jump: 1, fall: 1 }

/** 一張圖多寬多高（格），腳底在第幾格；編輯畫面的縮圖用 */
export const SHEET = { w: W, h: H, foot: FOOT }

interface Style extends Omit<Doll, 'skin' | 'hair' | 'coat' | 'pants'> {
  /** 由亮到暗 */
  skin: readonly [string, string]
  hair: readonly [string, string]
  coat: readonly [string, string]
  pants: readonly [string, string]
}
const styleOf = (d: Doll): Style => {
  const pair = (c: string) => [c, darker(c)] as const
  return { ...d, skin: pair(d.skin), hair: pair(d.hair), coat: pair(d.coat), pants: pair(d.pants) }
}

/** 手腳的姿勢：前後擺動幾格、抬起幾格；身體上下與前傾 */
interface Pose {
  legs: [number, number]
  lift: [number, number]
  arms: [number, number]
  bob: number
  lean: number
  blink: boolean
}
function poseOf(action: Action, n: number): Pose {
  const base: Pose = { legs: [0, 0], lift: [0, 0], arms: [0, 0], bob: 0, lean: 0, blink: false }
  if (action === 'idle') return { ...base, bob: n === 1 || n === 2 ? 1 : 0, blink: n === 3 }
  if (action === 'walk') return { ...base, legs: ([[3, -3], [0, 0], [-3, 3], [0, 0]] as [number, number][])[n], lift: ([[0, 0], [0, 2], [0, 0], [2, 0]] as [number, number][])[n], arms: ([[-2, 2], [0, 0], [2, -2], [0, 0]] as [number, number][])[n], bob: n % 2 ? -1 : 0 }
  if (action === 'run')
    return {
      ...base,
      legs: ([[5, -5], [3, -3], [-2, 2], [-5, 5], [-3, 3], [2, -2]] as [number, number][])[n],
      lift: ([[1, 3], [0, 4], [0, 3], [3, 1], [4, 0], [3, 0]] as [number, number][])[n],
      arms: ([[-4, 4], [-2, 2], [2, -2], [4, -4], [2, -2], [-2, 2]] as [number, number][])[n],
      bob: n % 3 === 0 ? -2 : n % 3 === 1 ? 0 : -1,
      lean: 2,
    }
  if (action === 'jump') return { ...base, legs: [2, -2], lift: [4, 2], arms: [4, -4], bob: -1, lean: 1 }
  return { ...base, legs: [3, -3], lift: [1, 2], arms: [-5, 5], bob: 0 }
}

function draw(c: Ctx, s: Style, facing: Facing, action: Action, n: number) {
  const p = poseOf(action, n)
  const side = facing === 'side'
  const back = facing === 'up'
  const box = (color: string, x: number, y: number, w: number, h: number) => {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  const lean = side ? p.lean : 0
  const top = FOOT - 32 + p.bob // 頭頂
  const body = FOOT - 17 + p.bob
  const up = action === 'jump' || action === 'fall'

  // ---- 腳：側面前後擺，正面與背面只抬高 ----
  const leg = (i: 0 | 1, x: number) => {
    const y = FOOT - 8 + Math.min(0, p.bob)
    const swing = side ? p.legs[i] : 0
    const lift = p.lift[i]
    const far = side && i === 1 ? 1 : 0
    const bare = s.bottom !== 'pants'
    const foot = FOOT - 3 - lift
    box((bare ? s.skin : s.pants)[far], x + Math.trunc(swing / 2), y, 4, Math.max(2, foot - y))
    box((bare ? s.skin : s.pants)[far], x + swing, foot - 2, 4, 2)
    if (s.bottom === 'shorts') box(s.pants[far], x + Math.trunc(swing / 2), y, 4, 3)
    box(LINE, x + swing, foot, side ? 5 : 4, 3)
    box(s.neon, x + swing, foot + 2, side ? 5 : 4, 1)
  }

  // ---- 背上的東西：正面與側面在身體後面，背面最後才畫 ----
  const flap = action === 'run' ? 3 + (n % 2) : action === 'walk' ? 1 + (n % 2) : up ? 4 : 0
  const behind = () => {
    if (s.back === 'cape') {
      if (side) for (let i = 0; i < 14; i++) box(i % 5 === 4 ? s.neon : s.pants[1], 10 - Math.round((flap * i) / 8), body + i, 5, 1)
      else {
        box(s.pants[1], 8, body, 16, 14 - (up ? 3 : 0))
        box(s.pants[0], 9, body, back ? 14 : 1, 12 - (up ? 3 : 0))
        box(s.neon, 8, body + 13 - (up ? 3 : 0), 16, 1)
      }
    }
    if (s.back === 'wings') {
      const open = up ? -3 : n % 2
      for (const [i, [w, h]] of ([[8, 3], [6, 3], [4, 2]] as const).entries()) {
        const y = body - 3 + i * 3 + open
        if (side) box(i % 2 ? '#ffffff' : s.neon, 11 - w, y, w, h)
        else for (const x of [10 - w - 1, 23]) box(i % 2 ? '#ffffff' : s.neon, x, y, w, h)
      }
    }
    if (s.back === 'sword') {
      if (side) {
        box(s.neon, 8, body - 2, 2, 13)
        box(LINE, 8, body - 6, 2, 4)
      } else
        for (let i = 0; i < 16; i++) box(i < 4 ? LINE : i === 4 ? '#ffffff' : s.neon, (back ? 22 : 8) + (back ? -i : i), body - 4 + i, 2, 1)
    }
    if (s.back === 'bag' && (back || side)) {
      const px = side ? 7 + (lean >> 1) : 11
      box(s.pants[1], px, body + 1, side ? 4 : 10, 8)
      box(s.neon, px + 1, body + 3, side ? 2 : 8, 1)
    }
  }
  if (!back) behind()
  if (side) {
    leg(1, 14)
    leg(0, 14)
  } else {
    leg(0, 11)
    leg(1, 17)
  }

  // ---- 手：側面遠的那隻先畫 ----
  const arm = (i: 0 | 1, x: number) => {
    const swing = side ? p.arms[i] : 0
    const raise = up ? 4 : side ? Math.abs(p.arms[i]) >> 2 : Math.max(0, p.arms[i] >> 1)
    const shade = side && i === 1 ? s.coat[1] : s.coat[0]
    box(shade, x + Math.trunc(swing / 2), body + 1, 3, 4)
    box(s.wear === 'tee' ? s.skin[side && i === 1 ? 1 : 0] : shade, x + swing, body + 4 - raise, 3, 3)
    box(s.skin[side && i === 1 ? 1 : 0], x + swing, body + 7 - raise, 3, 2)
  }
  if (side) arm(1, 14 + lean)

  // ---- 身體 ----
  const bx = side ? 11 + (lean >> 1) : 10
  const bw = side ? 10 : 12
  const long = s.wear === 'coat' ? 12 : 10
  if (s.bottom === 'skirt') {
    box(s.pants[0], bx - 1, body + 9, bw + 2, 3)
    box(s.pants[1], bx - 2, body + 12, bw + 4, 1)
  }
  box(s.coat[0], bx, body, bw, long)
  box(s.coat[1], side ? bx : bx + bw - 3, body, 3, long)
  box(s.coat[1], bx, body + long - 1, bw, 1)
  if (s.wear === 'belt') box(s.neon, bx, body + 6, bw, 1)
  if (s.wear === 'coat' && !back) box(LINE, side ? bx + bw - 2 : 15, body, 1, long)
  if (s.wear === 'vest') {
    // 露出白色內搭
    if (!back) box('#f4f1fb', side ? bx + bw - 4 : 14, body, 4, 7)
    box(s.neon, bx, body, 1, 8)
    if (!side) box(s.neon, bx + bw - 1, body, 1, 8)
  }
  if (s.wear === 'print' && !back) {
    box(s.neon, side ? bx + bw - 4 : 13, body + 3, 3, 3)
    box(s.neon, side ? bx + bw - 3 : 16, body + 5, 3, 2)
  }
  if (s.wear === 'hoodie') {
    if (back) box(s.coat[1], 11, body, 10, 5)
    else {
      box(s.coat[1], side ? bx + 3 : 12, body + 6, side ? 6 : 8, 3)
      for (const x of side ? [bx + 7] : [13, 18]) box(s.neon, x, body + 1, 1, 3)
    }
  }
  if (s.wear === 'suit' && !back) {
    box('#f4f1fb', side ? bx + bw - 3 : 14, body, side ? 3 : 4, 5)
    box(s.coat[1], side ? bx + bw - 4 : 13, body, 1, 6)
    if (!side) box(s.coat[1], 18, body, 1, 6)
    box(s.neon, side ? bx + 4 : 11, body + 3, 1, 1)
  }
  if (s.wear === 'puffer') for (const y of [2, 5, 8]) box(s.coat[1], bx, body + y, bw, 1)
  if (s.back === 'bag' && !back && !side) for (const x of [11, 20]) box(s.pants[1], x, body, 1, 7) // 背帶
  if (s.neck === 'tie' && !back) box(s.neon, side ? bx + bw - 2 : 15, body, 2, 7)
  if (s.neck === 'chain' && !back) {
    box(s.neon, side ? bx + bw - 4 : 12, body + 1, side ? 4 : 8, 1)
    box(s.neon, side ? bx + bw - 2 : 15, body + 2, 2, 2)
  }
  if (side) arm(0, 14 + lean)
  else {
    arm(0, 7)
    arm(1, 22)
  }
  if (back) behind()

  // ---- 頭：偏大，像掌機遊戲的角色 ----
  const hx = 8 + lean
  box(s.skin[1], hx + 4, body - 2, 8, 2)
  box(s.skin[0], hx, top + 2, 16, 12)
  box(s.skin[0], hx + 1, top + 1, 14, 14)
  box(s.skin[1], hx + 1, top + 14, 14, 1)
  if (side) box(s.skin[1], hx, top + 9, 2, 5)
  if (!back) {
    const eyes = side ? [hx + 11] : [hx + 3, hx + 11]
    eyes.forEach((x, i) => {
      const y = top + 8
      if (p.blink || (s.eyes === 'wink' && i === eyes.length - 1)) return box(LINE, x, y + 2, 2, 1)
      if (s.eyes === 'happy') {
        box(s.eye, x, y + 1, 2, 1)
        box(s.eye, x - 1, y + 2, 1, 1)
        return box(s.eye, x + 2, y + 2, 1, 1)
      }
      if (s.eyes === 'sleepy') {
        box(LINE, x - 1, y + 1, 4, 1)
        return box(s.eye, x, y + 2, 2, 2)
      }
      box(s.eye, x, y, 2, 4)
      box('#ffffff', x, y, 1, 1)
      if (s.eyes === 'lash') box(LINE, side || i ? x + 2 : x - 1, y - 1, 1, 2)
      if (s.eyes === 'sharp') {
        box(LINE, x, y, 2, 1)
        box(LINE, side || i ? x + 2 : x - 1, y - 1, 1, 1)
      }
    })
    box('#f29a8c', side ? hx + 9 : hx + 1, top + 12, 2, 1)
    if (!side) box('#f29a8c', hx + 13, top + 12, 2, 1)
    const mx = side ? hx + 13 : hx + 7
    const red = '#8f3344'
    if (s.mouth === 'beard') {
      box(s.hair[1], side ? hx + 9 : hx + 3, top + 13, side ? 7 : 10, 2)
      box(s.hair[1], side ? hx + 11 : hx + 5, top + 12, side ? 5 : 6, 1)
    }
    if (up || s.mouth === 'open') box(red, mx, top + 12, 2, 2)
    else if (s.mouth === 'smile') {
      box(red, mx, top + 13, 2, 1)
      box(red, mx - 1, top + 12, 1, 1)
      if (!side) box(red, mx + 2, top + 12, 1, 1)
    } else if (s.mouth === 'cat') {
      for (const x of side ? [mx - 1, mx + 1] : [mx - 1, mx + 2]) box(red, x, top + 13, 1, 1)
      box(red, mx, top + 12, side ? 1 : 2, 1)
    } else if (s.mouth === 'flat') box(red, mx, top + 13, 2, 1)
  }

  // ---- 頭髮 ----
  const [light, dark] = s.hair
  const hair = s.cut !== 'bald' && s.cut !== 'mohawk'
  if (hair) {
    box(light, hx + 1, top - 1, 14, 5)
    box(light, hx, top + 1, 16, 4)
    box(light, hx + 3, top - 2, 10, 2)
    box(dark, hx + 1, top + 4, 14, 1)
    if (back) {
      box(light, hx, top + 2, 16, 10)
      box(dark, hx + 1, top + 11, 14, 2)
      box(dark, hx + 7, top + 3, 1, 8)
    } else if (side) {
      box(light, hx - 1, top + 2, 6, 9)
      box(dark, hx - 1, top + 9, 5, 3)
      box(light, hx + 5, top + 4, 8, 2)
    } else {
      box(light, hx, top + 3, 2, 7)
      box(light, hx + 14, top + 3, 2, 7)
      box(light, hx + 2, top + 4, 5, 3)
      box(light, hx + 9, top + 4, 3, 2)
    }
  }
  switch (s.cut) {
    case 'long':
      if (side) box(light, hx - 2, top + 5, 5, 14)
      else for (const x of back ? [hx] : [hx - 1, hx + 14]) box(back ? light : dark, x, top + 6, back ? 16 : 3, 13)
      if (back) box(dark, hx + 1, top + 17, 14, 2)
      break
    case 'twin':
      for (const x of side ? [hx - 4] : [hx - 4, hx + 16]) {
        box(light, x, top + 4, 4, 10)
        box(dark, x + 1, top + 12, 2, 4)
        box(s.neon, x + (x < hx ? 3 : 0), top + 4, 1, 2)
      }
      break
    case 'spiky':
      for (const [x, y] of [[1, -4], [5, -5], [9, -4], [13, -3]]) box(light, hx + x, top + y, 2, 4)
      break
    case 'bun':
      box(light, hx + (side ? 1 : 5), top - 6, 6, 5)
      box(dark, hx + (side ? 1 : 5), top - 2, 6, 1)
      break
    case 'streak':
      box(s.neon, hx + (side ? 6 : 9), top - 1, 3, 6)
      break
    case 'bob':
      if (side) box(light, hx - 1, top + 5, 6, 10)
      else for (const x of back ? [hx - 1] : [hx - 1, hx + 14]) box(light, x, top + 4, back ? 18 : 3, 11)
      if (back || side) box(dark, hx - 1, top + 14, back ? 18 : 6, 1)
      break
    case 'pony': {
      const sway = action === 'run' ? 3 : action === 'walk' ? 1 : 0
      if (side) {
        box(s.neon, hx - 1, top, 2, 3)
        box(light, hx - 5 - sway, top, 5, 5)
        box(light, hx - 6 - sway, top + 4, 4, 9)
        box(dark, hx - 5 - sway, top + 12, 2, 3)
      } else {
        box(light, hx + 5, top - 5, 6, 4)
        box(s.neon, hx + 5, top - 2, 6, 1)
        if (back) {
          box(light, hx + 5, top - 1, 6, 14)
          box(dark, hx + 6, top + 12, 4, 4)
        }
      }
      break
    }
    case 'curly':
      for (const [x, y] of [[-2, 1], [0, -3], [4, -5], [9, -5], [13, -3], [15, 1]]) box(light, hx + x, top + y, 4, 4)
      for (const x of side ? [-2] : [-2, 15]) for (const y of [5, 9]) box(y === 5 ? light : dark, hx + x, top + y, 3, 4)
      for (const [x, y] of [[2, -2], [7, -3], [12, -1]]) box(dark, hx + x, top + y, 2, 1)
      break
    case 'mohawk':
      box(dark, hx + 1, top, 14, 3) // 兩側推短
      if (side) for (let i = 0; i < 5; i++) box(i % 2 ? s.neon : light, hx + i * 3, top - 5 - (i === 2 ? 1 : 0), 3, 5)
      else {
        box(light, hx + 6, top - 7, 4, 8)
        box(s.neon, hx + 7, top - 7, 2, 6)
        if (back) box(s.neon, hx + 7, top, 2, 11)
      }
      break
  }

  // ---- 配件 ----
  if (s.face === 'visor' && !back) {
    box(LINE, side ? hx + 7 : hx + 1, top + 7, side ? 9 : 14, 4)
    box(s.neon, side ? hx + 8 : hx + 2, top + 8, side ? 8 : 12, 2)
    box('#ffffff', side ? hx + 12 : hx + 4, top + 8, 2, 1)
  }
  if (s.face === 'glasses' && !back) {
    for (const x of side ? [hx + 9] : [hx + 1, hx + 9]) {
      box(s.neon, x, top + 7, 6, 1)
      box(s.neon, x, top + 12, 6, 1)
      box(s.neon, x, top + 7, 1, 6)
      box(s.neon, x + 5, top + 7, 1, 6)
    }
    box(s.neon, side ? hx + 3 : hx + 7, top + 9, side ? 6 : 2, 1)
  }
  if (s.face === 'patch' && !back) {
    box(LINE, hx, top + 6, 16, 1)
    box(LINE, side ? hx + 9 : hx + 10, top + 7, 5, 5)
    box(s.neon, side ? hx + 11 : hx + 12, top + 9, 1, 1)
  }
  if (s.face === 'mask' && !back) {
    box('#f4f1fb', side ? hx + 9 : hx + 3, top + 11, side ? 7 : 10, 3)
    box(s.neon, side ? hx + 12 : hx + 7, top + 12, 2, 1)
  }
  if (s.neck === 'scarf') {
    // 跑起來會飄
    box(s.neon, hx + 2, body - 1, 12, 2)
    const tail = action === 'run' ? 7 : action === 'walk' ? 4 : 2
    if (side) box(s.neon, hx + 2 - tail, body - (action === 'run' && n % 2 ? 1 : 0), tail, 2)
    else if (back) box(s.neon, hx + 9, body, 3, 6)
  }
  if (s.head === 'phones') {
    box(LINE, hx + 2, top - 3, 12, 1)
    for (const x of side ? [hx + 4] : [hx - 1, hx + 15]) {
      box(LINE, x, top + 6, side ? 4 : 2, 5)
      box(s.neon, x + (side ? 1 : 0), top + 7, 2, 3)
    }
  }
  if (s.head === 'cap') {
    box(s.coat[0], hx, top - 1, 16, 5)
    box(s.coat[0], hx + 2, top - 3, 12, 2)
    box(s.coat[1], hx, top + 3, 16, 1)
    if (side) box(s.neon, hx + 13, top + 3, 7, 2)
    else if (back) box(s.neon, hx + 5, top + 2, 6, 1)
    else {
      box(s.neon, hx + 1, top + 4, 14, 2)
      box(s.neon, hx + 7, top - 1, 2, 2)
    }
  }
  if (s.head === 'beanie') {
    box(s.coat[0], hx, top, 16, 4)
    box(s.coat[0], hx + 2, top - 3, 12, 3)
    box(s.neon, hx - 1, top + 3, 18, 2)
    box('#f4f1fb', hx + 6, top - 6, 4, 3)
  }
  if (s.head === 'ears')
    for (const x of side ? [hx + 5] : [hx, hx + 11]) {
      box(hair ? light : LINE, x, top - 3, 5, 3)
      box(hair ? light : LINE, x + 1, top - 5, 3, 2)
      if (!back) box(s.neon, x + 2, top - 3, 1, 2)
    }
  if (s.head === 'ribbon') {
    const x = side ? hx + 1 : hx + 9
    box(s.neon, x, top - 3, 3, 4)
    box(s.neon, x + 5, top - 3, 3, 4)
    box('#ffffff', x + 3, top - 2, 2, 2)
  }
  if (s.head === 'halo') {
    const y = top - 7 + (n % 2)
    box(s.neon, hx + 3, y, 10, 1)
    box(s.neon, hx + 3, y + 2, 10, 1)
    box(s.neon, hx + 2, y + 1, 1, 1)
    box(s.neon, hx + 13, y + 1, 1, 1)
  }
}

/** 四周描一圈深色 */
function outline(c: Ctx) {
  const img = c.getImageData(0, 0, W, H)
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && img.data[(y * W + x) * 4 + 3] > 0
  c.fillStyle = LINE
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) if (!solid(x, y) && (solid(x + 1, y) || solid(x - 1, y) || solid(x, y + 1) || solid(x, y - 1))) c.fillRect(x, y, 1, 1)
}

void loadArt()

const cache = new Map<string, HTMLCanvasElement>()
const keys = new WeakMap<Doll, string>()
/** 長相一樣的人共用同一批圖 */
export function keyOf(doll: Doll) {
  // 圖檔讀好後代碼會變，畫面才會重畫
  let key = keys.get(doll)
  if (!key) keys.set(doll, (key = Object.entries(doll).sort().flat().join()))
  return artReady() ? `art|${key}` : key
}
/** 取一張圖；同一種長相的同一個動作只畫一次 */
function frame(doll: Doll, facing: Facing, action: Action, n: number) {
  const key = `${keyOf(doll)}|${facing}|${action}|${n}`
  let sheet = cache.get(key)
  if (!sheet) {
    if (cache.size > 3000) cache.clear()
    sheet = document.createElement('canvas')
    sheet.width = W
    sheet.height = H
    const c = sheet.getContext('2d', { willReadFrequently: true })!
    // 睡著的人固定用閉眼那一格，剛好在半空中時不能超過那個動作的格數
    const at = Math.min(n, FRAMES[action] - 1)
    if (artReady()) drawArt(c, doll, facing, action, at)
    else draw(c, styleOf(doll), facing, action, at)
    outline(c)
    cache.set(key, sheet)
  }
  return sheet
}

/** step＝走過的距離，now＝時間（毫秒） */
export function frameOf(action: Action, step: number, now: number) {
  const n = FRAMES[action]
  if (action === 'idle') {
    // 呼吸，偶爾眨眼
    const t = now % 3600
    return t > 3440 ? 3 : Math.floor(t / 430) % 2 ? 1 : 0
  }
  return Math.floor(step / (action === 'run' ? 17 : 13)) % n
}

/** 畫一個人，原點在腳底中央；flip＝朝左 */
export function drawSprite(c: Ctx, doll: Doll, facing: Facing, action: Action, n: number, flip: boolean) {
  c.save()
  c.imageSmoothingEnabled = false
  if (flip) c.scale(-1, 1)
  c.drawImage(frame(doll, facing, action, n), (-W / 2) * PX, -FOOT * PX, W * PX, H * PX)
  c.restore()
}
