import * as THREE from 'three'
import { Kit, type Materials } from './streetKit'
import type { DecorModel } from './streetDecor'
import { HOME_SIGN } from './streetYards'
import { HOME_KEYS, homes, type Home, type HomeKey } from './streetZones'

/** 個人大樓的外觀。一樓和樓上分成兩組：有人走到大樓後面時收起樓上，才看得到自己 */

/** 小鎮共用的零件，從 streetTown 傳進來 */
interface Parts {
  windowAt: (k: Kit, r: () => number, x: number, y: number, z: number, w: number, h: number, shutter?: string, box?: boolean) => void
  doorAt: (k: Kit, x: number, z: number, w: number, h: number, color: string) => void
  lantern: (k: Kit, x: number, y: number, z: number, color?: string, size?: number) => void
  bush: (k: Kit, r: () => number, x: number, y: number, z: number, s: number, flowers?: boolean) => void
}

/** 住在樓上的動物。slide＝在冰上來回滑多遠 */
interface Resident {
  code: string
  x: number
  y: number
  z: number
  size: number
  turn?: number
  slide?: number
}
interface Look {
  ground: (k: Kit, r: () => number, h: Home, p: Parts) => void
  upper: (k: Kit, r: () => number, h: Home, p: Parts) => void
  residents: Resident[]
  /** 飄雪的範圍：寬、高、深 */
  snow?: [number, number, number]
}

const WALL = '#f3f1ec'
const GOLD = '#efc562'
const ICE = '#a9e2ff'
const SNOW = '#f4fbff'
const FLOOR = 84 // 一樓的高度

/** 貓貓的豪宅：白牆金邊、冰藍色塔樓，兩層露台是溜冰場與冰池，屋頂是長了貓耳朵的冰屋 */
const maomao: Look = {
  ground(k, r, { w, d }, { windowAt, doorAt, lantern, bush }) {
    k.box('stone', 0, 0, -d / 2, w + 8, 16, d + 8, '#d9d6d6')
    k.box('plaster', 0, 14, -d / 2, w, FLOOR - 14, d, WALL)
    k.box('flat', 0, FLOOR - 6, -d / 2, w + 10, 8, d + 10, GOLD)
    k.box('flat', 0, FLOOR + 2, -d / 2, w, 1, d, '#dcecf4')
    doorAt(k, 0, 2, 42, 58, '#2f6f9c')
    k.box('flat', 0, 6, 7, 2, 58, 2, GOLD)
    for (const s of [-1, 1]) {
      windowAt(k, r, s * 72, 32, 2, 36, 36)
      for (const z of [-d * 0.3, -d * 0.7]) k.at((s * w) / 2, 0, z, () => windowAt(k, r, 0, 36, 0, 26, 32), (s * Math.PI) / 2)
      // 塔樓的下半部
      k.cyl('stone', s * (w / 2 - 14), 0, -22, 31, 28, 18, 14, '#d2d0d4')
      k.cyl('plaster', s * (w / 2 - 14), 18, -22, 26, 26, FLOOR - 18, 14, WALL)
      // 門廊的圓柱
      k.box('stone', s * 40, 0, 21, 16, 8, 16, '#e4dfd6')
      k.cyl('plaster', s * 40, 8, 21, 6, 5, 66, 12, '#fffdf6')
      k.cyl('flat', s * 40, 8, 21, 7.5, 7.5, 4, 12, GOLD)
      k.cyl('flat', s * 40, 70, 21, 6, 8.5, 6, 12, GOLD)
      lantern(k, s * 31, 46, 9, '#ffe6ac', 0.8)
      // 紅毯兩側的金色柱子與繩子
      for (const z of [40, 72]) {
        k.cyl('flat', s * 25, 0, z, 4.5, 4.5, 2, 10, '#c79a3c')
        k.cyl('flat', s * 25, 2, z, 1.5, 1.5, 20, 8, GOLD)
        k.cyl('flat', s * 25, 22, z, 3, 1, 4, 8, GOLD)
      }
      k.box('flat', s * 25, 16, 56, 2, 2.4, 31, '#b32f45')
      bush(k, r, s * (w / 2 + 20), 0, -30, 1, true)
    }
    k.box('flat', 0, 0, 44, 40, 1.8, 78, '#b8324a')
    for (const s of [-1, 1]) k.box('flat', s * 18, 0, 44, 2, 2.2, 78, GOLD)
    // 門廊與招牌的底板
    k.box('plaster', 0, 76, 13, 100, 6, 32, '#fffdf6')
    k.box('plank', 0, HOME_SIGN.y - 17, HOME_SIGN.z - 4, 134, 34, 7, '#6b4430')
  },
  upper(k, r, { w, d }, { windowAt }) {
    /** 露台：地面、欄杆 */
    const deck = (y: number, wide: number, front: number, back: number, color: string) => {
      k.box('flat', 0, y, (front + back) / 2, wide, 3, front - back, color)
      const n = Math.round(wide / 15)
      for (let i = 0; i <= n; i++) k.cyl('flat', -wide / 2 + (i / n) * wide, y + 3, front - 3, 2.6, 1.8, 12, 6, '#fffdf6')
      k.box('flat', 0, y + 15, front - 3, wide + 4, 3, 6, GOLD)
    }
    const icicles = (y: number, wide: number, z: number) => {
      for (let x = -wide / 2 + 5; x < wide / 2; x += 9 + r() * 8) {
        const long = 6 + r() * 11
        k.cyl('flat', x, y - long, z, 0.3, 2.2, long, 5, '#dff4ff')
      }
    }
    // 二樓
    deck(FLOOR + 3, w - 56, 2, -32, '#cfeeff')
    k.box('plaster', 0, FLOOR, -30 - (d - 34) / 2, w - 26, 62, d - 34, WALL)
    for (const x of [-68, 68]) windowAt(k, r, x, 98, -28, 30, 36)
    k.box('flat', 0, 145, -30 - (d - 34) / 2, w - 18, 6, d - 26, GOLD)
    icicles(145, w - 60, -26)
    // 正中央會發亮的魚
    k.at(-3, 121, -27, () => {
      k.box('flat', 3, -21, 0, 92, 42, 4, '#24557c')
      const pts = Array.from({ length: 18 }, (_, i) => [Math.cos((i / 18) * Math.PI * 2) * 25, Math.sin((i / 18) * Math.PI * 2) * 13])
      pts.forEach(([x, y], i) => {
        const [bx, by] = pts[(i + 1) % 18]
        k.tri('glow', [0, 0, 3], [x, y, 3], [bx, by, 3], '#8fe4ff')
      })
      k.tri('glow', [20, 0, 3], [40, -13, 3], [40, 13, 3], '#8fe4ff')
      k.box('flat', -14, 2, 3, 5, 5, 2, '#24557c')
      for (const x of [-4, 5]) k.box('flat', x, -7, 3, 2, 14, 1.2, '#4aa6cc')
      k.card('halo', 3, 0, 14, 130, '#2f6d8c')
    })
    // 三樓
    deck(151, w - 66, -28, -68, '#e9f8ff')
    k.box('flat', 0, 154, -49, w - 96, 1.2, 25, '#69c3e6')
    k.box('plaster', 0, 146, -66 - (d - 74) / 2, w - 76, 52, d - 74, WALL)
    for (const x of [-56, 0, 56]) windowAt(k, r, x, 162, -64, 30, 28)
    k.box('flat', 0, 197, -66 - (d - 74) / 2, w - 66, 6, d - 64, GOLD)
    icicles(197, w - 72, -60)
    k.box('flat', 0, 203, -66 - (d - 74) / 2, w - 74, 3, d - 72, SNOW)
    // 冰屋
    k.at(0, 205, -108, () => {
      const dome = [[42, 0], [40, 13], [33, 26], [21, 36], [0, 42]]
      dome.slice(0, -1).forEach(([a, y], i) => k.cyl('stone', 0, y, 0, a, dome[i + 1][0], dome[i + 1][1] - y, 16, i % 2 ? '#e3f5ff' : '#ffffff'))
      for (const [a, y] of dome.slice(1, -1)) k.cyl('flat', 0, y - 0.8, 0, a + 0.7, a + 0.5, 1.4, 16, '#a5d5ea')
      k.box('stone', 0, 0, 40, 30, 24, 16, '#ffffff')
      k.box('flat', 0, 24, 40, 24, 4, 17, '#d4eefb')
      k.box('glow', 0, 0, 48.4, 17, 19, 1, '#ffd98a')
      // 貓耳朵
      for (const s of [-1, 1])
        k.at(s * 24, 28, 2, () => {
          k.cyl('flat', 0, 0, 0, 13, 0, 25, 4, '#f7fcff')
          k.tri('flat', [-6, 5, 10], [6, 5, 10], [0, 18, 4.5], '#ffa9b8')
        }, -s * 0.35, 'z')
    })
    for (const s of [-1, 1]) {
      // 塔樓：冰藍色尖頂與旗子
      k.at(s * (w / 2 - 14), 0, -22, () => {
        k.cyl('plaster', 0, FLOOR, 0, 26, 26, 72, 14, WALL)
        k.cyl('flat', 0, FLOOR - 4, 0, 29, 29, 8, 14, GOLD)
        k.cyl('flat', 0, 152, 0, 27, 31, 6, 14, GOLD)
        k.cyl('shingle', 0, 158, 0, 35, 0, 62, 14, ICE)
        k.cyl('flat', 0, 157, 0, 36, 33, 4, 14, SNOW)
        k.box('flat', 0, 106, 25, 17, 34, 5, GOLD)
        k.box('glow', 0, 109, 26, 12, 28, 5, '#ffdc92')
        k.box('flat', 0, 216, 0, 2, 26, 2, GOLD)
        k.tri('flat', [1, 229, 0], [23, 234, 0], [1, 241, 0], s < 0 ? '#8fdcff' : '#ffb3c4')
      })
      // 屋頂的雪堆與聖誕樹般的小松樹
      k.cyl('flat', s * 68, 206, -100, 12, 3, 9, 9, SNOW)
      for (const [y, q] of [[206, 13], [217, 10], [227, 7]]) k.cyl('flat', s * 68, y, -118, q, 1, 15, 8, '#4f9a83')
    }
  },
  residents: [
    { code: 'kitty', x: 58, y: FLOOR + 5, z: -12, size: 0.6, turn: -0.3 },
    { code: 'penguin', x: -30, y: FLOOR + 5, z: -14, size: 0.55, slide: 38 },
    { code: 'penguin', x: 28, y: 155, z: -42, size: 0.55, slide: 40 },
    { code: 'kitty', x: -66, y: 154, z: -40, size: 0.6, turn: 0.35 },
    { code: 'penguin', x: -42, y: 206, z: -78, size: 0.55, turn: 0.2 },
    { code: 'kitty', x: 44, y: 206, z: -80, size: 0.55, turn: -0.2 },
  ],
  snow: [270, 270, 190],
}

const looks: Record<HomeKey, Look> = { maomao }

/** 蓋好所有大樓；update 每一格呼叫，at 是自己站的位置 */
export function buildHomes(scene: THREE.Scene, k: Kit, r: () => number, mats: Materials, parts: Parts, makeDecor: (code: string) => DecorModel | null) {
  const built = HOME_KEYS.map((key) => {
    const h = homes[key]
    const look = looks[key]
    k.at(h.x, 0, h.z, () => look.ground(k, r, h, parts))
    const upper = new THREE.Group()
    upper.position.set(h.x, 0, h.z)
    const uk = new Kit()
    look.upper(uk, r, h, parts)
    uk.build(mats, upper)
    const residents = look.residents.flatMap((who) => {
      const model = makeDecor(who.code)
      if (!model) return []
      model.group.position.set(who.x, who.y, who.z)
      model.group.scale.setScalar(who.size)
      model.group.rotation.y = who.turn ?? 0
      upper.add(model.group)
      return [{ who, model }]
    })
    let snow: THREE.Points | null = null
    if (look.snow) {
      const [w, tall, d] = look.snow
      const at = Array.from({ length: 110 }, () => [(r() - 0.5) * w, r() * tall, -r() * d + 20]).flat()
      const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
      snow = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#ffffff', size: 4, transparent: true, opacity: 0.85, depthWrite: false }))
      upper.add(snow)
    }
    scene.add(upper)
    return { h, look, upper, residents, snow }
  })

  return (now: number, dt: number, at: { x: number; z: number }) => {
    for (const { h, look, upper, residents, snow } of built) {
      upper.visible = !(at.z < h.z - h.d && at.z > h.z - h.d - 260 && Math.abs(at.x - h.x) < h.w / 2 + 30)
      if (!upper.visible || Math.abs(at.x - h.x) > 1000) continue
      residents.forEach(({ who, model }, i) => {
        model.update(now + i * 777, 1e6)
        if (!who.slide) return
        // 滑到底再滑回來，身體轉向前進的方向
        const t = now / 2600 + i * 1.7
        model.group.position.x = who.x + Math.sin(t) * who.slide
        model.group.rotation.y = Math.tanh(Math.cos(t) * 4) * 1.05
      })
      if (!snow || !look.snow || !dt) continue
      const pos = snow.geometry.getAttribute('position')
      for (let n = 0; n < pos.count; n++) {
        const y = pos.getY(n) - dt * (20 + (n % 7) * 4)
        pos.setY(n, y < 0 ? y + look.snow[1] : y)
        pos.setX(n, pos.getX(n) + Math.sin(now / 900 + n) * dt * 7)
      }
      pos.needsUpdate = true
    }
  }
}
