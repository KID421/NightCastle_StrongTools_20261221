/** Discord 頻道的佈告欄放在哪裡（不含繪圖）：進城後的佈告欄大道分成四區，加上個人大樓。招牌與頻道名稱都來自資料庫（0061、0065） */

export type Yard = 'plaza' | 'harbor' | 'park' | 'guild'
export type HomeKey = 'maomao' | 'tower'
/** 開發大樓（tower）的內容不是頻道，所以不能放佈告欄 */
export type Zone = Yard | Exclude<HomeKey, 'tower'>

export interface ZoneSpot {
  id: string
  zone: Zone
  zone_name: string
  emoji: string
  name: string
}

/** 每區的中心與可以放佈告欄的位置；位置依序使用：先放街北三座，再放河邊三座 */
const NORTH = -92
const SOUTH = 262
const area = (x: number, color: string) => ({
  x,
  z: 8,
  color,
  slots: [[x, NORTH], [x - 120, NORTH], [x + 120, NORTH], [x, SOUTH], [x - 120, SOUTH], [x + 120, SOUTH]] as [number, number][],
})
export const zones: Record<Yard, { x: number; z: number; color: string; slots: [number, number][] }> = {
  plaza: area(1180, '#59e8ff'),
  harbor: area(1700, '#ffb347'),
  park: area(2560, '#ff6fb5'),
  guild: area(3060, '#b08bff'),
}
export const ZONE_KEYS = Object.keys(zones) as Yard[]

/**
 * 個人大樓。要幫別人蓋一棟時：HomeKey 與這裡各加一筆、streetHomes.ts 加外觀、streetSpots.ts 的 zoneNames 加名稱，資料庫不用改。
 * 第一個位置是大門（介紹整棟大樓，不立佈告欄），其他是門口兩側的佈告欄
 */
export interface Home {
  x: number
  /** 正面（朝南）的位置 */
  z: number
  w: number
  d: number
  h: number
  /** 資料庫還沒有內容時的招牌 */
  label: string
  color: string
  /** 小地圖上的圖示 */
  icon: string
  slots: [number, number][]
  /** 走到前面時鏡頭抬多高、拉多遠 */
  view: { lift: number; zoom: number }
  /** 在大樓後面多遠以內會被擋住，要收起樓上 */
  behind: number
  /** 門口可以互動的動物，種類在 streetDecorInfo.ts */
  pets: { id: string; code: string; label: string; x: number; z: number }[]
}
export const homes: Record<HomeKey, Home> = {
  maomao: {
    x: 2130, z: -132, w: 250, d: 165, h: 250, label: '貓貓大樓', color: '#bfeaff', icon: '🐧',
    slots: [[2130, -132], [2042, -106], [2218, -106]],
    view: { lift: 74, zoom: 1 },
    behind: 260,
    pets: [
      { id: 'home-maomao-penguin', code: 'penguin', label: '企鵝管家', x: 2086, z: -80 },
      { id: 'home-maomao-kitty', code: 'kitty', label: '看門貓咪', x: 2174, z: -80 },
    ],
  },
  tower: {
    x: 4400, z: -132, w: 280, d: 260, h: 860, label: '夜城開發者大樓', color: '#7df3ff', icon: '🗼',
    slots: [],
    view: { lift: 400, zoom: 2.05 },
    behind: 620,
    pets: [],
  },
}
/** 住在街上的小腸腸：走近可以和工具人 AI 聊天 */
export const HELPER = { id: 'street-helper', code: 'helper', label: '小腸腸', x: 560, z: -62 }
export const HOME_KEYS = Object.keys(homes) as HomeKey[]
const isHome = (zone: Zone): zone is Exclude<Zone, Yard> => Object.hasOwn(homes, zone)
export const zoneInfo = (zone: Zone): { color: string; slots: [number, number][] } => (isHome(zone) ? homes[zone] : zones[zone])

/** 各區的霓虹招牌：架在街北的佈告欄後面 */
export const GATE = { z: -112, half: 160, top: 112 }
/** 進城的大門：橫跨街道，從底下走過去 */
export const CITY_GATE = { x: 905, w: 74, north: -122, south: 158, top: 168 }
/** 市集：先空著，之後擺攤 */
export const MARKET = { x0: 3310, x1: 3990, z0: -300, z1: 330 }
export const BOARD = { w: 78, h: 58, y: 24 }

export interface Placed<T extends ZoneSpot = ZoneSpot> {
  spot: T
  x: number
  z: number
  /** 大樓的大門，不立佈告欄 */
  door: boolean
}

/** 替每個佈告欄找位置；一區放不下的不顯示 */
export function placeSpots<T extends ZoneSpot>(list: T[]): Placed<T>[] {
  return [...ZONE_KEYS, ...HOME_KEYS.filter((k) => k !== 'tower')].flatMap((zone) =>
    list
      .filter((s) => s.zone === zone)
      .slice(0, zoneInfo(zone).slots.length)
      .map((spot, i) => ({ spot, x: zoneInfo(zone).slots[i][0], z: zoneInfo(zone).slots[i][1], door: isHome(zone) && i === 0 })),
  )
}
