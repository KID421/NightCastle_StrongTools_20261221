/**
 * 霓虹街區的地圖：依「夜城街道導覽圖」排的新版街道，永遠是雨夜（不含繪圖，外觀在 streetNeonTown.ts）。
 * 和原版街道、開發大樓的房間在同一個世界，只是排在東邊，所以兩張地圖的人自然看不到彼此，連線方式也不用改
 */
import type { Sky } from './streetClock'

/** 這一段 x 是霓虹街區。前排是河岸與老街，中排是高一層的商店街，最後排是高架軌道 */
export const NEON = { from: 5200, to: 11000, x0: 5560, x1: 10840, z0: -1010, z1: 172 }
export const inNeon = (x: number) => x >= NEON.from && x < NEON.to
/** 看得到的範圍：比走得到的寬一點，兩端才不會露出邊界 */
export const FAR = { x0: 4800, x1: 11600 }

/** 前排店面的牆；房子一路蓋到中排的平臺下面（BACK） */
export const FRONT = -260
export const BACK = -560
/** 中排的商店街：比前排高，BACK 是它的南緣，shop 是店面、back 是房子的背面 */
export const MID = { y: 200, shop: -900, back: -1020 }
/** 前排通往中排的兩條石階，在大門的左右兩側 */
export const steps = [7860, 8660]
export const STEP_HALF = 58
/** 最後排的高架軌道：y 是軌道面的高度 */
export const TRACK = { z: -1130, y: 430 }
export const QUAY = 196 // 河岸的欄杆

/** 開發者大樓；lift 是旁邊掛招牌的電梯井，也是跳上樓頂的踏腳處 */
export const TOWER = { x: 7330, z: -180, w: 300, d: 160, h: 316, lift: { x: 172, w: 44, h: 220 } }
export const ARCH = { x: 8260, z: -165, half: 118, alley: 104, top: 150 }
export const PLAZA = { x: 8260, z: 14, rx: 190, rz: 118 }
/** deck 是後排木臺的高度，edge 是木臺第一階的位置 */
export const BAZAAR = { x: 9290, half: 390, arch: -210, deck: 54, edge: -410 }
/** 兩塊公告：內容是平台的「最新消息」 */
export const PINNED = { x: 8496, z: -186, w: 116, h: 74, y: 26 }
export const NEWS = { x: 8806, z: -170, w: 156, h: 98, y: 26 }
/** 河岸聊天區的招牌：Discord 頻道總覽 */
export const CHAT = { x: 8260, z: QUAY + 7, w: 176, h: 46, y: 6 }

/** 最左邊的榕樹與噴水池、最右邊的櫻花與涼亭 */
export const BANYAN = { x: 5990, z: -168 }
export const FOUNTAIN = { x: 6010, z: 0, r: 66 }
export const PAVILION = { x: 10420, z: -40, r: 94, step: 12 }
/** 涼亭的六根柱子（相對位置） */
export const pillars = [0, 1, 2, 3, 4, 5].map((i) => ({ x: Math.sin((i + 0.5) * (Math.PI / 3)) * 74, z: Math.cos((i + 0.5) * (Math.PI / 3)) * 74 }))
export const sakuras = [{ x: 10190, z: -160 }, { x: 10660, z: -150 }]

export const neonGrills = [{ x: 7640, z: -176 }, { x: 8980, z: -150 }, { x: 9600, z: -150 }]
/** 市集的十個預留攤位：後排五攤（在木臺上）、前排五攤 */
export const neonPads: [number, number][] = [-500, -302].flatMap((z) => [-2, -1, 0, 1, 2].map((i) => [BAZAAR.x + i * 148, z] as [number, number]))
export const NEON_PAD = { w: 108, d: 78 }

const spread = (z: number, list: number[]) => list.map((x) => ({ x, z }))
export const seats = spread(146, [5700, 6330, 6620, 6990, 7180, 7560, 7990, 8106, 8414, 8530, 8960, 9390, 9890, 10250, 10640])
export const planters = spread(150, [5600, 5860, 6170, 6470, 6800, 7085, 7430, 7700, 8048, 8472, 8760, 9150, 9640, 10040, 10470, 10790])
export const tubs = [{ x: 7200, z: -150 }, { x: 7460, z: -150 }, { x: 8180, z: -300 }, { x: 8340, z: -300 }, { x: 6300, z: -200 }, { x: 9860, z: -200 }]
export const neonCrates = [{ x: 7566, z: -238, n: 1 }, { x: 7528, z: -238, n: 2 }, { x: 9720, z: -238, n: 1 }, { x: 9758, z: -238, n: 2 }, { x: 6900, z: -790, n: 1, y: MID.y }, { x: 9230, z: -870, n: 2, y: MID.y }]
export const bikes: [number, number, string][] = [[6540, -190, '#e9e4f4'], [6578, -190, '#ff7fae'], [7740, -196, '#59e8ff'], [9930, -186, '#ffd45e'], [9966, -186, '#e9e4f4']]
export const cats: [number, number][] = [[8700, -110], [7940, 96], [9530, 90], [6250, 84]]
/** 兩側廣場的長椅與花圃 */
export const parkSeats = [{ x: 5800, z: 60 }, { x: 6240, z: -60 }, { x: 10150, z: 40 }, { x: 10690, z: 40 }]
export const parkBeds = [{ x: 5760, z: -190 }, { x: 6220, z: -190 }, { x: 10060, z: -196 }, { x: 10420, z: -196 }, { x: 10780, z: -120 }]

/** 中排的店：招牌與店面各佔多寬 */
export const stores = [
  { kind: 'mart', name: '便利商店', x: 6720, w: 232 },
  { kind: 'snack', name: '小吃店', x: 7500, w: 184 },
  { kind: 'tea', name: '手搖飲', x: 8740, w: 204 },
  { kind: 'stew', name: '臺式滷味', x: 9560, w: 196 },
] as const
export const midTrees = spread(-812, [5760, 6420, 7180, 7860, 8330, 9110, 9900, 10480])
export const midSeats = spread(-592, [6060, 7080, 8160, 9280, 10220])
export const midBeds = spread(-590, [5800, 6380, 7420, 8400, 9000, 9640, 10560])
export const midBikes: [number, number][] = [[6960, -826], [7650, -826], [8950, -826], [9740, -826], [10250, -826]]
export const midCats: [number, number][] = [[8350, -640], [9330, -650], [6600, -660]]
/** 走來走去的路人（只是布景）：從哪裡走到哪裡、在哪一排、走多快 */
export const walkers: { from: number; to: number; z: number; speed: number }[] = [
  { from: 5900, to: 6880, z: -690, speed: 44 }, { from: 6700, to: 7700, z: -745, speed: 52 }, { from: 7460, to: 8300, z: -670, speed: 40 },
  { from: 8060, to: 8940, z: -750, speed: 48 }, { from: 8740, to: 9640, z: -700, speed: 56 }, { from: 9440, to: 10600, z: -735, speed: 46 },
]

// ---------- 房子 ----------
export type Roof = 'flat' | 'step' | 'tile'
export interface House {
  x: number
  w: number
  /** 地基、前牆與後牆 */
  y: number
  front: number
  back: number
  /** 屋頂離地多高；step 的後半段再高 up，tile 的屋脊再高 up */
  h: number
  up: number
  roof: Roof
  /** 每間不同的亂數種子 */
  seed: number
  store?: (typeof stores)[number]
  /** 左右兩面牆是不是露在外面 */
  open: [boolean, boolean]
}
/** 遮雨棚：從地上就跳得上去，再跳一次就是屋頂 */
export const AWNING = { y: 92, d: 44 }
export const STEP_BACK = 120 // step 的後半段從前牆往後多遠開始

function dice(seed: number) {
  let s = seed
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}
/** 前排房子中間的開口：石階、大門後的小巷、開發者大樓、市集 */
const openings = [
  ...steps.map((x) => [x - STEP_HALF, x + STEP_HALF]),
  [TOWER.x - TOWER.w / 2, TOWER.x + TOWER.w / 2],
  [ARCH.x - ARCH.alley, ARCH.x + ARCH.alley],
  [BAZAAR.x - BAZAAR.half, BAZAAR.x + BAZAAR.half],
].sort((a, b) => a[0] - b[0])
const gaps = (list: number[][]) => [...list, [FAR.x1, FAR.x1]].map(([x], i) => [i ? list[i - 1][1] : FAR.x0, x] as [number, number])

/** 一段空地分成幾間寬窄不同的房子 */
function lots(from: number, to: number, r: () => number, y: number, front: number, back: number): House[] {
  const n = Math.max(1, Math.round((to - from) / 158))
  const parts = Array.from({ length: n }, () => 0.82 + r() * 0.36)
  const all = parts.reduce((a, b) => a + b)
  let x = from
  return parts.map((p, i) => {
    const w = ((to - from) * p) / all
    x += w
    const pick = r()
    const roof: Roof = pick < 0.3 ? 'tile' : pick < 0.62 ? 'step' : 'flat'
    const h = roof === 'flat' ? 142 + r() * 38 : 122 + r() * 14
    return { x: x - w / 2, w, y, front, back, h: Math.round(h), up: roof === 'flat' ? 0 : roof === 'step' ? 46 : 38, roof, seed: 1 + Math.floor(r() * 1e6), open: [i === 0, i === n - 1] }
  })
}
const dieFront = dice(41)
const dieMid = dice(97)
export const houses: House[] = [
  ...gaps(openings).flatMap(([a, b]) => lots(a, b, dieFront, 0, FRONT, BACK)),
  ...gaps(stores.map((s) => [s.x - s.w / 2, s.x + s.w / 2])).flatMap(([a, b]) => lots(a, b, dieMid, MID.y, MID.shop, MID.back)),
  ...stores.map((store, i): House => ({ x: store.x, w: store.w, y: MID.y, front: MID.shop, back: MID.back, h: 156, up: 0, roof: 'flat', seed: 501 + i, store, open: [false, false] })),
]
/** 房子頂端多高（世界座標） */
export function roofAt(h: House, z: number) {
  if (h.roof === 'step') return h.y + h.h + (z < h.front - STEP_BACK * ((h.front - h.back) / 300) ? h.up : 0)
  if (h.roof === 'flat') return h.y + h.h
  const half = (h.front - h.back) / 2
  return h.y + h.h + h.up * (1 - Math.min(1, Math.abs(z - (h.front + h.back) / 2) / half))
}
/** 屋頂上的水塔與鐵皮屋，也踩得上去 */
export const roofThings = houses.flatMap((h) => {
  if (h.roof === 'tile') return []
  const r = dice(h.seed + 7)
  const deep = h.front - h.back
  const back = h.back + deep * 0.22
  const tank = { kind: 'tank' as const, x: h.x + (r() < 0.5 ? -1 : 1) * h.w * 0.27, z: back, w: 30, d: 30, h: 46 }
  const shed = { kind: 'shed' as const, x: 2 * h.x - tank.x, z: back - 4, w: h.w * 0.34, d: deep * 0.24, h: 30 }
  return (r() < 0.45 ? [tank, shed] : [tank]).map((t) => ({ ...t, y: roofAt(h, t.z) }))
})
const houseAt = (x: number, y: number) => houses.find((h) => h.y === y && x >= h.x - h.w / 2 && x < h.x + h.w / 2)!

// ---------- 大門的屋頂 ----------
/** 三段燕尾屋頂（相對大門的位置）：side＝只往外側翹 */
export const gateRoofs = [
  { cx: -ARCH.half - 34, wide: 66, base: ARCH.top - 14, rise: 30, lift: 20, side: -1 },
  { cx: ARCH.half + 34, wide: 66, base: ARCH.top - 14, rise: 30, lift: 20, side: 1 },
  { cx: 0, wide: ARCH.half + 22, base: ARCH.top + 80, rise: 32, lift: 34, side: 0 },
]
export type GateRoof = (typeof gateRoofs)[number]
/** 屋脊在 z = -8，往前後各斜 46 */
export const RIDGE = { z: -8, half: 46 }
const curl = (g: GateRoof, u: number) => (g.side ? Math.max(0, u * g.side) : Math.abs(u)) ** 3
export const eaveOf = (g: GateRoof, u: number) => g.base + g.lift * 0.62 * curl(g, u)
export const peakOf = (g: GateRoof, u: number) => g.base + g.rise + g.lift * curl(g, u)

export const neonStars: [number, number, number][] = [
  [5640, 30, 40], [7528, 108, -238], [7760, 30, 96], [8260, 30, -500], [9216, 84, -470], [PAVILION.x, 42, PAVILION.z],
  [steps[0], 130, -410], [5700, 230, -720], [8260, ARCH.top + 146, ARCH.z + RIDGE.z],
  [6560, roofAt(houseAt(6560, 0), -330) + 32, -330], [10320, 230, -760], [9560, MID.y + 156 + 32, -950],
]

export const neonHelper = { x: 8070, z: -84 }
/** 巨大香腸：市集前面的空地 */
export const neonGiant = { x: 9260, z: 22 }

/** 在線但沒進遊戲的人坐在河岸的長椅上，坐滿了就沿著欄杆排 */
export const neonSeat = (n: number) => {
  const spots = seats.length * 2
  if (n < spots) {
    // 從大門前面的長椅開始坐
    const near = [...seats].sort((a, b) => Math.abs(a.x - CHAT.x) - Math.abs(b.x - CHAT.x))
    return { x: near[n >> 1].x + (n % 2 ? 26 : -26), z: 156 }
  }
  return { x: NEON.x0 + 60 + (((n - spots) * 74) % (NEON.x1 - NEON.x0 - 120)), z: 118 }
}

/** 裝飾：資料庫記的是原版街道的位置（0–4800），等比例換到這條街 */
const OWNED = { x0: 7020, x1: 9720 } // 左右擴充以前的範圍，維持不變，大家的裝飾才不會跟著移位
const RATIO = (OWNED.x1 - OWNED.x0) / 4800
export const toNeon = (x: number) => OWNED.x0 + x * RATIO
/** 換回資料庫的位置；資料庫（0039）不收 3640–3850，剛好落在裡面時挪到旁邊 */
export function fromNeon(x: number) {
  const at = Math.min(4780, Math.max(20, Math.round((x - OWNED.x0) / RATIO)))
  return at < 3640 || at > 3850 ? at : at < 3745 ? 3639 : 3851
}
export const NEON_DECOR_Z = 112
export const noDecor: [number, number][] = [
  [TOWER.x - 80, TOWER.x + 80],
  [PLAZA.x - 110, PLAZA.x + 110],
  [neonGiant.x - 130, neonGiant.x + 130],
]

const box = (x: number, z: number, w: number, d: number, top: number) => ({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, top })
/** 懸空的東西（遮雨棚、屋簷）：只有腳在上面時才踩得到，從下面走過或跳上來都不會撞到 */
const above = (x: number, z: number, w: number, d: number, top: number, at?: (x: number, z: number) => number) => ({ ...box(x, z, w, d, top), over: true, at })

/** 地面多高：中排是高一層的平臺，石階慢慢往上 */
export function neonGround(x: number, z: number) {
  if (z <= BACK) return MID.y
  return z < FRONT && steps.some((s) => Math.abs(x - s) <= STEP_HALF) ? (MID.y * (FRONT - z)) / (FRONT - BACK) : 0
}

const up = (x: number, z: number, w: number, d: number, top: number) => box(x, z, w, d, MID.y + top)
/** 平臺南緣的欄杆；石階口留空。跳得過去，會落在前排的屋頂上 */
export const rails = (from: number, to: number) => [...steps, to + STEP_HALF].map((s, i) => [i ? steps[i - 1] + STEP_HALF : from, s - STEP_HALF] as [number, number])
export const neonSolids = [
  // 房子：牆擋得住人，屋頂可以站；遮雨棚是上去的踏腳處
  ...houses.flatMap((h) => {
    const [mid, deep] = [(h.front + h.back) / 2, h.front - h.back]
    return [
      { ...box(h.x, mid, h.w, deep, h.y + h.h + h.up), at: (_: number, z: number) => roofAt(h, z) },
      above(h.x, h.front + AWNING.d / 2, h.w - 8, AWNING.d, h.y + AWNING.y),
    ]
  }),
  ...roofThings.map((t) => box(t.x, t.z, t.w, t.d, t.y + t.h)),
  ...rails(NEON.from, NEON.to).map(([x0, x1]) => ({ x0, x1, z0: BACK - 8, z1: BACK, top: MID.y + 34 })),
  // 中排
  ...midTrees.map((t) => up(t.x, t.z, 44, 40, 10)),
  ...midTrees.map((t) => up(t.x, t.z, 18, 16, 150)),
  ...midSeats.map((b) => up(b.x, b.z, 100, 18, 20)),
  ...midBeds.map((b) => up(b.x, b.z, 96, 24, 26)),
  ...midBikes.map(([x, z]) => up(x, z, 18, 46, 30)),
  // 兩側的廣場
  box(BANYAN.x, BANYAN.z, 150, 90, 12),
  box(BANYAN.x, BANYAN.z, 70, 44, 300),
  box(FOUNTAIN.x, FOUNTAIN.z, FOUNTAIN.r * 2, FOUNTAIN.r, 20),
  box(FOUNTAIN.x, FOUNTAIN.z, FOUNTAIN.r * 1.3, FOUNTAIN.r * 1.7, 20),
  box(FOUNTAIN.x, FOUNTAIN.z, 30, 24, 70),
  ...sakuras.map((t) => box(t.x, t.z, 30, 24, 260)),
  box(PAVILION.x, PAVILION.z, PAVILION.r * 1.95, PAVILION.r, PAVILION.step),
  box(PAVILION.x, PAVILION.z, PAVILION.r * 1.2, PAVILION.r * 1.7, PAVILION.step),
  ...pillars.map((p) => box(PAVILION.x + p.x, PAVILION.z + p.z, 9, 9, 110)),
  above(PAVILION.x, PAVILION.z, PAVILION.r * 2.2, PAVILION.r * 2, 190, (x, z) => 187 - 72 * Math.min(1, Math.hypot(x - PAVILION.x, z - PAVILION.z) / (PAVILION.r + 26))),
  ...parkSeats.map((b) => box(b.x, b.z, 100, 18, 20)),
  ...parkBeds.map((b) => box(b.x, b.z, 96, 24, 26)),
  // 開發者大樓：電梯井、樓頂的機房
  box(TOWER.x, TOWER.z - 24, TOWER.w - 80, 48, TOWER.h),
  box(TOWER.x, TOWER.z - TOWER.d / 2 - 23, TOWER.w, TOWER.d - 46, TOWER.h),
  box(TOWER.x, (TOWER.z - TOWER.d + BACK) / 2, TOWER.w, TOWER.z - TOWER.d - BACK, 150),
  box(TOWER.x, TOWER.z - 100, 170, 70, TOWER.h + 26),
  box(TOWER.x + TOWER.lift.x, TOWER.z - 50, TOWER.lift.w, 60, TOWER.lift.h),
  above(TOWER.x, TOWER.z + 16, 126, 32, 76),
  // 大門：柱子擋路，三段屋頂都能站
  ...[-1, 1].flatMap((s) => [box(ARCH.x + s * ARCH.half, ARCH.z, 46, 42, ARCH.top - 14), box(ARCH.x + s * (ARCH.half + 52), ARCH.z, 32, 32, ARCH.top - 14)]),
  ...gateRoofs.map((g) =>
    above(ARCH.x + g.cx, ARCH.z + RIDGE.z, g.wide * 2, RIDGE.half * 2, g.base + g.rise + g.lift, (x, z) => {
      const u = Math.max(-1, Math.min(1, (x - ARCH.x - g.cx) / g.wide))
      const [low, high] = [eaveOf(g, u), peakOf(g, u)]
      return high - (high - low) * Math.min(1, Math.abs(z - ARCH.z - RIDGE.z) / RIDGE.half)
    })),
  // 市集：柱子、攤位的檯子與棚子
  ...[-1, 1].map((s) => box(BAZAAR.x + s * 190, BAZAAR.arch, 18, 18, 254)),
  ...[1, 2, 3].map((n) => ({ x0: BAZAAR.x - BAZAAR.half, x1: BAZAAR.x + BAZAAR.half, z0: BACK, z1: BAZAAR.edge - (n - 1) * 12, top: n * 18 })),
  ...neonPads.flatMap(([x, z], i) => {
    const y = i < 5 ? BAZAAR.deck : 0
    return [box(x, z + 22, 96, 22, y + 36), box(x, z - 30, 90, 8, y + 47), above(x, z, NEON_PAD.w + 6, NEON_PAD.d + 8, y + 112)]
  }),
  ...[PINNED, NEWS].map((b) => box(b.x, b.z, b.w, 16, b.y + b.h + 8)),
  box(CHAT.x, CHAT.z, CHAT.w, 12, CHAT.y + CHAT.h),
  // 香腸攤：檯子與棚子都能站
  ...neonGrills.flatMap((g) => [box(g.x, g.z + 8, 108, 32, 40), above(g.x, g.z + 9, 122, 54, 116, (_, z) => 116 - ((z - g.z + 18) / 54) * 26)]),
  ...seats.map((b) => box(b.x, b.z, 100, 18, 20)),
  ...planters.map((p) => box(p.x, p.z, 46, 26, 24)),
  ...tubs.map((p) => box(p.x, p.z, 26, 26, 22)),
  ...neonCrates.map((c) => box(c.x, c.z, 38, 38, (c.y ?? 0) + 38 * c.n)),
  ...bikes.map(([x, z]) => box(x, z, 18, 46, 30)),
]

/** 雨夜：不跟著真實時間變 */
export const RAIN: Sky = {
  night: 1,
  haze: '#130f36', skyLight: '#a9a2ff', groundLight: '#7a4a78', ambient: 2.35, sun: '#ffd9c4', power: 1.9,
  from: [-320, 520, 620], cast: { x: 0.3, z: -0.4, alpha: 0.32 }, tint: '#e6e0ff', beam: '96, 88, 255', beamAlpha: 0, edge: '10, 6, 34',
}
