/** 夜城街道的兩張地圖：玩法共用，只有東西擺在哪裡不同（不含 React 與繪圖） */
import { grills, GIANT, placeDecors, snacks, stars, WORLD_W } from './streetWorld'
import { CITY_GATE, HELPER, homes } from './streetZones'
import {
  CHAT, fromNeon, NEON_DECOR_Z, neonGiant, neonGrills, neonHelper, neonSeat, neonStars, NEWS, noDecor, PINNED, PLAZA, RAIN, toNeon, TOWER,
} from './streetNeon'
import type { Sky } from './streetClock'

export type MapKey = 'neon' | 'classic'

export interface StreetMap {
  key: MapKey
  name: string
  about: string
  /** 進來時站在哪裡 */
  spawn: () => { x: number; z: number }
  grills: { x: number; z: number }[]
  snacks: { x: number; y: number; z: number }[]
  stars: readonly (readonly number[])[]
  giant: { x: number; z: number }
  /** 開發者大樓的大門：箭頭的高度與走出來時站的地方 */
  door: { x: number; z: number; y: number }
  helper: { x: number; z: number }
  /** 第 n 個在線但沒進遊戲的人待在哪裡 */
  sleeper: (n: number) => { x: number; z: number }
  decors: <T extends { x: number }>(list: T[]) => { decor: T; x: number; y: number; z: number }[]
  /** 自己的位置換成資料庫記的東西向位置（0–4800） */
  toDecorX: (x: number) => number
  /** 固定的天色；沒有就跟著臺灣時間 */
  sky?: Sky
}

/** 每攤兩根香腸 */
const onGrill = (list: { x: number; z: number }[]) => list.flatMap((g) => [-22, 22].map((d) => ({ x: g.x + d, y: 50, z: g.z + 10 })))

export const maps: Record<MapKey, StreetMap> = {
  neon: {
    key: 'neon',
    name: '霓虹街區',
    about: '新版，雨夜的老街、商店街與河岸',
    spawn: () => ({ x: PLAZA.x - 70 + Math.random() * 140, z: PLAZA.z - 10 + Math.random() * 40 }),
    grills: neonGrills,
    snacks: onGrill(neonGrills),
    stars: neonStars,
    giant: neonGiant,
    door: { x: TOWER.x, z: TOWER.z + 8, y: 104 },
    helper: neonHelper,
    sleeper: neonSeat,
    decors: (list) => placeDecors(list.map((d) => ({ d, x: toNeon(d.x) })), { no: noDecor, from: toNeon(60), to: toNeon(4740), z: NEON_DECOR_Z }).map((p) => ({ ...p, decor: p.decor.d })),
    toDecorX: fromNeon,
    sky: RAIN,
  },
  classic: {
    key: 'classic',
    name: '原版街道',
    about: '城牆、佈告欄大道與貓貓大樓',
    spawn: () => ({ x: 400 + Math.random() * 200, z: 20 + Math.random() * 80 }),
    grills,
    snacks,
    stars,
    giant: GIANT,
    door: { x: homes.tower.x, z: homes.tower.z + 26, y: 128 },
    helper: HELPER,
    // 在南側路邊打瞌睡
    sleeper(n) {
      let x = 340 + ((n * 74) % (WORLD_W - 500))
      // 不要睡在大門的柱子裡
      if (Math.abs(x - CITY_GATE.x) < 70) x += 140
      return { x, z: 188 }
    },
    decors: (list) => placeDecors(list),
    toDecorX: (x) => Math.round(x),
  },
}
export const MAP_KEYS = Object.keys(maps) as MapKey[]

/** 霓虹街區裡可以按 E 的牌子 */
export const neonPlaces = [
  { place: { kind: 'notice' as const, board: 'pinned' as const }, x: PINNED.x, z: PINNED.z + 8, y: PINNED.y + PINNED.h + 16 },
  { place: { kind: 'notice' as const, board: 'news' as const }, x: NEWS.x, z: NEWS.z + 8, y: NEWS.y + NEWS.h + 16 },
  // 招牌在南邊的欄杆旁，人站在它的北側
  { place: { kind: 'channels' as const }, x: CHAT.x, z: CHAT.z - 82, y: CHAT.y + CHAT.h + 14 },
]

const KEEP = 'nc_street_map' // 記住上次在哪張地圖
export const savedMap = (): MapKey => (localStorage.getItem(KEEP) === 'classic' ? 'classic' : 'neon')
export const saveMap = (key: MapKey) => localStorage.setItem(KEEP, key)
