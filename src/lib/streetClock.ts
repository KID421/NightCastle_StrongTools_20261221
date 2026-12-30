/** 夜城街道的日夜：照臺灣現在的時間（不管人在哪個時區），日出日落也跟著季節變 */

export interface Sky {
  /** 0＝白天，1＝深夜；霓虹燈有多亮 */
  night: number
  haze: string
  /** 天光（上、下）與強度 */
  skyLight: string
  groundLight: string
  ambient: number
  /** 太陽或月亮 */
  sun: string
  power: number
  /** 光從哪裡來 */
  from: [number, number, number]
  /** 影子每高 1 單位往東、往南多少，以及多深 */
  cast: { x: number; z: number; alpha: number }
  /** 立牌（角色、香腸老闆）乘上的顏色 */
  tint: string
  /** 畫面左上灑下來的光、四周的暗角 */
  beam: string
  beamAlpha: number
  edge: string
}

const DAY = 86_400_000
/** 臺灣現在幾點（小時，含小數）與一年中的第幾天 */
export function taiwanTime(now = Date.now()) {
  const t = now + 8 * 3_600_000
  const year = new Date(t).getUTCFullYear()
  return { hour: (t % DAY) / 3_600_000, day: Math.floor((t - Date.UTC(year, 0, 1)) / DAY) }
}
/** 臺北的白天多長：冬至約 10.6 小時、夏至約 13.7 小時 */
export function daylight(day: number) {
  const long = 12.15 - 1.55 * Math.cos((2 * Math.PI * (day + 10)) / 365)
  return { rise: 12 - long / 2, set: 12 + long / 2 }
}

type Look = Pick<Sky, 'haze' | 'skyLight' | 'groundLight' | 'ambient' | 'sun' | 'power' | 'tint' | 'beam' | 'beamAlpha' | 'edge'>
/** 依太陽高度（-1 半夜、0 日出日落、1 正午）；清晨和傍晚的顏色不一樣 */
const looks: { at: number; dawn: Look; dusk?: Look }[] = [
  { at: -0.32, dawn: { haze: '#1b1540', skyLight: '#8d87ff', groundLight: '#54305f', ambient: 1.5, sun: '#9db4ff', power: 1.25, tint: '#c9c4f4', beam: '96, 88, 255', beamAlpha: 0.16, edge: '10, 6, 34' } },
  {
    at: -0.08,
    dawn: { haze: '#454a86', skyLight: '#a9b0ff', groundLight: '#5b4a78', ambient: 1.7, sun: '#c3b8ff', power: 1.3, tint: '#d8d4f6', beam: '130, 150, 255', beamAlpha: 0.2, edge: '22, 16, 52' },
    dusk: { haze: '#6a2f78', skyLight: '#c99bff', groundLight: '#6d3a5c', ambient: 1.7, sun: '#ff9ac0', power: 1.3, tint: '#ecd0ee', beam: '255, 90, 190', beamAlpha: 0.22, edge: '34, 10, 48' },
  },
  {
    at: 0.12,
    dawn: { haze: '#e0a9b4', skyLight: '#ffe0dc', groundLight: '#7d7490', ambient: 1.75, sun: '#ffcf9c', power: 2.7, tint: '#fff0e4', beam: '255, 205, 170', beamAlpha: 0.4, edge: '60, 34, 70' },
    dusk: { haze: '#e2826e', skyLight: '#ffc7b4', groundLight: '#7d5f86', ambient: 1.7, sun: '#ffa660', power: 2.8, tint: '#ffe6d2', beam: '255, 150, 90', beamAlpha: 0.42, edge: '66, 22, 60' },
  },
  { at: 0.5, dawn: { haze: '#b4cfd8', skyLight: '#eaf6ff', groundLight: '#8a8a94', ambient: 1.9, sun: '#fff0d6', power: 3.3, tint: '#fffaf2', beam: '225, 245, 255', beamAlpha: 0.26, edge: '26, 40, 66' } },
]

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const mix = (a: string, b: string, t: number) => `#${rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('')}`
const list = (a: string, b: string, t: number) => {
  const q = b.split(',').map(Number)
  return a.split(',').map((v, i) => Math.round(Number(v) + (q[i] - Number(v)) * t)).join(', ')
}

/** 現在的天色 */
export function skyAt(now = Date.now()): Sky {
  const { hour, day } = taiwanTime(now)
  const { rise, set } = daylight(day)
  const up = hour >= rise && hour <= set
  const along = up ? (hour - rise) / (set - rise) : ((hour - set + 24) % 24) / (24 - set + rise)
  const high = Math.sin(along * Math.PI) * (up ? 1 : -1)
  const evening = hour >= 12
  const pick = (i: number) => (evening && looks[i].dusk) || looks[i].dawn
  let i = 0
  while (i < looks.length - 2 && high > looks[i + 1].at) i++
  const t = Math.min(1, Math.max(0, (high - looks[i].at) / (looks[i + 1].at - looks[i].at)))
  const [a, b] = [pick(i), pick(i + 1)]
  const num = (k: 'ambient' | 'power' | 'beamAlpha') => a[k] + (b[k] - a[k]) * t
  // 太陽由東往西；影子最長限制在身高左右，才不會拖過整條街
  const side = Math.cos(along * Math.PI)
  const tall = 0.62 + 0.55 * Math.abs(high)
  const len = Math.min(1.05, 0.45 + 0.6 * (1 - Math.abs(high)))
  return {
    night: Math.min(1, Math.max(0, (0.3 - high) / 0.5)),
    haze: mix(a.haze, b.haze, t),
    skyLight: mix(a.skyLight, b.skyLight, t),
    groundLight: mix(a.groundLight, b.groundLight, t),
    ambient: num('ambient'),
    sun: mix(a.sun, b.sun, t),
    power: num('power'),
    from: [side * 680, tall * 760, 260],
    cast: { x: -side * len, z: -0.42, alpha: up ? 0.34 + 0.16 * Math.min(1, high * 2) : 0.4 },
    tint: mix(a.tint, b.tint, t),
    beam: list(a.beam, b.beam, t),
    beamAlpha: num('beamAlpha'),
    edge: list(a.edge, b.edge, t),
  }
}

/** 大樓裡面開著燈，不受外面影響 */
export const INDOOR: Sky = {
  night: 0.55,
  haze: '#2a2350', skyLight: '#ffeedd', groundLight: '#7d7490', ambient: 2.3, sun: '#ffe2bd', power: 3.1,
  from: [-650, 600, 215], cast: { x: 0.62, z: -0.5, alpha: 0.5 }, tint: '#fff4e2', beam: '255, 228, 190', beamAlpha: 0.24, edge: '30, 18, 54',
}

/** 給畫面上的小時鐘用 */
export function clockText(now = Date.now()) {
  const { hour, day } = taiwanTime(now)
  const { rise, set } = daylight(day)
  const icon = Math.abs(hour - rise) < 0.7 ? '🌅' : Math.abs(hour - set) < 0.7 ? '🌇' : hour > rise && hour < set ? '☀️' : '🌙'
  const h = Math.floor(hour)
  return `${icon} ${String(h).padStart(2, '0')}:${String(Math.floor((hour - h) * 60)).padStart(2, '0')}`
}
