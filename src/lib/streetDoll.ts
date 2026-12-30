/** 街道像素角色的紙娃娃：有哪些部件與顏色、沒編輯過的人長什麼樣子（0089）。怎麼畫在 streetSprites.ts */

const cuts = { short: '短髮', streak: '挑染', long: '長髮', bob: '鮑伯頭', twin: '雙馬尾', pony: '高馬尾', spiky: '刺蝟頭', bun: '丸子頭', curly: '捲髮', mohawk: '龐克頭', bald: '光頭' }
const eyes = { round: '圓眼', lash: '睫毛', sharp: '銳利', sleepy: '想睡', happy: '瞇瞇眼', wink: '眨眼' }
const mouths = { none: '沒有', smile: '微笑', cat: '貓嘴', open: '張嘴', flat: '平淡', beard: '鬍子' }
const wears = { belt: '發光夾克', coat: '長外套', vest: '背心', print: '印花上衣', hoodie: '連帽衣', suit: '西裝', puffer: '羽絨外套', tee: '短袖' }
const bottoms = { pants: '長褲', shorts: '短褲', skirt: '裙子' }
const heads = { none: '沒有', phones: '耳機', cap: '棒球帽', beanie: '毛帽', ears: '貓耳', ribbon: '蝴蝶結', halo: '光環' }
const faces = { none: '沒有', visor: '發光面鏡', mask: '口罩', glasses: '眼鏡', patch: '眼罩' }
const necks = { none: '沒有', scarf: '圍巾', tie: '領帶', chain: '項鍊' }
const backs = { none: '沒有', bag: '背包', cape: '披風', wings: '光之翼', sword: '光劍' }

export const parts = { cut: cuts, eyes, mouth: mouths, wear: wears, bottom: bottoms, head: heads, face: faces, neck: necks, back: backs }
export type Part = keyof typeof parts
export const PARTS = Object.keys(parts) as Part[]

type Pair = readonly [string, string]
/** 每種顏色由亮到暗；也可以自己選別的顏色 */
const skins: readonly Pair[] = [['#ffe0c2', '#eab48e'], ['#f7cfa6', '#d99a70'], ['#e3ae7f', '#b97c54'], ['#b97f56', '#8a5739']]
const hairs: readonly Pair[] = [
  ['#3a3350', '#221c36'], ['#6b4433', '#452a22'], ['#e8b04a', '#b57a2c'], ['#c94f7c', '#8f2f5c'],
  ['#4fc3d9', '#2b87a6'], ['#8f6bff', '#5f3fd0'], ['#e8e6f5', '#a9a5cc'], ['#e0603c', '#a33a28'], ['#5fc48a', '#35875f'],
]
const coats: readonly Pair[] = [
  ['#7a6bff', '#5142c4'], ['#4aa8f0', '#2a72b8'], ['#34b884', '#1f7d5c'], ['#f0a43a', '#b8701f'],
  ['#ee6a5c', '#b03c3c'], ['#e36fc0', '#a34088'], ['#3fc6c0', '#238682'], ['#565a78', '#363a54'], ['#e9e4f2', '#aaa4c4'],
]
const pants: readonly Pair[] = [['#3b3f5c', '#282b42'], ['#54405c', '#392a42'], ['#35505c', '#223840'], ['#5c4a3b', '#40322a']]
const neons = ['#59e8ff', '#ff4fa3', '#ffe45c', '#7dff9a', '#ff9d3c', '#c08bff']
export const INK = '#1c1430'

const lights = (list: readonly Pair[]) => list.map((p) => p[0])
export const palettes = {
  skin: [...lights(skins), '#7d4f36', '#a9d6c4', '#b9b2e6'],
  hair: lights(hairs),
  eye: [INK, '#2f6fd0', '#2f9a62', '#b0482f', '#8a4fe0', '#e0418a'],
  coat: [...lights(coats), '#2b2740'],
  pants: [...lights(pants), '#6f7aa8', '#c9c3dc'],
  neon: neons,
}
export type Hue = keyof typeof palettes
export const HUES = Object.keys(palettes) as Hue[]

export type Doll = Record<Hue | Part, string>

const darks = new Map([...skins, ...hairs, ...coats, ...pants].map(([a, b]) => [a, b]))
/** 同一個顏色的陰影 */
export function darker(color: string) {
  const known = darks.get(color)
  if (known) return known
  const part = (i: number, k: number) => Math.round(parseInt(color.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')
  return `#${part(1, 0.66)}${part(3, 0.62)}${part(5, 0.72)}`
}

const pick = <T,>(list: readonly T[], n: number) => list[n % list.length]
const starters = new Map<string, Doll>()
/** 沒編輯過的人：依照 id 決定長相，每次看到都一樣 */
export function starter(id: string): Doll {
  const old = starters.get(id)
  if (old) return old
  // FNV：id 差一點點，長相就差很多
  let h = 2166136261
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0
  const next = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0
    return (h ^ (h >>> 13)) >>> 0
  }
  const colors = { skin: pick(skins, next())[0], hair: pick(hairs, next())[0], coat: pick(coats, next())[0], pants: pick(pants, next())[0], neon: pick(neons, next()), eye: INK }
  const cut = pick(['short', 'long', 'twin', 'spiky', 'bun', 'streak'], next())
  const wear = pick(['belt', 'coat', 'vest', 'print'], next())
  const gear = next() % 5
  const doll: Doll = {
    ...colors, cut, wear, eyes: 'round', mouth: 'none', bottom: 'pants',
    face: gear === 0 ? 'visor' : gear === 4 ? 'mask' : 'none', head: gear === 1 ? 'phones' : 'none', neck: gear === 2 ? 'scarf' : 'none', back: gear === 3 ? 'bag' : 'none',
  }
  starters.set(id, doll)
  return doll
}

/** 資料庫來的內容：缺少或不認得的部分用原本的長相補上 */
export function readDoll(raw: unknown, id: string): Doll {
  const from = (raw ?? {}) as Partial<Record<string, unknown>>
  const doll = { ...starter(id) }
  for (const k of HUES) if (typeof from[k] === 'string' && /^#[0-9a-f]{6}$/.test(from[k])) doll[k] = from[k]
  for (const k of PARTS) if (typeof from[k] === 'string' && Object.hasOwn(parts[k], from[k])) doll[k] = from[k]
  return doll
}

/** 隨機搭配；配件大約一半的機率不戴，才不會每次都全身掛滿 */
export function shuffled(): Doll {
  const any = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]
  const doll = {} as Doll
  for (const k of HUES) doll[k] = any(palettes[k])
  for (const k of PARTS) {
    const codes = Object.keys(parts[k])
    doll[k] = codes[0] === 'none' && Math.random() < 0.5 ? 'none' : any(codes)
  }
  return doll
}
