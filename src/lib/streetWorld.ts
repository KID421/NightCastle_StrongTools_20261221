/** 夜城街道的地圖：東西放在哪裡、哪裡能走、地面多高（不含 React、連線與繪圖） */

import { inNeon, NEON, neonGround, neonSolids } from './streetNeon'
import { BOARD, CITY_GATE, GATE, HOME_KEYS, homes, MARKET, zones, ZONE_KEYS } from './streetZones'

/** x 往東、z 往鏡頭方向（南）、y 往上，單位大約是角色身高的 1/62 */
export const WORLD_W = 4800
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
export const EDGE = { x0: 20, x1: WORLD_W - 20, z0: -610, z1: 372 }

/**
 * 開發大樓裡的房間：和街道在同一個世界，一層一間，排在很遠的東邊，所以不同樓層的人自然看不到彼此。
 * 除了 x0、gap，其他都是和房間中心的相對位置
 */
export const ROOM = { x0: 12000, gap: 2000, w: 640, back: -170, front: 140, h: 200, lift: -245, posters: [30, -110, 170], kiosk: { x: 268, z: -96 }, npc: { x: -160, z: -40 }, props: [{ x: -272, z: 66 }, { x: 272, z: 60 }] }
/** 一樓大廳 */
export const LOBBY = 1
const TOP_FLOOR = 101
export const roomX = (floor: number) => ROOM.x0 + floor * ROOM.gap
/** 這個位置是開發大樓的幾樓；null＝在街上 */
export const floorAt = (x: number) => (x < ROOM.x0 - ROOM.gap / 2 ? null : clamp(Math.round((x - ROOM.x0) / ROOM.gap), LOBBY, TOP_FLOOR))
/** 把位置限制在街上或房間裡 */
export function inside(x: number, z: number) {
  const floor = floorAt(x)
  if (inNeon(x)) return { x: clamp(x, NEON.x0, NEON.x1), z: clamp(z, NEON.z0, NEON.z1) }
  if (floor === null) return { x: clamp(x, EDGE.x0, EDGE.x1), z: clamp(z, EDGE.z0, EDGE.z1) }
  const half = ROOM.w / 2 - 14
  return { x: clamp(x, roomX(floor) - half, roomX(floor) + half), z: clamp(z, ROOM.back + 18, ROOM.front - 8) }
}

export interface Box {
  x0: number
  x1: number
  z0: number
  z1: number
  /** 頂端高度；跳得上去的矮東西可以踩 */
  top: number
  /** 頂端不是平的（斜屋頂）時，每個位置多高；top 是最高的地方 */
  at?: (x: number, z: number) => number
  /** 懸空的（遮雨棚、屋簷）：從下面走過、往上跳都不會撞到，落在上面才踩得到 */
  over?: boolean
}

/** 南邊是河，隔著欄杆，不能下水 */
export const RIVER = { z: 400, y: -30 }

/** 後巷中段的二樓平台（天橋），兩頭與中間有樓梯 */
export const TERRACE = { x0: 1590, x1: 2790, z: -430, h: 74 }
/** 樓梯：沿著 axis 從 from 走到 to，高度由 0 升到 h */
export const stairs = [
  { axis: 'x' as const, from: 1460, to: 1590, lo: -560, hi: -470, h: TERRACE.h },
  { axis: 'x' as const, from: 2920, to: 2790, lo: -560, hi: -470, h: TERRACE.h },
  { axis: 'z' as const, from: -316, to: -430, lo: 2262, hi: 2340, h: TERRACE.h },
]

/** 入口的城牆，正面掛著夜城 LOGO */
export const WALL = { x0: -760, x1: CITY_GATE.x - 37, z: -150, d: 60, h: 270, logo: 400 }

export type ShopKind = 'shop' | 'temple' | 'mall' | 'diner'
/** 街北的店面：一樓騎樓，樓上是住家與招牌。走到後面時樓上會收起來 */
export interface Shop {
  kind: ShopKind
  x: number
  /** 正面（朝南）的位置 */
  z: number
  w: number
  d: number
  h: number
  wall: string
  neon: string
  /** 一樓的橫招牌、樓上的直招牌 */
  name: string
  signs: string[]
}
const FRONT = -132
export const shops: Shop[] = [
  { kind: 'shop', x: 1012, z: FRONT, w: 134, d: 130, h: 214, wall: '#8d86a8', neon: '#ff4fa3', name: '夜貓早餐店', signs: ['蛋餅', '豆漿'] },
  { kind: 'mall', x: 1180, z: FRONT, w: 178, d: 146, h: 262, wall: '#5f6a8c', neon: '#59e8ff', name: '夜城超商', signs: ['24H', '電玩大樓'] },
  { kind: 'shop', x: 1444, z: FRONT, w: 176, d: 136, h: 196, wall: '#a88f86', neon: '#ffb347', name: '珍珠奶茶', signs: ['手搖', '半糖少冰'] },
  { kind: 'temple', x: 1645, z: FRONT, w: 196, d: 150, h: 104, wall: '#b3493f', neon: '#ffd45e', name: '夜城宮', signs: [] },
  { kind: 'diner', x: 1903, z: FRONT, w: 160, d: 140, h: 226, wall: '#7c8799', neon: '#ff6a4a', name: '深夜食堂', signs: ['滷肉飯', '牛肉麵'] },
  { kind: 'mall', x: 2424, z: FRONT, w: 164, d: 146, h: 278, wall: '#6d5f92', neon: '#ff4fa3', name: '夾娃娃機', signs: ['KTV', '唱到天亮'] },
  { kind: 'shop', x: 2604, z: FRONT, w: 174, d: 134, h: 206, wall: '#8f9a92', neon: '#7dff9a', name: '電子零件行', signs: ['維修', '義體改裝'] },
  { kind: 'diner', x: 2836, z: FRONT, w: 164, d: 140, h: 236, wall: '#93809c', neon: '#59e8ff', name: '鹽酥雞', signs: ['九層塔', '宵夜'] },
  { kind: 'mall', x: 3020, z: FRONT, w: 182, d: 150, h: 288, wall: '#556b86', neon: '#b08bff', name: '遊戲開發學院', signs: ['招生中', '像素教室'] },
  { kind: 'shop', x: 3205, z: FRONT, w: 164, d: 130, h: 200, wall: '#a5908a', neon: '#ffe45c', name: '古早味便當', signs: ['排骨', '雞腿'] },
  { kind: 'mall', x: 4110, z: FRONT, w: 168, d: 146, h: 252, wall: '#64708f', neon: '#7df3ff', name: '夜城電影院', signs: ['首映', '午夜場'] },
]

// 烤香腸攤，每攤兩根
export const grills = [690, 1444, 2836, 4110].map((x) => ({ x, z: -96 }))
export const snacks = grills.flatMap((g) => [
  { x: g.x - 22, y: 50, z: g.z + 10 },
  { x: g.x + 22, y: 50, z: g.z + 10 },
])

/** 木箱堆：可以跳上去 */
export const CRATE = 38
export const crates = [
  { x: 1306, z: -196, n: 1 },
  { x: 1306, z: -236, n: 2 },
  { x: 2708, z: -226, n: 1 },
  { x: 2708, z: -266, n: 2 },
  { x: 3950, z: -262, n: 2 },
  { x: 3911, z: -262, n: 1 },
  { x: 760, z: 330, n: 1 },
  { x: 799, z: 330, n: 2 },
]

/** 躲貓貓用的東西：都夠高，站在北邊（後面）時從街上看不到人 */
export type CoverKind = 'container' | 'vending' | 'truck' | 'dumpster' | 'planter' | 'booth' | 'billboard' | 'cargo'
export interface Cover {
  kind: CoverKind
  x: number
  z: number
  w: number
  d: number
  h: number
  color: string
  y?: number
}
export const covers: Cover[] = [
  // 城門外與河邊
  { kind: 'truck', x: 170, z: 250, w: 150, d: 58, h: 84, color: '#3f7fd0' },
  { kind: 'container', x: 640, z: 262, w: 130, d: 52, h: 76, color: '#d0584a' },
  { kind: 'vending', x: 1440, z: 238, w: 92, d: 28, h: 84, color: '#59e8ff' },
  { kind: 'billboard', x: 1960, z: 250, w: 150, d: 22, h: 98, color: '#ff4fa3' },
  { kind: 'planter', x: 2130, z: 312, w: 110, d: 40, h: 74, color: '#5f8f6a' },
  { kind: 'booth', x: 2310, z: 246, w: 54, d: 46, h: 96, color: '#7dff9a' },
  { kind: 'vending', x: 2810, z: 238, w: 92, d: 28, h: 84, color: '#ffb347' },
  { kind: 'truck', x: 4180, z: 250, w: 150, d: 58, h: 84, color: '#e0a23a' },
  { kind: 'planter', x: 4560, z: 270, w: 130, d: 40, h: 74, color: '#5f8f6a' },
  // 後巷
  { kind: 'dumpster', x: 985, z: -345, w: 84, d: 44, h: 66, color: '#3f8a6a' },
  { kind: 'container', x: 1130, z: -455, w: 140, d: 54, h: 78, color: '#4a86c8' },
  { kind: 'cargo', x: 1330, z: -400, w: 88, d: 70, h: 92, color: '#8f7a5c' },
  { kind: 'container', x: 1260, z: -560, w: 130, d: 54, h: 78, color: '#c8843a' },
  { kind: 'dumpster', x: 1760, z: -356, w: 84, d: 44, h: 66, color: '#5a6fa8' },
  { kind: 'cargo', x: 2050, z: -366, w: 100, d: 56, h: 90, color: '#7a6a8c' },
  { kind: 'container', x: 1860, z: -520, w: 130, d: 52, h: 78, color: '#8a5fc0', y: TERRACE.h },
  { kind: 'booth', x: 2160, z: -540, w: 54, d: 46, h: 96, color: '#ff4fa3', y: TERRACE.h },
  { kind: 'container', x: 2520, z: -515, w: 130, d: 52, h: 78, color: '#3f9a8c', y: TERRACE.h },
  { kind: 'dumpster', x: 2560, z: -362, w: 84, d: 44, h: 66, color: '#a85a5a' },
  { kind: 'cargo', x: 3060, z: -380, w: 100, d: 70, h: 92, color: '#6a7a8c' },
  { kind: 'container', x: 3190, z: -540, w: 140, d: 54, h: 78, color: '#d0584a' },
  { kind: 'vending', x: 3300, z: -400, w: 92, d: 28, h: 84, color: '#ff4fa3' },
  // 市集後面與大樓旁
  { kind: 'container', x: 3560, z: -420, w: 140, d: 54, h: 78, color: '#4a86c8' },
  { kind: 'cargo', x: 3800, z: -500, w: 100, d: 70, h: 92, color: '#8f7a5c' },
  { kind: 'dumpster', x: 4030, z: -350, w: 84, d: 44, h: 66, color: '#3f8a6a' },
  { kind: 'container', x: 4180, z: -500, w: 140, d: 54, h: 78, color: '#c8843a' },
  { kind: 'cargo', x: 4660, z: -300, w: 90, d: 70, h: 92, color: '#7a6a8c' },
]

/** 市集預留的攤位 [x, z]，先只有地上的框 */
export const pads: [number, number][] = [
  [3400, -190], [3520, -190], [3640, -190], [3400, 215], [3520, 215], [3640, 215], [3760, 215], [3880, 215],
]
export const PAD = { w: 100, d: 74 }

export const benches = [
  { x: 330, z: 330 },
  { x: 500, z: 330 },
  { x: 1444, z: 334 },
  { x: 2400, z: 334 },
  { x: 2810, z: 334 },
  { x: 4330, z: 334 },
  { x: 2050, z: -590, y: TERRACE.h },
]
/** 路燈 [x, z]，高度跟著地面 */
export const lamps: [number, number][] = [
  [90, 132], [330, 132], [560, 132], [790, 132], [1000, 132], [1300, 132], [1580, 132], [1860, 132], [2130, 132], [2420, 132], [2700, 132], [2930, 132], [3230, 132], [4060, 132], [4230, 132], [4580, 132], [4740, -60],
  [1000, -420], [1420, -330], [1700, -500], [2000, -500], [2330, -520], [2660, -500], [3000, -480], [3400, -480], [3680, -480], [4060, -480],
]
/** 行道樹 [x, z, 大小] */
export const trees: [number, number, number][] = [
  [240, 334, 0.9], [420, 334, 1], [880, 326, 0.9], [2040, 206, 0.8], [2220, 206, 0.8], [4240, 206, 0.9], [4640, 330, 1], [4720, 200, 0.9], [4690, -420, 1.1],
]
/** 停在路邊的機車 [x, z, 顏色] */
export const scooters: [number, number, string][] = [
  [950, 212, '#ff4fa3'], [984, 212, '#59e8ff'], [1960, -92, '#ffe45c'], [2700, 212, '#7dff9a'], [2734, 212, '#ff9d3c'], [3270, -92, '#b08bff'], [4010, 212, '#59e8ff'],
]

/** 捷運高架：在後巷再後面 */
export const RAIL = { z: -690, y: 96 }

/** 巨大香腸的位置，以及鐵叉離地多高。資料庫（0039）不讓人把裝飾擺在這附近，改位置要一起改 */
export const GIANT = { x: 3745, z: -78 }
export const GIANT_BAR = 62

/** 星星 [x, 高度, z] */
export const stars = [
  [60, 30, -40],
  [799, CRATE * 2 + 32, 330],
  [1130, 30, -520],
  [1306, CRATE * 2 + 32, -236],
  [1760, 30, -300],
  [1960, 104, -580],
  [2130, 30, 350],
  [2700, 104, -580],
  [2708, CRATE * 2 + 32, -266],
  [3560, 30, -490],
  [3950, CRATE * 2 + 32, -262],
  [4700, 30, -500],
]

const box = (x: number, z: number, w: number, d: number, top: number): Box => ({
  x0: x - w / 2,
  x1: x + w / 2,
  z0: z - d / 2,
  z1: z + d / 2,
  top,
})
export const solids: Box[] = [
  ...shops.map((h) => box(h.x, h.z - h.d / 2, h.w, h.d, h.h + 60)),
  ...HOME_KEYS.map((k) => box(homes[k].x, homes[k].z - homes[k].d / 2, homes[k].w, homes[k].d, homes[k].h)),
  // 城牆與大門的柱子；城牆後面不開放
  { x0: WALL.x0, x1: WALL.x1, z0: -800, z1: WALL.z, top: WALL.h },
  box(CITY_GATE.x, CITY_GATE.north, CITY_GATE.w, 70, CITY_GATE.top),
  box(CITY_GATE.x, CITY_GATE.south, CITY_GATE.w, 46, CITY_GATE.top),
  ...grills.map((g) => box(g.x, g.z, 108, 40, 160)),
  ...crates.map((c) => box(c.x, c.z, CRATE, CRATE, CRATE * c.n)),
  ...covers.map((c) => box(c.x, c.z, c.w, c.d, (c.y ?? 0) + c.h)),
  ...benches.map((b) => box(b.x, b.z, 62, 18, (b.y ?? 0) + 20)),
  ...trees.map(([x, z]) => box(x, z, 18, 16, 150)),
  ...scooters.map(([x, z]) => box(x, z, 18, 46, 30)),
  // 各區招牌的柱子
  ...ZONE_KEYS.flatMap((k) => [-1, 1].map((s) => box(zones[k].x + s * GATE.half, GATE.z, 10, 10, GATE.top))),
]
/** 巨大香腸的烤架，有活動時才擋路 */
const roast: Box[] = []
export function setRoast(at: { x: number; z: number } | null) {
  roast.splice(0, roast.length, ...(at ? [box(at.x, at.z, 190, 20, 60)] : []))
}

/** 佈告欄：依照資料庫的內容擺放，隨時會變 */
const boards: Box[] = []
/** 成員擺的裝飾 */
const things: Box[] = []
/** 目前這一層的家具 */
const furniture: Box[] = []
export function setFurniture(list: { x: number; z: number; w: number; d: number; h: number }[]) {
  furniture.splice(0, furniture.length, ...list.map((f) => box(f.x, f.z, f.w, f.d, f.h)))
}
export function setBoards(list: { x: number; z: number }[]) {
  boards.splice(0, boards.length, ...list.map((b) => box(b.x, b.z, BOARD.w, 14, BOARD.y + BOARD.h + 20)))
}
/** 會變動的，兩張地圖共用 */
const changing = [boards, things, furniture, roast]
const everything: Record<'classic' | 'neon', Box[][]> = { classic: [solids, ...changing], neon: [neonSolids, ...changing] }

/** 地形高度，不含房子與箱子 */
export function ground(x: number, z: number): number {
  if (floorAt(x) !== null) return 0
  if (inNeon(x)) return neonGround(x, z)
  for (const s of stairs) {
    const [along, side] = s.axis === 'x' ? [x, z] : [z, x]
    if (side < s.lo || side > s.hi) continue
    const p = (along - s.from) / (s.to - s.from)
    if (p >= 0 && p <= 1) return p * s.h
  }
  return x >= TERRACE.x0 && x <= TERRACE.x1 && z <= TERRACE.z ? TERRACE.h : 0
}

const CLIMB = 18 // 這麼高以內可以直接走上去
const feet = [
  [-9, -6],
  [9, -6],
  [-9, 6],
  [9, 6],
]

/** 這個位置最高到哪裡；y＝腳的高度，懸空的東西還在頭上時不算 */
function height(x: number, y: number, z: number): number {
  let top = ground(x, z)
  for (const list of inNeon(x) ? everything.neon : everything.classic)
    for (const s of list) {
      if (x <= s.x0 || x >= s.x1 || z <= s.z0 || z >= s.z1 || s.top <= top) continue
      const h = s.at ? s.at(x, z) : s.top
      if (h > top && !(s.over && h > y + CLIMB)) top = h
    }
  return top
}

const blocked = (x: number, y: number, z: number) => feet.some(([a, b]) => height(x + a, y, z + b) > y + CLIMB)

/** 站在這裡時，腳下的高度；比腳高很多的東西是牆，不算 */
export function standing(x: number, y: number, z: number): number {
  let top = -Infinity
  for (const [a, b] of feet) {
    const h = height(x + a, y, z + b)
    if (h <= y + CLIMB) top = Math.max(top, h)
  }
  return top > -Infinity ? top : y
}

/** 踩到什麼：決定腳步聲 */
export type Surface = 'stone' | 'wood' | 'metal'
export function surface(x: number, z: number): Surface {
  if (floorAt(x) !== null) return 'wood'
  return ground(x, z) > 0 && !inNeon(x) ? 'metal' : 'stone'
}

/** 走一步；撞到牆時沿著牆滑 */
export function walk(p: { x: number; y: number; z: number }, dx: number, dz: number) {
  const { x: nx, z: nz } = inside(p.x + dx, p.z + dz)
  // 萬一卡在牆裡，讓他走得出來
  const stuck = blocked(p.x, p.y, p.z)
  if (stuck || !blocked(nx, p.y, p.z)) p.x = nx
  if (stuck || !blocked(p.x, p.y, nz)) p.z = nz
}

/** 成員的裝飾排在南側路邊（資料庫只記東西向的位置） */
const ROADSIDE = {
  no: [
    [CITY_GATE.x - 75, CITY_GATE.x + 75],
    [MARKET.x0 + 40, MARKET.x1 - 40],
    [homes.tower.x - 90, homes.tower.x + 90],
  ] as [number, number][],
  from: 60,
  to: WORLD_W - 60,
  z: 164,
}
/** 替每個裝飾找位置：不擋大門、樓層大樓的門口與路燈，也不和別人的疊在一起 */
export function placeDecors<T extends { x: number }>(list: T[], { no, from, to, z } = ROADSIDE) {
  let last = -Infinity
  return [...list]
    .sort((a, b) => a.x - b.x)
    .map((decor) => {
      let x = clamp(decor.x, from, to)
      // 移到比較近的那一邊；和左邊的裝飾太近時往右排
      for (const [a, b] of no) if (x > a && x < b) x = x - a < b - x ? a : b
      x = Math.max(x, last + DECOR_GAP)
      for (const [a, b] of no) if (x > a && x < b) x = b
      last = x
      return { decor, x, y: 0, z }
    })
    .filter((d) => d.x <= to + 20)
}
const DECOR_GAP = 72

export function setDecorSolids(list: { x: number; y: number; z: number; size: [number, number, number] }[]) {
  things.splice(0, things.length, ...list.map(({ x, y, z, size: [w, d, h] }) => box(x, z, w, d, y + h)))
}
