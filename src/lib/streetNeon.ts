/**
 * 霓虹街區的地圖：依「夜城街道導覽圖」排的新版街道，永遠是雨夜（不含繪圖，外觀在 streetNeonTown.ts）。
 * 和原版街道、開發大樓的房間在同一個世界，只是排在東邊，所以兩張地圖的人自然看不到彼此，連線方式也不用改
 */
import type { Sky } from './streetClock'

/** 這一段 x 是霓虹街區 */
export const NEON = { from: 6000, to: 11000, x0: 7020, x1: 9720, z0: -316, z1: 172 }
export const inNeon = (x: number) => x >= NEON.from && x < NEON.to

/** 店面的牆；大門後的小巷和市集往裡面凹到 back */
export const FRONT = -140
export const BACK = -330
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

export const neonGrills = [{ x: 7800, z: -92 }, { x: 9100, z: -44 }, { x: 9420, z: -44 }]
/** 市集裡擺著的攤車（只是布景）與預留攤位 */
export const stands = [{ x: 9082, z: -158 }, { x: 9438, z: -158 }, { x: 9082, z: -256 }, { x: 9438, z: -256 }]
export const neonPads: [number, number][] = [[9202, -250], [9318, -250], [9202, -162], [9318, -162]]
export const NEON_PAD = { w: 92, d: 64 }

export const seats = [7560, 7760, 7990, 8106, 8414, 8530, 8760, 8960, 9190, 9390].map((x) => ({ x, z: 146 }))
export const planters = [7470, 7660, 7880, 8048, 8472, 8650, 8860, 9075, 9290, 9500].map((x) => ({ x, z: 150 }))
export const tubs = [{ x: 7166, z: -52 }, { x: 7208, z: -44 }, { x: 7452, z: -44 }, { x: 7494, z: -52 }, { x: 8166, z: -200 }, { x: 8354, z: -200 }]
export const neonCrates = [{ x: 7586, z: -112, n: 1 }, { x: 7624, z: -112, n: 2 }, { x: 9560, z: -112, n: 2 }, { x: 9598, z: -112, n: 1 }]
export const bikes: [number, number, string][] = [[7690, -96, '#e9e4f4'], [7722, -96, '#ff7fae'], [8640, -98, '#59e8ff'], [9650, -60, '#ffd45e']]
export const cats: [number, number][] = [[8700, -92], [7940, 112], [9530, 96]]

export const neonStars: [number, number, number][] = [
  [7060, 30, -60], [7624, 108, -112], [7760, 30, 112], [7990, 30, 30], [8260, 30, -290], [8210, 78, -180],
  [8640, 30, 60], [8960, 30, -100], [9260, 30, -290], [9560, 108, -112], [9690, 30, 120], [9260, 30, 120],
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
const RATIO = (NEON.x1 - NEON.x0) / 4800
export const toNeon = (x: number) => NEON.x0 + x * RATIO
/** 換回資料庫的位置；資料庫（0039）不收 3640–3850，剛好落在裡面時挪到旁邊 */
export function fromNeon(x: number) {
  const at = Math.min(4780, Math.max(20, Math.round((x - NEON.x0) / RATIO)))
  return at < 3640 || at > 3850 ? at : at < 3745 ? 3639 : 3851
}
export const NEON_DECOR_Z = 112
export const noDecor: [number, number][] = [
  [TOWER.x - 80, TOWER.x + 80],
  [PLAZA.x - 110, PLAZA.x + 110],
  [neonGiant.x - 130, neonGiant.x + 130],
]

const box = (x: number, z: number, w: number, d: number, top: number) => ({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, top })
const wall = (x0: number, x1: number) => ({ x0, x1, z0: -900, z1: FRONT + 4, top: 400 })
export const neonSolids = [
  // 店面：小巷和市集的地方留空
  wall(NEON.from, ARCH.x - ARCH.alley),
  wall(ARCH.x + ARCH.alley, BAZAAR.x - BAZAAR.half),
  wall(BAZAAR.x + BAZAAR.half, NEON.to),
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
