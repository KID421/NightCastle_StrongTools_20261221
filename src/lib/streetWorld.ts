/** 夜城街道的地圖：東西放在哪裡、哪裡能走、地面多高（不含 React、連線與繪圖） */

import { BOARD, GATE, HOME_KEYS, homes, TENT, zones, ZONE_KEYS } from './streetZones'

/** x 往東、z 往鏡頭方向（南）、y 往上，單位大約是角色身高的 1/62 */
export const WORLD_W = 4800
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
export const EDGE = { x0: 20, x1: WORLD_W - 20, z0: -625, z1: 530 }

/**
 * 開發大樓裡的房間：和街道在同一個世界，一層一間，排在很遠的東邊，所以不同樓層的人自然看不到彼此。
 * 除了 x0、gap，其他都是和房間中心的相對位置
 */
export const ROOM = { x0: 12000, gap: 2000, w: 640, back: -170, front: 140, h: 200, lift: -245, posters: [30, -110, 170], kiosk: { x: 268, z: -96 }, npc: { x: -160, z: -40 }, props: [{ x: -272, z: 66 }, { x: 272, z: 60 }] }
const TOP_FLOOR = 101
export const roomX = (floor: number) => ROOM.x0 + floor * ROOM.gap
/** 這個位置是開發大樓的幾樓；null＝在街上 */
export const floorAt = (x: number) => (x < ROOM.x0 - ROOM.gap / 2 ? null : clamp(Math.round((x - ROOM.x0) / ROOM.gap), 2, TOP_FLOOR))
/** 把位置限制在街上或房間裡 */
export function inside(x: number, z: number) {
  const floor = floorAt(x)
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
}

export const RIVER = { x0: 1560, x1: 1800, y: -38 }
export const bridges = [
  { z0: -90, z1: 106 },
  { z0: -472, z1: -380 },
]
const ARCH = 26
/** 港口伸到河面上的木棧橋 */
export const dock = { x0: RIVER.x0, x1: 1662, z0: 392, z1: 446 }
/** 停在棧橋旁的船 */
export const BOAT = { x: 1712, z: 420 }

/** 北邊的高台與東邊的山丘 */
export const TERRACE = { x0: 2080, x1: 3300, z: -340, h: 110 }
export const HILL = { x: 4330, h: 120 }
/** 樓梯：沿著 axis 從 from 走到 to，高度由 0 升到 h */
export const stairs = [
  { axis: 'z' as const, from: -180, to: -340, lo: 2400, hi: 2600, h: TERRACE.h },
  { axis: 'x' as const, from: 1950, to: 2080, lo: -475, hi: -378, h: TERRACE.h },
  { axis: 'x' as const, from: 3430, to: 3300, lo: -475, hi: -378, h: TERRACE.h },
  { axis: 'x' as const, from: 4180, to: 4330, lo: -62, hi: 92, h: HILL.h },
]

export type HouseKind = 'castle' | 'hall' | 'diner' | 'barn' | 'banquet' | 'observatory' | 'cottage'
export interface House {
  kind: HouseKind
  x: number
  /** 正面（朝南）的位置 */
  z: number
  w: number
  d: number
  h: number
  y?: number
  roof: string
  wall: string
  /** 屋脊朝南，正面看得到三角牆 */
  gable?: boolean
  label?: string
  color?: string
}

const NORTH = -132
const BACK = -492
export const houses: House[] = [
  { kind: 'castle', x: 165, z: NORTH, w: 210, d: 120, h: 170, roof: '#5b4bb0', wall: '#b9b2c4', label: '夜城大門', color: '#c9b8ff' },
  { kind: 'hall', x: 735, z: NORTH, w: 200, d: 150, h: 112, roof: '#2f8f8c', wall: '#f3e3c3', label: '夜城廣場', color: '#a8e4ff', gable: true },
  { kind: 'diner', x: 1330, z: NORTH, w: 210, d: 145, h: 104, roof: '#c4502f', wall: '#f0d8b0', label: '深夜食堂', color: '#ffc27a' },
  { kind: 'barn', x: 2800, z: NORTH, w: 210, d: 150, h: 100, roof: '#5f6f9c', wall: '#b5653f', label: '器材倉庫', color: '#ffe08a', gable: true },
  { kind: 'banquet', x: 3520, z: NORTH, w: 270, d: 165, h: 124, roof: '#b8405a', wall: '#f6e2c6', label: '尾牙會場', color: '#ffb3c4' },
  { kind: 'observatory', x: 4540, z: NORTH, w: 230, d: 150, h: 96, y: HILL.h, roof: '#4a6fb5', wall: '#eadfce', label: '觀星台', color: '#b8ecff' },
  // 沒有招牌的民宅
  { kind: 'cottage', x: 3225, z: NORTH - 8, w: 136, d: 120, h: 84, roof: '#6c58a8', wall: '#f0dfbe', gable: true },
  { kind: 'cottage', x: 300, z: BACK, w: 150, d: 120, h: 84, roof: '#3d7f9c', wall: '#ecd9b4', gable: true },
  { kind: 'cottage', x: 560, z: BACK - 14, w: 160, d: 120, h: 92, roof: '#c4502f', wall: '#f3e3c3' },
  { kind: 'cottage', x: 1010, z: BACK, w: 150, d: 120, h: 88, roof: '#2f8f8c', wall: '#f0dfbe' },
  { kind: 'cottage', x: 1260, z: BACK - 10, w: 146, d: 120, h: 84, roof: '#8a4f9e', wall: '#ecd9b4', gable: true },
  { kind: 'cottage', x: 2270, z: BACK, w: 150, d: 120, h: 84, y: TERRACE.h, roof: '#b5482f', wall: '#f3e3c3' },
  { kind: 'cottage', x: 2870, z: BACK, w: 160, d: 120, h: 88, y: TERRACE.h, roof: '#2f7f9c', wall: '#ecd9b4', gable: true },
  { kind: 'cottage', x: 3120, z: BACK - 12, w: 146, d: 120, h: 84, y: TERRACE.h, roof: '#c4702f', wall: '#f0dfbe' },
  { kind: 'cottage', x: 3640, z: BACK, w: 156, d: 120, h: 88, roof: '#3b8f62', wall: '#f3e3c3' },
  { kind: 'cottage', x: 3930, z: BACK - 8, w: 146, d: 120, h: 84, roof: '#b8405a', wall: '#ecd9b4', gable: true },
]
export const WINDMILL = { x: 2640, z: -560, y: TERRACE.h, r: 44 }

/** 廣場中心 */
export const PLAZA = { x: 735, z: 14, r: 150 }

// 烤香腸攤，每攤兩根
export const grills = [540, 1900, 3120, 3980].map((x) => ({ x, z: -112 }))
export const snacks = grills.flatMap((g) => [
  { x: g.x - 22, y: 50, z: g.z + 10 },
  { x: g.x + 22, y: 50, z: g.z + 10 },
])

/** 木箱堆：可以跳上去 */
export const CRATE = 38
export const crates = [
  { x: 1470, z: -176, n: 2 },
  { x: 1511, z: -168, n: 1 },
  { x: 2310, z: -170, n: 2 },
  { x: 2351, z: -162, n: 1 },
  { x: 3345, z: -172, n: 2 },
  { x: 3345, z: -131, n: 1 },
  { x: 1500, z: 196, n: 1 },
  // 港口的貨箱
  { x: 1500, z: 492, n: 2 },
  { x: 1460, z: 486, n: 1 },
  { x: 2935, z: -150, n: 1 },
]
export const benches = [
  { x: 560, z: 214 },
  { x: 920, z: 214 },
  { x: 1420, z: 214 },
  { x: 2060, z: 214 },
  { x: 2720, z: 214 },
  { x: 3420, z: 214 },
  { x: 4060, z: 214 },
  { x: 2760, z: -374, y: TERRACE.h },
  { x: 4700, z: -110, y: HILL.h },
]
/** 路燈 [x, z]，高度跟著地面 */
export const lamps: [number, number][] = [
  [380, 128], [600, -114], [860, 128], [1190, -114], [1300, 128], [1530, -112], [1530, 130], [1832, -112], [1832, 130],
  [2020, -114], [2300, 128], [2384, -170], [2616, -170], [2700, 128], [3080, 128], [3370, -114], [3860, 128],
  [4165, -78], [4165, 108], [4400, 128], [4690, -114],
  [600, 440], [870, 440], [1040, 330], [1540, 300], [1542, 474], [2500, 440], [2700, 440], [3390, 455], [3620, 430],
  [420, -366], [900, -366], [1400, -366], [1880, -366], [2480, -366], [3020, -366], [3500, -366], [3800, -366],
]
/** 樹 [x, z, 大小] */
export const trees: [number, number, number][] = [
  [330, -190, 1], [505, -262, 1.1], [1496, -258, 1.2], [1530, -560, 1.1],
  [1860, -250, 1.1], [1980, -200, 1.25], [1840, -560, 1.1], [2010, -580, 1.2], [2670, -260, 0.95], [2975, -230, 1.15], [3060, -270, 1],
  [3800, -240, 1.2], [3890, -290, 1.05], [4180, -215, 1.2], [4120, -560, 1.2], [4280, -300, 1.15], [4270, -480, 1.1],
  // 南邊各區之間；靠近南牆，才不會擋住路邊的裝飾
  [70, 440, 1.1], [190, 505, 1], [330, 480, 1.1], [1006, 478, 0.9], [1880, 440, 1.1], [1960, 505, 1.05], [2120, 450, 1.1], [2215, 510, 1],
  [2960, 490, 1.1], [3065, 445, 1.1], [3170, 505, 1.05], [3850, 445, 1.1], [3960, 510, 1.1], [4110, 450, 1.1], [4240, 500, 1],
  [4450, 445, 1.1], [4590, 505, 1.1], [4730, 450, 1.05],
  [4385, -400, 1.1], [4730, -330, 1.2], [4560, -470, 1.25], [60, -400, 1.2], [140, -570, 1.1], [420, -590, 1], [780, -590, 1.15],
  [1130, -600, 1.05], [1400, -590, 1.15], [2480, -600, 1.05], [2990, -600, 1.05], [3500, -590, 1.15], [3790, -590, 1.1],
]

/** 巨大香腸的位置，以及鐵叉離地多高 */
export const GIANT = { x: 3745, z: -78 }
export const GIANT_BAR = 62

/** 星星 [x, 高度, z] */
export const stars = [
  [450, 30, 80],
  [1470, CRATE * 2 + 32, -176],
  [860, 30, -424],
  [1340, 30, -424],
  [1680, 62, 6],
  [1680, 62, -426],
  [2500, 140, -424],
  [2310, CRATE * 2 + 32, -170],
  [3000, 140, -424],
  [3345, CRATE * 2 + 32, -172],
  [3850, 30, -424],
  [4700, 150, 40],
]

const box = (x: number, z: number, w: number, d: number, top: number): Box => ({
  x0: x - w / 2,
  x1: x + w / 2,
  z0: z - d / 2,
  z1: z + d / 2,
  top,
})
export const solids: Box[] = [
  ...houses.map((h) => box(h.x, h.z - h.d / 2, h.w, h.d, (h.y ?? 0) + h.h + 60)),
  ...HOME_KEYS.map((k) => box(homes[k].x, homes[k].z - homes[k].d / 2, homes[k].w, homes[k].d, homes[k].h)),
  box(WINDMILL.x, WINDMILL.z, WINDMILL.r * 2, WINDMILL.r * 2, WINDMILL.y + 190),
  ...grills.map((g) => box(g.x, g.z, 108, 40, 160)),
  ...crates.map((c) => box(c.x, c.z, CRATE, CRATE, CRATE * c.n)),
  ...benches.map((b) => box(b.x, b.z, 62, 18, (b.y ?? 0) + 20)),
  ...trees.map(([x, z]) => box(x, z, 18, 16, ground(x, z) + 150)),
  box(GIANT.x, GIANT.z, 190, 20, 60),
  // 南邊各區的牌樓柱子與中央的東西
  ...ZONE_KEYS.flatMap((k) => [-1, 1].map((s) => box(zones[k].x + s * GATE.half, GATE.z, 14, 14, GATE.top))),
  box(zones.plaza.x, zones.plaza.z, 84, 60, 34),
  box(zones.park.x, zones.park.z, 130, 96, 120),
  box(TENT.x, TENT.z, 190, 60, 130),
  box(TENT.x, TENT.z + 48, 150, 34, 16),
]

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
const everything = [solids, boards, things, furniture]
export const allSolids = () => everything

/** 地形高度，不含房子與箱子。水面不能走，回傳無限高 */
export function ground(x: number, z: number): number {
  if (floorAt(x) !== null) return 0
  if (x > RIVER.x0 && x < RIVER.x1) {
    if (x < dock.x1 && z >= dock.z0 && z <= dock.z1) return 0
    if (!bridges.some((b) => z >= b.z0 && z <= b.z1)) return Infinity
    return Math.sin(((x - RIVER.x0) / (RIVER.x1 - RIVER.x0)) * Math.PI) * ARCH
  }
  for (const s of stairs) {
    const [along, side] = s.axis === 'x' ? [x, z] : [z, x]
    if (side < s.lo || side > s.hi) continue
    const p = (along - s.from) / (s.to - s.from)
    if (p >= 0 && p <= 1) return p * s.h
  }
  if (x >= HILL.x) return HILL.h
  if (x >= TERRACE.x0 && x <= TERRACE.x1 && z <= TERRACE.z) return TERRACE.h
  return 0
}

const CLIMB = 18 // 這麼高以內可以直接走上去
const feet = [
  [-9, -6],
  [9, -6],
  [-9, 6],
  [9, 6],
]

function height(x: number, z: number): number {
  let top = ground(x, z)
  for (const list of everything)
    for (const s of list) if (x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1 && s.top > top) top = s.top
  return top
}

const blocked = (x: number, y: number, z: number) => feet.some(([a, b]) => height(x + a, z + b) > y + CLIMB)

/** 站在這裡時，腳下的高度；比腳高很多的東西是牆，不算 */
export function standing(x: number, y: number, z: number): number {
  let top = -Infinity
  for (const [a, b] of feet) {
    const h = height(x + a, z + b)
    if (h <= y + CLIMB) top = Math.max(top, h)
  }
  return top > -Infinity ? top : y
}

/** 踩到什麼：決定腳步聲 */
export type Surface = 'stone' | 'wood' | 'grass'
export function surface(x: number, z: number): Surface {
  if (floorAt(x) !== null) return 'wood'
  if (x > RIVER.x0 && x < RIVER.x1) return 'wood'
  if (Math.abs(z - 8) < 104 || Math.abs(z + 425) < 42) return 'stone'
  if (stairs.some((s) => (s.axis === 'x' ? x : z) > Math.min(s.from, s.to) && (s.axis === 'x' ? x : z) < Math.max(s.from, s.to) && (s.axis === 'x' ? z : x) > s.lo && (s.axis === 'x' ? z : x) < s.hi)) return 'stone'
  if (ZONE_KEYS.some((k) => inYard(k, x, z) || (z > 0 && z < zones[k].z && Math.abs(x - zones[k].x) < 42))) return 'stone'
  return 'grass'
}
/** 南邊各區鋪了石板的範圍 */
export const YARD = { rx: 235, rz: 122 }
export const inYard = (k: (typeof ZONE_KEYS)[number], x: number, z: number, more = 0) =>
  ((x - zones[k].x) / (YARD.rx + more)) ** 2 + ((z - zones[k].z) / (YARD.rz + more)) ** 2 < 1

/** 走一步；撞到牆時沿著牆滑 */
export function walk(p: { x: number; y: number; z: number }, dx: number, dz: number) {
  const { x: nx, z: nz } = inside(p.x + dx, p.z + dz)
  // 萬一卡在牆裡，讓他走得出來
  const stuck = blocked(p.x, p.y, p.z)
  if (stuck || !blocked(nx, p.y, p.z)) p.x = nx
  if (stuck || !blocked(p.x, p.y, nz)) p.z = nz
}

/** 成員的裝飾排在南側路邊（資料庫只記東西向的位置） */
export const DECOR_Z = 156
/** 替每個裝飾找位置：不擋河、南邊各區的入口與山丘的邊，也不和別人的疊在一起 */
export function placeDecors<T extends { x: number }>(list: T[]) {
  const no = [
    [RIVER.x0 - 45, RIVER.x1 + 45],
    [HILL.x - 45, HILL.x + 45],
    ...ZONE_KEYS.map((k) => [zones[k].x - 75, zones[k].x + 75]),
  ]
  let last = -Infinity
  return [...list]
    .sort((a, b) => a.x - b.x)
    .map((decor) => {
      let x = clamp(decor.x, 60, WORLD_W - 60)
      // 移到比較近的那一邊；和左邊的裝飾太近時往右排
      for (const [a, b] of no) if (x > a && x < b) x = x - a < b - x ? a : b
      x = Math.max(x, last + DECOR_GAP)
      for (const [a, b] of no) if (x > a && x < b) x = b
      last = x
      return { decor, x, y: ground(x, DECOR_Z), z: DECOR_Z }
    })
    .filter((d) => d.x <= WORLD_W - 40)
}
const DECOR_GAP = 72

export function setDecorSolids(list: { x: number; y: number; z: number; size: [number, number, number] }[]) {
  things.splice(0, things.length, ...list.map(({ x, y, z, size: [w, d, h] }) => box(x, z, w, d, y + h)))
}
