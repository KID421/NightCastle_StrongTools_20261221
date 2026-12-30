/**
 * 像素角色的圖檔（src/assets/street-doll）：每個部件一張，16 格動作 × 3 個方向，用固定的代表色畫。
 * 這裡負責讀圖、換成玩家選的顏色、依順序疊起來；換掉同名的檔案就會換造型，不用改程式。
 */
import { darker, INK, type Doll, type Hue } from './streetDoll'
import type { Action, Facing } from './streetSprites'

const W = 32
const H = 44
const COLS = 16
const ROWS: Facing[] = ['down', 'side', 'up']
/** 每個動作從第幾格開始 */
const START: Record<Action, number> = { idle: 0, walk: 4, run: 8, jump: 14, fall: 15 }

/** 會換的顏色：亮、中、暗 */
const KEYS: Record<Hue, readonly [string, string, string]> = {
  skin: ['#ffebd7', '#ffe0c2', '#eab48e'],
  hair: ['#b69fff', '#8f6bff', '#5f3fd0'],
  coat: ['#89c6f5', '#4aa8f0', '#2a72b8'],
  pants: ['#808295', '#3b3f5c', '#282b42'],
  neon: ['#93f0ff', '#59e8ff', '#3b90b8'],
  eye: ['#78a1e0', '#2f6fd0', '#1f4596'],
}
const HUES = Object.keys(KEYS) as Hue[]
/** 不會換的顏色：墨色、白、布白、布白陰影、金屬、腮紅、嘴巴 */
const FIXED = [INK, '#ffffff', '#f4f1fb', '#cfc9e2', '#8b8fa8', '#f29a8c', '#8f3344']

type Rgb = [number, number, number]
const rgb = (c: string): Rgb => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]
const known = [...HUES.flatMap((h) => KEYS[h]), ...FIXED].map(rgb)

/** 檔名（例如 cut/short）→ 每個像素是第幾個顏色，0＝透明 */
let sheets: Map<string, Uint8Array> | null = null
export const artReady = () => sheets !== null

const urls = import.meta.glob<string>('../assets/street-doll/*/*.png', { eager: true, query: '?url', import: 'default' })

async function read(url: string) {
  const img = new Image()
  img.src = url
  await img.decode()
  const [w, h] = [W * COLS, H * ROWS.length]
  if (img.width !== w || img.height !== h) throw new Error('尺寸不對')
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  c.drawImage(img, 0, 0)
  const { data } = c.getImageData(0, 0, w, h)
  const out = new Uint8Array(w * h)
  for (let i = 0; i < out.length; i++) {
    if (data[i * 4 + 3] < 128) continue
    // 有些瀏覽器為了防追蹤會讓讀到的顏色差一點點，所以找最接近的；差太多就是讀不到真正的圖
    let best = Infinity
    known.forEach(([r, g, b], k) => {
      const d = Math.abs(data[i * 4] - r) + Math.abs(data[i * 4 + 1] - g) + Math.abs(data[i * 4 + 2] - b)
      if (d < best) [best, out[i]] = [d, k + 1]
    })
    if (best > 9) throw new Error('顏色不對')
  }
  return out
}

/** 讀好全部的圖；任何一張讀不到就維持程式畫的樣子，不會混成兩種 */
export async function loadArt() {
  try {
    sheets = new Map(await Promise.all(Object.entries(urls).map(async ([path, url]) => [path.split('/').slice(-2).join('/').replace('.png', ''), await read(url)] as const)))
  } catch (e) {
    console.warn('像素角色的圖檔讀取失敗，改用程式畫的角色', e)
  }
}

/** 由後往前的圖層；沒有的檔案會跳過 */
function layers(d: Doll, facing: Facing) {
  const back = `back/${d.back}`
  const up = facing === 'up'
  return [
    ...(up ? [] : [back]), `cut/${d.cut}_back`, `wear/${d.wear}_far`, `bottom/${d.bottom}`, `wear/${d.wear}`, `back/${d.back}_strap`, `neck/${d.neck}`, `wear/${d.wear}_arm`,
    ...(up ? [back] : []), 'base/head', `eyes/${d.eyes}`, `mouth/${d.mouth}`, `cut/${d.cut}`, `face/${d.face}`, `neck/${d.neck}_top`, `head/${d.head}`,
  ]
}

const lighter = ([r, g, b]: Rgb) => [r, g, b].map((v) => Math.round(v + (255 - v) * 0.35)) as Rgb

/** 畫一格（還沒描外框） */
export function drawArt(c: CanvasRenderingContext2D, doll: Doll, facing: Facing, action: Action, n: number) {
  const colors = [...HUES.flatMap((h) => [lighter(rgb(doll[h])), rgb(doll[h]), rgb(darker(doll[h]))]), ...FIXED.map(rgb)]
  const img = c.createImageData(W, H)
  const from = ROWS.indexOf(facing) * H * W * COLS + (START[action] + n) * W
  const bare = doll.cut === 'bald' || doll.cut === 'mohawk'
  const hair = HUES.indexOf('hair') * 3
  for (const name of layers(doll, facing)) {
    const sheet = sheets?.get(name)
    if (!sheet) continue
    // 沒有頭髮時，貓耳用墨色
    const inked = bare && name === 'head/ears'
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const k = sheet[from + y * W * COLS + x] - 1
        if (k < 0) continue
        img.data.set(inked && k >= hair && k < hair + 3 ? rgb(INK) : colors[k], (y * W + x) * 4)
        img.data[(y * W + x) * 4 + 3] = 255
      }
  }
  c.putImageData(img, 0, 0)
}
