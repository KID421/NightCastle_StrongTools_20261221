/**
 * 霓虹街區的地圖：依「夜城街道導覽圖」排的新版街道，永遠是雨夜（不含繪圖，外觀在 streetNeonTown.ts）。
 * 和原版街道、開發大樓的房間在同一個世界，只是排在東邊，所以兩張地圖的人自然看不到彼此，連線方式也不用改
 */
import type { Sky } from './streetClock'

/** 這一段 x 是霓虹街區。前排是河岸與老街，中排是高一層的商店街，最後排是高架軌道 */
export const NEON = { from: 6000, to: 11000, x0: 6300, x1: 10380, z0: -622, z1: 172 }
export const inNeon = (x: number) => x >= NEON.from && x < NEON.to

/** 店面的牆；大門後的小巷和市集往裡面凹到 back */
export const FRONT = -140
export const BACK = -420
/** 中排的商店街：比前排高，BACK 是它的南緣，shop 是店面 */
export const MID = { y: 200, shop: -640 }
/** 前排通往中排的兩條石階，在大門的左右兩側 */
export const steps = [7915, 8942]
export const STEP_HALF = 58
/** 最後排的高架軌道：y 是軌道面的高度 */
export const TRACK = { z: -770, y: 408 }
export const QUAY = 196 // 河岸的欄杆

export const TOWER = { x: 7330, z: -70, w: 300, d: 70, h: 316 }
export const ARCH = { x: 8260, z: -122, half: 118, alley: 104, top: 150 }
export const PLAZA = { x: 8260, z: 34, rx: 176, rz: 104 }
export const BAZAAR = { x: 9260, half: 236, arch: -96 }
/** 兩塊公告：內容是平台的「最新消息」 */
export const PINNED = { x: 8478, z: -34, w: 116, h: 74, y: 26 }
export const NEWS = { x: 8800, z: -52, w: 156, h: 98, y: 26 }
/** 河岸聊天區的招牌：Discord 頻道總覽 */
export const CHAT = { x: 8260, z: QUAY + 7, w: 176, h: 46, y: 6 }

/** 最左邊的榕樹與噴水池、最右邊的櫻花與涼亭 */
export const BANYAN = { x: 6640, z: -84 }
export const FOUNTAIN = { x: 6650, z: 30, r: 62 }
export const PAVILION = { x: 10070, z: 4, r: 94, step: 12 }
/** 涼亭的六根柱子（相對位置） */
export const pillars = [0, 1, 2, 3, 4, 5].map((i) => ({ x: Math.sin((i + 0.5) * (Math.PI / 3)) * 74, z: Math.cos((i + 0.5) * (Math.PI / 3)) * 74 }))
export const sakuras = [{ x: 9880, z: -92 }, { x: 10270, z: -84 }]

export const neonGrills = [{ x: 7800, z: -92 }, { x: 9100, z: -44 }, { x: 9420, z: -44 }]
/** 市集裡擺著的攤車（只是布景）與預留攤位 */
export const stands = [{ x: 9082, z: -158 }, { x: 9438, z: -158 }, { x: 9082, z: -256 }, { x: 9438, z: -256 }]
export const neonPads: [number, number][] = [[9202, -250], [9318, -250], [9202, -162], [9318, -162]]
export const NEON_PAD = { w: 92, d: 64 }

export const seats = [6330, 6990, 7180, 7560, 7760, 7990, 8106, 8414, 8530, 8760, 8960, 9190, 9390, 9660, 9890, 10250].map((x) => ({ x, z: 146 }))
export const planters = [6430, 6890, 7085, 7280, 7470, 7660, 7880, 8048, 8472, 8650, 8860, 9075, 9290, 9500, 9775, 9995, 10140, 10350].map((x) => ({ x, z: 150 }))
export const tubs = [{ x: 7166, z: -52 }, { x: 7208, z: -44 }, { x: 7452, z: -44 }, { x: 7494, z: -52 }, { x: 8166, z: -200 }, { x: 8354, z: -200 }]
export const neonCrates = [{ x: 7586, z: -112, n: 1 }, { x: 7624, z: -112, n: 2 }, { x: 9560, z: -112, n: 2 }, { x: 9598, z: -112, n: 1 }]
export const bikes: [number, number, string][] = [[7690, -96, '#e9e4f4'], [7722, -96, '#ff7fae'], [8640, -98, '#59e8ff'], [9650, -60, '#ffd45e']]
export const cats: [number, number][] = [[8700, -92], [7940, 112], [9530, 96], [6870, 84]]
/** 兩側廣場的長椅與花圃 */
export const parkSeats = [{ x: 6470, z: 84 }, { x: 6830, z: 36 }, { x: 9800, z: 84 }, { x: 10290, z: 92 }]
export const parkBeds = [{ x: 6420, z: -70 }, { x: 6880, z: -70 }, { x: 9770, z: -76 }, { x: 10070, z: -118 }, { x: 10350, z: 10 }]

/** 中排的店：招牌與店面各佔多寬 */
export const stores = [
  { kind: 'mart', name: '便利商店', x: 6900, w: 232 },
  { kind: 'snack', name: '小吃店', x: 7560, w: 172 },
  { kind: 'tea', name: '手搖飲', x: 8590, w: 204 },
  { kind: 'stew', name: '臺式滷味', x: 9400, w: 188 },
] as const
export const midTrees = [6560, 7230, 7780, 8260, 9130, 9760, 10240].map((x) => ({ x, z: -604 }))
export const midSeats = [6760, 7440, 8420, 9560, 10060].map((x) => ({ x, z: -446 }))
export const midBeds = [6620, 7060, 7660, 8130, 8720, 9240, 9820, 10200].map((x) => ({ x, z: -442 }))
export const midBikes: [number, number][] = [[7070, -606], [7700, -606], [8760, -606], [9590, -606], [10130, -606]]
export const midCats: [number, number][] = [[8350, -470], [9330, -474], [7300, -468]]
/** 走來走去的路人（只是布景）：從哪裡走到哪裡、在哪一排、走多快 */
export const walkers: { from: number; to: number; z: number; speed: number }[] = [
  { from: 6420, to: 7180, z: -500, speed: 44 }, { from: 6900, to: 7700, z: -540, speed: 52 }, { from: 7560, to: 8300, z: -516, speed: 40 },
  { from: 8060, to: 8840, z: -548, speed: 48 }, { from: 8640, to: 9340, z: -506, speed: 56 }, { from: 9240, to: 10260, z: -534, speed: 46 },
]

export const neonStars: [number, number, number][] = [
  [6360, 30, 40], [7624, 108, -112], [7760, 30, 112], [8260, 30, -370], [9260, 30, -380], [10070, 42, 4],
  [7915, 130, -280], [6380, 230, -520], [7990, 230, -580], [9040, 230, -470], [10320, 230, -560], [8640, 30, 60],
]

export const neonHelper = { x: 8084, z: -56 }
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
/** 前排房子中間的開口：石階、大門後的小巷、市集 */
const openings = [
  ...steps.map((x) => [x - STEP_HALF, x + STEP_HALF]),
  [ARCH.x - ARCH.alley, ARCH.x + ARCH.alley],
  [BAZAAR.x - BAZAAR.half, BAZAAR.x + BAZAAR.half],
].sort((a, b) => a[0] - b[0])
/** 前排的房子各佔哪一段 */
export const blocks = (from: number, to: number) => [...openings, [to, to]].map(([x], i) => [i ? openings[i - 1][1] : from, x] as [number, number])

/** 地面多高：中排是高一層的平臺，石階慢慢往上 */
export function neonGround(x: number, z: number) {
  if (z <= BACK) return MID.y
  return z < FRONT && steps.some((s) => Math.abs(x - s) <= STEP_HALF) ? (MID.y * (FRONT - z)) / (FRONT - BACK) : 0
}

const up = (x: number, z: number, w: number, d: number, top: number) => box(x, z, w, d, MID.y + top)
/** 平臺南緣的欄杆；石階口留空。跳得過去，會掉到前排的小巷或市集 */
export const rails = (from: number, to: number) => [...steps, to + STEP_HALF].map((s, i) => [i ? steps[i - 1] + STEP_HALF : from, s - STEP_HALF] as [number, number])
export const neonSolids = [
  // 店面：石階、小巷和市集的地方留空
  ...blocks(NEON.from, NEON.to).map(([x0, x1]) => ({ x0, x1, z0: BACK, z1: FRONT + 4, top: 480 })),
  ...rails(NEON.from, NEON.to).map(([x0, x1]) => ({ x0, x1, z0: BACK - 8, z1: BACK + 2, top: MID.y + 34 })),
  // 中排
  ...midTrees.map((t) => up(t.x, t.z, 46, 22, 150)),
  ...midSeats.map((b) => up(b.x, b.z, 100, 16, 20)),
  ...midBeds.map((b) => up(b.x, b.z, 92, 20, 30)),
  ...midBikes.map(([x, z]) => up(x, z, 60, 18, 30)),
  // 兩側的廣場
  box(BANYAN.x, BANYAN.z, 96, 34, 300),
  box(FOUNTAIN.x, FOUNTAIN.z, FOUNTAIN.r * 2, FOUNTAIN.r, 20),
  box(FOUNTAIN.x, FOUNTAIN.z, FOUNTAIN.r * 1.3, FOUNTAIN.r * 1.7, 20),
  box(FOUNTAIN.x, FOUNTAIN.z, 30, 24, 70),
  ...sakuras.map((t) => box(t.x, t.z, 34, 20, 260)),
  box(PAVILION.x, PAVILION.z, PAVILION.r * 1.95, PAVILION.r, PAVILION.step),
  box(PAVILION.x, PAVILION.z, PAVILION.r * 1.2, PAVILION.r * 1.7, PAVILION.step),
  ...pillars.map((p) => box(PAVILION.x + p.x, PAVILION.z + p.z, 9, 9, 200)),
  ...parkSeats.map((b) => box(b.x, b.z, 100, 16, 20)),
  ...parkBeds.map((b) => box(b.x, b.z, 92, 20, 30)),
  box(TOWER.x, TOWER.z - 50, TOWER.w - 60, 100, 500),
  box(TOWER.x, TOWER.z - 62, TOWER.w, 60, 500),
  ...[-1, 1].map((s) => box(ARCH.x + s * ARCH.half, ARCH.z, 44, 40, 300)),
  ...[-1, 1].map((s) => box(BAZAAR.x + s * 176, BAZAAR.arch, 14, 14, 200)),
  ...[PINNED, NEWS].map((b) => box(b.x, b.z, b.w, 16, b.y + b.h)),
  box(CHAT.x, CHAT.z, CHAT.w, 12, CHAT.y + CHAT.h),
  ...neonGrills.map((g) => box(g.x, g.z, 108, 40, 160)),
  ...stands.map((s) => box(s.x, s.z, 104, 44, 150)),
  ...seats.map((b) => box(b.x, b.z, 100, 16, 20)),
  ...planters.map((p) => box(p.x, p.z, 38, 24, 46)),
  ...tubs.map((p) => box(p.x, p.z, 26, 20, 46)),
  ...neonCrates.map((c) => box(c.x, c.z, 38, 38, 38 * c.n)),
  ...bikes.map(([x, z]) => box(x, z, 18, 46, 30)),
]

/** 雨夜：不跟著真實時間變 */
export const RAIN: Sky = {
  night: 1,
  haze: '#130f36', skyLight: '#a9a2ff', groundLight: '#7a4a78', ambient: 2.1, sun: '#ffd9c4', power: 1.5,
  from: [-320, 520, 620], cast: { x: 0.3, z: -0.4, alpha: 0.32 }, tint: '#e6e0ff', beam: '96, 88, 255', beamAlpha: 0, edge: '10, 6, 34',
}
