/** Discord 頻道的佈告欄放在哪裡（不含繪圖）：主街南邊的四個區，以及個人大樓。招牌與頻道名稱都來自資料庫（0061、0065） */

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

/** 每區的中心、入口與可以放佈告欄的位置；位置依序使用 */
export const zones: Record<Yard, { x: number; z: number; color: string; slots: [number, number][] }> = {
  plaza: { x: 735, z: 400, color: '#a8e4ff', slots: [[630, 318], [840, 318], [545, 372], [925, 372], [590, 480], [880, 480]] },
  harbor: { x: 1290, z: 400, color: '#ffd38a', slots: [[1165, 318], [1415, 318], [1085, 388], [1490, 352], [1190, 484], [1385, 484]] },
  park: { x: 2600, z: 405, color: '#ffb3d1', slots: [[2478, 318], [2722, 318], [2400, 385], [2800, 385], [2455, 485], [2745, 485]] },
  guild: { x: 3500, z: 400, color: '#c9b8ff', slots: [[3415, 340], [3330, 425], [3560, 462], [3445, 484], [3672, 484], [3280, 500]] },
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
    x: 990, z: -132, w: 250, d: 165, h: 250, label: '貓貓大樓', color: '#bfeaff', icon: '🐧',
    slots: [[990, -132], [902, -106], [1078, -106]],
    view: { lift: 74, zoom: 1 },
    behind: 260,
    pets: [
      { id: 'home-maomao-penguin', code: 'penguin', label: '企鵝管家', x: 946, z: -80 },
      { id: 'home-maomao-kitty', code: 'kitty', label: '看門貓咪', x: 1034, z: -80 },
    ],
  },
  tower: {
    x: 2150, z: -132, w: 224, d: 200, h: 760, label: '夜城開發大樓', color: '#a9f0dc', icon: '🗼',
    slots: [],
    view: { lift: 368, zoom: 1.95 },
    behind: 620,
    pets: [],
  },
}
/** 住在街上的小腸腸：走近可以和工具人 AI 聊天 */
export const HELPER = { id: 'street-helper', code: 'helper', label: '小腸腸', x: 646, z: -72 }
export const HOME_KEYS = Object.keys(homes) as HomeKey[]
const isHome = (zone: Zone): zone is Exclude<Zone, Yard> => Object.hasOwn(homes, zone)
export const zoneInfo = (zone: Zone): { color: string; slots: [number, number][] } => (isHome(zone) ? homes[zone] : zones[zone])

/** 公會的舞台帳篷，偏東邊才不會擋住入口 */
export const TENT = { x: 3645, z: 322 }

/** 入口牌樓：橫在主街往南的小路上 */
export const GATE = { z: 272, half: 62, top: 82 }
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
