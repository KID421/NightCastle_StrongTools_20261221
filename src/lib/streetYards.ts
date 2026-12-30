import * as THREE from 'three'
import { bevel, CYAN, DARK, NAVY, paint, slashes, STEEL, type Kit } from './streetKit'
import { BOARD, GATE, HOME_KEYS, homes, zoneInfo, zones, ZONE_KEYS, type Zone } from './streetZones'

/** 佈告欄大道：依資料蓋出來的全像佈告欄，以及各區的霓虹招牌 */

export interface Board {
  x: number
  z: number
  zone: Zone
  zone_name: string
  emoji: string
  name: string
  door: boolean
}

/** 各區招牌的柱子，不隨資料改變 */
export function zonePoles(k: Kit, lights: { x: number; z: number; color: string; size: number }[]) {
  for (const key of ZONE_KEYS) {
    const { x, color, slots } = zones[key]
    for (const s of [-1, 1]) {
      k.box('metal', x + s * GATE.half, 0, GATE.z, 10, GATE.top, 10, STEEL)
      k.box('glow', x + s * GATE.half, 14, GATE.z + 5.6, 2.5, GATE.top - 24, 1, color)
    }
    for (const [sx, sz] of slots) lights.push({ x: sx, z: sz + 26, color, size: 92 })
  }
}

/** 大樓招牌的中心：離地多高、比牆面往前多少 */
export const HOME_SIGN = { y: 97, z: 28 }

const FONT = '"Noto Sans TC", "Microsoft JhengHei", "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'

/** 佈告欄的螢幕：大大的表情加上頻道名稱 */
function screen(b: Board) {
  const { color } = zoneInfo(b.zone)
  return paint(312, 232, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 232)
    g.addColorStop(0, '#0d3346')
    g.addColorStop(1, '#04101c')
    c.fillStyle = g
    c.fillRect(0, 0, 312, 232)
    // 掃描線與網格
    c.globalAlpha = 0.13
    c.fillStyle = color
    for (let y = 0; y < 232; y += 6) c.fillRect(0, y, 312, 2)
    for (let x = 0; x < 312; x += 39) c.fillRect(x, 0, 1, 232)
    c.globalAlpha = 1
    // 切角外框、四角的掃描線與斜紋，和夜城名片一樣
    c.strokeStyle = color
    c.lineWidth = 4
    c.shadowColor = color
    c.shadowBlur = 12
    bevel(c, 5, 5, 302, 222, 22)
    c.stroke()
    c.strokeStyle = CYAN
    c.lineWidth = 5
    c.beginPath()
    for (const [x, y, sx, sy] of [[56, 30, 1, 1], [256, 30, -1, 1], [56, 132, 1, -1], [256, 132, -1, -1]]) {
      c.moveTo(x + 20 * sx, y)
      c.lineTo(x, y)
      c.lineTo(x, y + 20 * sy)
    }
    c.stroke()
    c.shadowBlur = 0
    slashes(c, 252, 206, 11)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = '#fff'
    c.font = `84px ${FONT}`
    c.fillText(b.emoji, 156, 82)
    // 名稱長的分兩行
    const name = [...b.name]
    const lines = name.length <= 7 ? [b.name] : [name.slice(0, 8).join(''), name.length > 16 ? `${name.slice(8, 15).join('')}…` : name.slice(8).join('')]
    c.font = `800 ${lines.length > 1 ? 32 : 44}px ${FONT}`
    c.shadowColor = color
    c.shadowBlur = 14
    lines.forEach((t, i) => c.fillText(t, 156, lines.length > 1 ? 154 + i * 38 : 174, 280))
  })
}

function label(text: string, color: string) {
  return paint(440, 96, (c) => {
    c.fillStyle = NAVY
    c.fillRect(0, 0, 440, 96)
    c.strokeStyle = color
    c.lineWidth = 5
    c.shadowColor = color
    c.shadowBlur = 14
    bevel(c, 6, 6, 428, 84, 20)
    c.stroke()
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = `italic 900 54px ${FONT}`
    c.fillStyle = color
    c.fillText(text, 220, 51, 400)
    c.shadowBlur = 0
    c.globalAlpha = 0.86
    c.fillStyle = '#fff'
    c.fillText(text, 220, 51, 400)
  })
}

function picture(parent: THREE.Object3D, map: THREE.Texture, x: number, y: number, z: number, w: number, h: number) {
  const mat = new THREE.MeshBasicMaterial({ map })
  mat.userData.own = true
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)
  m.position.set(x, y, z)
  parent.add(m)
}

/** 佈告欄，以及有佈告欄的那幾區的招牌 */
export function noticeBoards(k: Kit, parent: THREE.Object3D, list: Board[]) {
  for (const b of list) {
    if (b.door) continue
    const { w, h, y } = BOARD
    const { color } = zoneInfo(b.zone)
    k.at(b.x, 0, b.z, () => {
      // 底座投影上來的螢幕
      k.box('metal', 0, 0, 0, w * 0.7, 6, 16, STEEL)
      k.box('glow', 0, 6, 3, w * 0.56, 2, 6, color)
      for (const s of [-1, 1]) {
        k.box('metal', s * (w / 2 + 2), 0, 0, 7, y + h + 8, 8, '#5b7a92')
        k.box('glow', s * (w / 2 + 2), 10, 4.6, 2, y + h - 8, 1, color)
      }
      k.box('flat', 0, y - 4, 0, w + 4, h + 8, 6, DARK)
      k.box('flat', 0, y + h + 4, 0, w + 14, 6, 14, STEEL)
      k.box('glow', 0, y + h + 5, 7.4, w + 6, 3, 1, color)
      k.card('aura', 0, y + h / 2, 14, 160, color, 0, undefined, 0.28)
    })
    picture(parent, screen(b), b.x, y + h / 2, b.z + 3.6, w - 2, h)
  }
  for (const key of ZONE_KEYS) {
    const name = list.find((b) => b.zone === key)?.zone_name
    if (!name) continue
    const { x, color } = zones[key]
    k.box('metal', x, GATE.top - 4, GATE.z, GATE.half * 2 + 20, 7, 9, STEEL)
    k.box('glow', x, GATE.top + 3, GATE.z, GATE.half * 2 + 10, 2, 5, color)
    k.box('flat', x, GATE.top + 4, GATE.z, 146, 34, 7, DARK)
    k.card('aura', x, GATE.top + 21, GATE.z + 12, 210, color, 0, undefined, 0.3)
    picture(parent, label(name, color), x, GATE.top + 21, GATE.z + 4, 140, 30.5)
  }
  // 大樓的招牌一直都在
  for (const key of HOME_KEYS) {
    const { x, z, label: name, color } = homes[key]
    picture(parent, label(list.find((b) => b.zone === key)?.zone_name ?? name, color), x, HOME_SIGN.y, z + HOME_SIGN.z, 126, 27.5)
  }
}
