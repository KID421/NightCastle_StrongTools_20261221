/** 主街南邊的四個區：Discord 頻道的佈告欄放在哪裡（不含繪圖）。招牌與頻道名稱都來自資料庫（0061） */

export type Zone = 'plaza' | 'harbor' | 'park' | 'guild'

export interface ZoneSpot {
  id: string
  zone: Zone
  zone_name: string
  emoji: string
  name: string
}

/** 每區的中心、入口與可以放佈告欄的位置；位置依序使用 */
export const zones: Record<Zone, { x: number; z: number; color: string; slots: [number, number][] }> = {
  plaza: { x: 735, z: 400, color: '#a8e4ff', slots: [[630, 318], [840, 318], [545, 372], [925, 372], [590, 480], [880, 480]] },
  harbor: { x: 1290, z: 400, color: '#ffd38a', slots: [[1165, 318], [1415, 318], [1085, 388], [1490, 352], [1190, 484], [1385, 484]] },
  park: { x: 2600, z: 405, color: '#ffb3d1', slots: [[2478, 318], [2722, 318], [2400, 385], [2800, 385], [2455, 485], [2745, 485]] },
  guild: { x: 3500, z: 400, color: '#c9b8ff', slots: [[3415, 340], [3330, 425], [3560, 462], [3445, 484], [3672, 484], [3280, 500]] },
}
export const ZONE_KEYS = Object.keys(zones) as Zone[]

/** 公會的舞台帳篷，偏東邊才不會擋住入口 */
export const TENT = { x: 3645, z: 322 }

/** 入口牌樓：橫在主街往南的小路上 */
export const GATE = { z: 272, half: 62, top: 82 }
export const BOARD = { w: 78, h: 58, y: 24 }

export interface Placed<T extends ZoneSpot = ZoneSpot> {
  spot: T
  x: number
  z: number
}

/** 替每個佈告欄找位置；一區放不下的不顯示 */
export function placeSpots<T extends ZoneSpot>(list: T[]): Placed<T>[] {
  return ZONE_KEYS.flatMap((zone) =>
    list
      .filter((s) => s.zone === zone)
      .slice(0, zones[zone].slots.length)
      .map((spot, i) => ({ spot, x: zones[zone].slots[i][0], z: zones[zone].slots[i][1] })),
  )
}
