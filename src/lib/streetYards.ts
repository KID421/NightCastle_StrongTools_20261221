import * as THREE from 'three'
import { paint, type Kit } from './streetKit'
import { BOARD, GATE, HOME_KEYS, homes, TENT, zoneInfo, zones, ZONE_KEYS, type Zone } from './streetZones'

/** 主街南邊四區的東西：噴水池、旋轉木馬、舞台帳篷，以及依資料蓋出來的佈告欄與牌樓 */

const WOOD = '#8a5a3c'
const DARK = '#6b4430'
const TRIM = '#f0d9a8'

/** 小鎮共用的零件，從 streetTown 傳進來 */
interface Parts {
  bush: (k: Kit, r: () => number, x: number, y: number, z: number, s: number, flowers?: boolean) => void
  lantern: (k: Kit, x: number, y: number, z: number, color?: string, size?: number) => void
  awning: (k: Kit, x: number, y: number, z: number, w: number, depth: number, drop: number, colors: [string, string]) => void
}

export interface Board {
  x: number
  z: number
  zone: Zone
  zone_name: string
  emoji: string
  name: string
  door: boolean
}

/** 不隨資料改變的部分 */
export function yards(k: Kit, r: () => number, { bush, lantern, awning }: Parts) {
  // 廣場：噴水池
  const p = zones.plaza
  k.at(p.x, 0, p.z, () => {
    k.cyl('stone', 0, 0, 0, 46, 46, 16, 16, '#d8cbb2')
    k.cyl('flat', 0, 16, 0, 49, 49, 4, 16, '#efe2c8')
    k.cyl('flat', 0, 20, 0, 41, 41, 0.6, 16, '#5fa9b8')
    k.cyl('stone', 0, 14, 0, 9, 7, 26, 10, '#cbbda2')
    k.cyl('stone', 0, 40, 0, 6, 23, 8, 12, '#e6d8bc')
    k.cyl('flat', 0, 48, 0, 20, 20, 0.6, 12, '#7cc3cf')
    k.cyl('stone', 0, 48, 0, 4, 3, 14, 8, '#cbbda2')
    k.cyl('flat', 0, 62, 0, 7, 0, 10, 8, '#f0c860')
    // 落下來的水
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2
      k.box('flat', Math.sin(a) * 24, 21, Math.cos(a) * 24, 2.4, 25, 2.4, '#bfe6ea')
    }
  })
  // 遊樂園：旋轉木馬的底座與屋頂，馬在另一組會轉的模型
  const c = zones.park
  k.at(c.x, 0, c.z, () => {
    k.cyl('plank', 0, 0, 0, 68, 68, 8, 20, '#b8405a')
    k.cyl('flat', 0, 8, 0, 65, 65, 2, 20, '#f3e3c3')
    k.cyl('flat', 0, 10, 0, 13, 13, 84, 12, '#f6d98a')
    k.cyl('glow', 0, 86, 0, 66, 66, 4, 20, '#ffdf96')
    k.cyl('flat', 0, 90, 0, 71, 71, 8, 20, '#b8405a')
    const cap = 16
    for (let i = 0; i < cap; i++) {
      const [a, b] = [(i / cap) * Math.PI * 2, ((i + 1) / cap) * Math.PI * 2]
      k.tri('flat', [Math.sin(a) * 72, 98, Math.cos(a) * 72], [Math.sin(b) * 72, 98, Math.cos(b) * 72], [0, 138, 0], i % 2 ? '#fff3dc' : '#e0637e')
    }
    k.cyl('flat', 0, 134, 0, 5, 0, 18, 8, '#f0c860')
  })
  // 公會：帳篷與舞台
  k.at(TENT.x, 0, TENT.z, () => {
    k.box('plaster', 0, 0, -26, 184, 88, 4, '#5a4a86')
    for (const s of [-1, 1]) {
      k.box('plank', s * 92, 0, 28, 8, 112, 8, WOOD, true)
      k.box('plank', s * 92, 0, -28, 8, 92, 8, WOOD, true)
      k.box('flat', s * 80, 0, 24, 18, 92, 3, '#7a5fc0')
    }
    awning(k, 0, 132, -30, 206, 72, 24, ['#6f56c9', '#f0d9a8'])
    k.box('plank', 0, 98, 32, 192, 9, 6, DARK)
    for (const x of [-60, -20, 20, 60]) lantern(k, x, 78, 32, '#ffdca0', 0.8)
  })
  k.box('plank', TENT.x, 0, TENT.z + 30, 158, 14, 74, '#b07a4c')
  k.box('flat', TENT.x, 14, TENT.z + 30, 162, 2, 78, '#d9a870')
  // 港口：漁網架與木桶
  for (const [x, z] of [[1522, 330], [1500, 352], [1090, 462]]) {
    k.cyl('plank', x, 0, z, 13, 13, 30, 10, '#a06a42')
    for (const y of [6, 21]) k.cyl('flat', x, y, z, 13.8, 13.8, 3, 10, '#55504e')
  }
  // 牌樓的柱子
  for (const key of ZONE_KEYS)
    for (const s of [-1, 1]) {
      const x = zones[key].x + s * GATE.half
      k.box('stone', x, 0, GATE.z, 20, 14, 20, '#cfc2ac')
      k.box('plank', x, 14, GATE.z, 10, GATE.top - 14, 10, WOOD, true)
      lantern(k, x, GATE.top - 34, GATE.z + 12, '#ffd98a', 0.8)
      bush(k, r, x + s * 22, 0, GATE.z + 4, 0.8, true)
    }
  // 各區邊上的花叢
  for (const key of ZONE_KEYS)
    for (const [dx, dz] of [[-225, 50], [225, 40], [-205, -70], [205, -66], [-120, 118], [130, 116]]) {
      if (key === 'harbor' && dx > 0) continue
      bush(k, r, zones[key].x + dx, 0, zones[key].z + dz, 0.9 + r() * 0.4, true)
    }
}

/** 旋轉木馬的馬（中心是原點） */
export function horses(k: Kit) {
  const coats = ['#fff6e6', '#e8b06a', '#f4c6d2', '#b9d4ee', '#d9c2f0', '#f6e08e']
  coats.forEach((coat, i) =>
    k.at(0, 0, 0, () => {
      const y = 26 + (i % 2) * 8
      k.cyl('flat', 48, 10, 0, 1.4, 1.4, 78, 6, '#f0c860')
      k.box('flat', 48, y, 0, 9, 11, 25, coat)
      k.box('flat', 48, y + 7, 13, 7, 15, 8, coat)
      k.box('flat', 48, y + 17, 18, 6, 7, 13, coat)
      k.box('flat', 48, y + 10, 8, 3, 15, 5, '#7a4c33')
      k.box('flat', 48, y + 10, -1, 11, 3, 11, '#c9405a')
      k.box('flat', 48, y + 1, -14, 3, 11, 4, '#7a4c33')
      for (const [lx, lz] of [[-3, 9], [3, 9], [-3, -9], [3, -9]]) k.box('flat', 48 + lx, y - 13, lz, 3, 14, 3, coat)
    }, (i / coats.length) * Math.PI * 2),
  )
}

/** 大樓招牌的中心：離地多高、比牆面往前多少 */
export const HOME_SIGN = { y: 97, z: 28 }

const FONT = '"Noto Sans TC", "Microsoft JhengHei", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'

/** 佈告欄上的紙：大大的表情加上頻道名稱 */
function sheet(b: Board) {
  return paint(312, 232, (c) => {
    c.fillStyle = '#c99a64'
    c.fillRect(0, 0, 312, 232)
    c.fillStyle = 'rgba(80, 45, 25, 0.16)'
    for (let i = 0; i < 260; i++) c.fillRect((i * 97) % 312, (i * 57) % 232, 3, 3)
    c.save()
    c.translate(156, 116)
    c.rotate(-0.012)
    c.fillStyle = 'rgba(50, 25, 20, 0.35)'
    c.fillRect(-138, -97, 284, 204)
    c.fillStyle = '#fff8e6'
    c.fillRect(-142, -102, 284, 204)
    c.fillStyle = zoneInfo(b.zone).color
    c.fillRect(-142, -102, 284, 14)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = '#4a2f24'
    c.font = `86px ${FONT}`
    c.fillText(b.emoji, 0, -26)
    // 名稱長的分兩行
    const name = [...b.name]
    const lines = name.length <= 7 ? [b.name] : [name.slice(0, 8).join(''), name.length > 16 ? `${name.slice(8, 15).join('')}…` : name.slice(8).join('')]
    c.font = `800 ${lines.length > 1 ? 32 : 44}px ${FONT}`
    lines.forEach((t, i) => c.fillText(t, 0, lines.length > 1 ? 44 + i * 36 : 62, 264))
    c.restore()
    for (const x of [30, 282]) {
      c.fillStyle = '#c9405a'
      c.beginPath()
      c.arc(x, 24, 8, 0, 7)
      c.fill()
    }
  })
}

function label(text: string, color: string) {
  return paint(440, 96, (c) => {
    c.fillStyle = '#4a2f24'
    c.fillRect(0, 0, 440, 96)
    c.fillStyle = '#5e3d2d'
    for (let i = 0; i < 3; i++) c.fillRect(0, i * 32 + 2, 440, 27)
    c.strokeStyle = '#d9a94e'
    c.lineWidth = 6
    c.strokeRect(5, 5, 430, 86)
    c.fillStyle = color
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = `800 56px ${FONT}`
    c.shadowColor = 'rgba(0, 0, 0, 0.6)'
    c.shadowOffsetY = 4
    c.fillText(text, 220, 51, 400)
  })
}

function picture(parent: THREE.Object3D, map: THREE.Texture, x: number, y: number, z: number, w: number, h: number) {
  const mat = new THREE.MeshBasicMaterial({ map, color: '#fff4e2' })
  mat.userData.own = true
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)
  m.position.set(x, y, z)
  parent.add(m)
}

/** 佈告欄，以及有佈告欄的那幾區的牌樓招牌 */
export function noticeBoards(k: Kit, parent: THREE.Object3D, list: Board[]) {
  for (const b of list) {
    if (b.door) continue
    const { w, h, y } = BOARD
    k.at(b.x, 0, b.z, () => {
      for (const s of [-1, 1]) {
        k.box('stone', s * (w / 2 - 3), 0, 0, 14, 7, 14, '#c4b69c')
        k.box('plank', s * (w / 2 - 3), 6, 0, 7, y + h + 4, 7, WOOD, true)
      }
      k.box('plank', 0, y - 4, 0, w + 6, h + 8, 6, DARK)
      k.box('flat', 0, y - 6, 3, w + 10, 4, 8, TRIM)
      // 小屋頂
      const top = y + h
      k.slab('shingle', [-w / 2 - 12, top + 4, 17], [w / 2 + 12, top + 4, 17], [w / 2 + 12, top + 22, 0], [-w / 2 - 12, top + 22, 0], 4, '#c4502f', '#7a4c33')
      k.slab('shingle', [w / 2 + 12, top + 4, -17], [-w / 2 - 12, top + 4, -17], [-w / 2 - 12, top + 22, 0], [w / 2 + 12, top + 22, 0], 4, '#c4502f', '#7a4c33')
    })
    picture(parent, sheet(b), b.x, y + h / 2, b.z + 3.6, w - 2, h)
  }
  for (const key of ZONE_KEYS) {
    const name = list.find((b) => b.zone === key)?.zone_name
    if (!name) continue
    const { x, color } = zones[key]
    k.box('plank', x, GATE.top - 4, GATE.z, GATE.half * 2 + 34, 9, 12, WOOD)
    k.box('plank', x, GATE.top + 34, GATE.z, GATE.half * 2 + 10, 6, 10, WOOD)
    k.box('plank', x, GATE.top + 5, GATE.z, 118, 30, 6, DARK)
    picture(parent, label(name, color), x, GATE.top + 20, GATE.z + 3.6, 126, 27.5)
  }
  // 大樓的招牌一直都在
  for (const key of HOME_KEYS) {
    const { x, z, label: name, color } = homes[key]
    picture(parent, label(list.find((b) => b.zone === key)?.zone_name ?? name, color), x, HOME_SIGN.y, z + HOME_SIGN.z, 126, 27.5)
  }
}
