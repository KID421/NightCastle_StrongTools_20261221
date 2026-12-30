/** 街上的像素角色：依成員 id 決定長相，動作有待機、走路、跑步、跳躍。全部用程式一格一格畫，沒有外部素材 */

type Ctx = CanvasRenderingContext2D
export type Facing = 'down' | 'up' | 'side'
export type Action = 'idle' | 'walk' | 'run' | 'jump' | 'fall'

/** 一張圖幾格寬、幾格高，腳底在第幾格；PX＝一格在街上多大 */
const W = 32
const H = 40
const FOOT = 37
export const PX = 2
/** 頭的中心（離腳底多高）與半徑，帽子和角用；整個人多高 */
export const HEAD = { y: -47, r: 15 }
export const TALL = 68

/** 每個動作幾張圖、一張停多久（毫秒）；走路和跑步依走過的距離換圖 */
const FRAMES: Record<Action, number> = { idle: 4, walk: 4, run: 6, jump: 1, fall: 1 }

const pick = <T,>(list: readonly T[], n: number) => list[n % list.length]
/** 每種顏色由亮到暗 */
const skins = [['#ffe0c2', '#eab48e'], ['#f7cfa6', '#d99a70'], ['#e3ae7f', '#b97c54'], ['#b97f56', '#8a5739']] as const
const hairs = [
  ['#3a3350', '#221c36'], ['#6b4433', '#452a22'], ['#e8b04a', '#b57a2c'], ['#c94f7c', '#8f2f5c'],
  ['#4fc3d9', '#2b87a6'], ['#8f6bff', '#5f3fd0'], ['#e8e6f5', '#a9a5cc'], ['#e0603c', '#a33a28'], ['#5fc48a', '#35875f'],
] as const
const coats = [
  ['#7a6bff', '#5142c4'], ['#4aa8f0', '#2a72b8'], ['#34b884', '#1f7d5c'], ['#f0a43a', '#b8701f'],
  ['#ee6a5c', '#b03c3c'], ['#e36fc0', '#a34088'], ['#3fc6c0', '#238682'], ['#565a78', '#363a54'], ['#e9e4f2', '#aaa4c4'],
] as const
const neons = ['#59e8ff', '#ff4fa3', '#ffe45c', '#7dff9a', '#ff9d3c', '#c08bff'] as const
const pants = [['#3b3f5c', '#282b42'], ['#54405c', '#392a42'], ['#35505c', '#223840'], ['#5c4a3b', '#40322a']] as const
const LINE = '#1c1430'

interface Style {
  skin: readonly [string, string]
  hair: readonly [string, string]
  coat: readonly [string, string]
  pants: readonly [string, string]
  neon: string
  /** 髮型、衣服、配件 */
  cut: number
  wear: number
  gear: number
}

function styleOf(id: string): Style {
  // FNV：id 差一點點，長相就差很多
  let h = 2166136261
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0
  const next = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0
    return (h ^ (h >>> 13)) >>> 0
  }
  return {
    skin: pick(skins, next()), hair: pick(hairs, next()), coat: pick(coats, next()), pants: pick(pants, next()), neon: pick(neons, next()),
    cut: next() % 6, wear: next() % 4, gear: next() % 5,
  }
}
/** 小地圖上的顏色 */
export const colorOf = (id: string) => styleOf(id).coat[0]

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
    const color = s.pants[side && i === 1 ? 1 : 0]
    const foot = FOOT - 3 - lift
    box(color, x + Math.trunc(swing / 2), y, 4, Math.max(2, foot - y))
    box(color, x + swing, foot - 2, 4, 2)
    box(LINE, x + swing, foot, side ? 5 : 4, 3)
    box(s.neon, x + swing, foot + 2, side ? 5 : 4, 1)
  }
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
    box(shade, x + swing, body + 4 - raise, 3, 3)
    box(s.skin[side && i === 1 ? 1 : 0], x + swing, body + 7 - raise, 3, 2)
  }
  if (side) arm(1, 14 + lean)

  // ---- 身體 ----
  const bx = side ? 11 + (lean >> 1) : 10
  const bw = side ? 10 : 12
  const long = s.wear === 1 ? 12 : 10
  box(s.coat[0], bx, body, bw, long)
  box(s.coat[1], side ? bx : bx + bw - 3, body, 3, long)
  box(s.coat[1], bx, body + long - 1, bw, 1)
  if (s.wear === 0) box(s.neon, bx, body + 6, bw, 1) // 發光腰線
  if (s.wear === 1 && !back) box(LINE, side ? bx + bw - 2 : 15, body, 1, long) // 長外套
  if (s.wear === 2) {
    // 背心：露出白色內搭
    if (!back) box('#f4f1fb', side ? bx + bw - 4 : 14, body, 4, 7)
    box(s.neon, bx, body, 1, 8)
    if (!side) box(s.neon, bx + bw - 1, body, 1, 8)
  }
  if (s.wear === 3 && !back) {
    box(s.neon, side ? bx + bw - 4 : 13, body + 3, 3, 3)
    box(s.neon, side ? bx + bw - 3 : 16, body + 5, 3, 2)
  }
  if (back || side) if (s.gear === 3) {
    // 背包
    const px = side ? bx - 4 : 11
    box(s.pants[1], px, body + 1, side ? 4 : 10, 8)
    box(s.neon, px + 1, body + 3, side ? 2 : 8, 1)
  }
  if (side) arm(0, 14 + lean)
  else {
    arm(0, 7)
    arm(1, 22)
  }

  // ---- 頭：偏大，像掌機遊戲的角色 ----
  const hx = 8 + lean
  box(s.skin[1], hx + 4, body - 2, 8, 2)
  box(s.skin[0], hx, top + 2, 16, 12)
  box(s.skin[0], hx + 1, top + 1, 14, 14)
  box(s.skin[1], hx + 1, top + 14, 14, 1)
  if (side) box(s.skin[1], hx, top + 9, 2, 5)
  if (!back) {
    const eyes = side ? [hx + 11] : [hx + 3, hx + 11]
    for (const x of eyes) {
      if (p.blink) box(LINE, x, top + 10, 2, 1)
      else {
        box(LINE, x, top + 8, 2, 4)
        box('#ffffff', x, top + 8, 1, 1)
      }
    }
    box('#f29a8c', side ? hx + 9 : hx + 1, top + 12, 2, 1)
    if (!side) box('#f29a8c', hx + 13, top + 12, 2, 1)
    if (up) box('#8f3344', side ? hx + 13 : hx + 7, top + 12, 2, 2)
  }

  // ---- 頭髮 ----
  const [light, dark] = s.hair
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
  switch (s.cut) {
    case 1: // 長髮
      if (side) box(light, hx - 2, top + 5, 5, 14)
      else for (const x of back ? [hx] : [hx - 1, hx + 14]) box(back ? light : dark, x, top + 6, back ? 16 : 3, 13)
      if (back) box(dark, hx + 1, top + 17, 14, 2)
      break
    case 2: // 雙馬尾
      for (const x of side ? [hx - 4] : [hx - 4, hx + 16]) {
        box(light, x, top + 4, 4, 10)
        box(dark, x + 1, top + 12, 2, 4)
        box(s.neon, x + (x < hx ? 3 : 0), top + 4, 1, 2)
      }
      break
    case 3: // 刺刺的
      for (const [x, y] of [[1, -4], [5, -5], [9, -4], [13, -3]]) box(light, hx + x, top + y, 2, 4)
      break
    case 4: // 丸子頭
      box(light, hx + (side ? 1 : 5), top - 6, 6, 5)
      box(dark, hx + (side ? 1 : 5), top - 2, 6, 1)
      break
    case 5: // 一撮挑染
      box(s.neon, hx + (side ? 6 : 9), top - 1, 3, 6)
      break
  }

  // ---- 配件 ----
  if (s.gear === 0 && !back) {
    // 發光面鏡
    box(LINE, side ? hx + 7 : hx + 1, top + 7, side ? 9 : 14, 4)
    box(s.neon, side ? hx + 8 : hx + 2, top + 8, side ? 8 : 12, 2)
    box('#ffffff', side ? hx + 12 : hx + 4, top + 8, 2, 1)
  }
  if (s.gear === 1) {
    // 耳機
    box(LINE, hx + 2, top - 3, 12, 1)
    for (const x of side ? [hx + 4] : [hx - 1, hx + 15]) {
      box(LINE, x, top + 6, side ? 4 : 2, 5)
      box(s.neon, x + (side ? 1 : 0), top + 7, side ? 2 : 2, 3)
    }
  }
  if (s.gear === 2) {
    // 圍巾，跑起來會飄
    box(s.neon, hx + 2, body - 1, 12, 2)
    const tail = action === 'run' ? 7 : action === 'walk' ? 4 : 2
    if (side) box(s.neon, hx + 2 - tail, body - (action === 'run' && n % 2 ? 1 : 0), tail, 2)
    else if (back) box(s.neon, hx + 9, body, 3, 6)
  }
  if (s.gear === 4 && !back) {
    // 口罩
    box('#f4f1fb', side ? hx + 9 : hx + 3, top + 11, side ? 7 : 10, 3)
    box(s.neon, side ? hx + 12 : hx + 7, top + 12, 2, 1)
  }

  // 四周描一圈深色
  const img = c.getImageData(0, 0, W, H)
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && img.data[(y * W + x) * 4 + 3] > 0
  c.fillStyle = LINE
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) if (!solid(x, y) && (solid(x + 1, y) || solid(x - 1, y) || solid(x, y + 1) || solid(x, y - 1))) c.fillRect(x, y, 1, 1)
}

const cache = new Map<string, HTMLCanvasElement>()
/** 取一張圖；同一個人的同一個動作只畫一次 */
function frame(id: string, facing: Facing, action: Action, n: number) {
  const key = `${id}|${facing}|${action}|${n}`
  let sheet = cache.get(key)
  if (!sheet) {
    if (cache.size > 3000) cache.clear()
    sheet = document.createElement('canvas')
    sheet.width = W
    sheet.height = H
    draw(sheet.getContext('2d', { willReadFrequently: true })!, styleOf(id), facing, action, n)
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
export function drawSprite(c: Ctx, id: string, facing: Facing, action: Action, n: number, flip: boolean) {
  c.save()
  c.imageSmoothingEnabled = false
  if (flip) c.scale(-1, 1)
  c.drawImage(frame(id, facing, action, n), (-W / 2) * PX, -FOOT * PX, W * PX, H * PX)
  c.restore()
}
