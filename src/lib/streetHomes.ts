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
  /** 會動的東西；回傳每一格要做的事 */
  moving?: (upper: THREE.Group) => (now: number) => void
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

/** 開發大樓：台北 101 一節一節往外展開的塔身，中間是《獵人》天空競技場那樣的空中擂台 */
const JADE = '#5fae9f'
const DEEP = '#3f8579'
const tower: Look = {
  ground(k, r, { w, d }, { doorAt, windowAt, lantern, bush }) {
    k.box('stone', 0, 0, -d / 2, w + 8, 18, d + 8, '#cbbfa9')
    k.box('plaster', 0, 16, -d / 2, w, FLOOR - 16, d, '#efe3cb')
    k.box('flat', 0, FLOOR - 6, -d / 2, w + 12, 8, d + 12, GOLD)
    k.box('flat', 0, FLOOR + 2, -d / 2, w, 1, d, '#cfe2d6')
    doorAt(k, 0, 2, 50, 60, '#2c6f66')
    k.box('flat', 0, 6, 7, 2, 60, 2, GOLD)
    for (const s of [-1, 1]) {
      for (const x of [58, 94]) windowAt(k, r, s * x, 30, 2, 24, 40)
      for (const z of [-d * 0.2, -d * 0.5, -d * 0.8]) k.at((s * w) / 2, 0, z, () => windowAt(k, r, 0, 34, 0, 28, 36), (s * Math.PI) / 2)
      // 門口的石柱
      k.box('stone', s * 44, 0, 24, 18, 10, 18, '#d9ccb4')
      k.cyl('stone', s * 44, 10, 24, 7, 6, 64, 10, '#efe3cb')
      k.cyl('flat', s * 44, 70, 24, 7, 10, 7, 10, GOLD)
      lantern(k, s * 34, 48, 9, '#c8ffe6', 0.8)
      bush(k, r, s * (w / 2 - 16), 0, 16, 0.8, true)
      bush(k, r, s * (w / 2 + 20), 0, -30, 1, false)
    }
    for (const [y, q] of [[0, 1], [4, 0.82]]) k.box('stone', 0, y, 18, 96 * q, 5, 38 * q, '#ddd0b8')
    k.box('plaster', 0, 76, 14, 112, 6, 34, '#efe3cb')
    k.box('plank', 0, HOME_SIGN.y - 17, HOME_SIGN.z - 4, 134, 34, 7, '#6b4430')
  },
  upper(k, r, { d }, { lantern }) {
    const mid = -d / 2
    /** 上下寬度不同的方形塔身，四面都有一排排亮著的窗 */
    const block = (y: number, h: number, low: number, high: number, rows: number) => {
      for (let side = 0; side < 4; side++)
        k.at(0, 0, mid, () => {
          k.quad('plaster', [-low, y, low], [low, y, low], [high, y + h, high], [-high, y + h, high], JADE, [0.82, 0.82, 1, 1])
          const at = (u: number, v: number, out: number): [number, number, number] => {
            const q = low + (high - low) * v
            return [u * q, y + h * v, q + out]
          }
          // 樑與柱
          for (const u of [-0.98, -0.5, 0, 0.5, 0.98]) k.quad('flat', at(u - 0.025, 0, 1), at(u + 0.025, 0, 1), at(u + 0.025, 1, 1), at(u - 0.025, 1, 1), DEEP)
          for (let row = 0; row < rows; row++)
            for (let i = 0; i < 4; i++) {
              const [u0, v0] = [-0.94 + i * 0.48, (row + 0.22) / rows]
              const v1 = (row + 0.8) / rows
              const lit = r() < 0.72
              k.quad(lit ? 'glow' : 'flat', at(u0, v0, 1.4), at(u0 + 0.4, v0, 1.4), at(u0 + 0.4, v1, 1.4), at(u0, v1, 1.4), lit ? (r() < 0.25 ? '#c9fff0' : '#ffd98a') : '#2f6a63', [0.85, 0.85, 1, 1])
            }
        }, (side * Math.PI) / 2)
      k.box('flat', 0, y + h, mid, high * 2 + 6, 4, high * 2 + 6, GOLD)
      k.box('shingle', 0, y + h + 4, mid, high * 2 + 2, 1.5, high * 2 + 2, '#4d8f84')
      // 四個角的如意飾
      for (const x of [-1, 1]) for (const z of [-1, 1]) k.cyl('flat', x * (high + 2), y + h + 5, mid + z * (high + 2), 4, 1, 9, 6, '#ffe39a')
    }
    // 底部往內收的塔座，正面有一枚古錢
    block(FLOOR, 92, 84, 60, 3)
    k.at(0, FLOOR + 48, mid + 74, () => {
      k.cyl('flat', 0, 0, 0, 21, 21, 5, 22, GOLD)
      k.cyl('flat', 0, 5, 0, 16, 16, 1, 22, '#c98f2c')
      k.box('flat', 0, 5, 0, 13, 3, 13, GOLD)
      k.box('flat', 0, 7, 0, 7, 2, 7, DEEP)
    }, Math.PI / 2 - 0.25, 'x')
    // 往外展開的竹節
    let y = FLOOR + 97
    for (let i = 0; i < 5; i++, y += 59) block(y, 54, 55, 65, 2)
    // 天空競技場：圓形擂台、柱子與旗子
    const ring = y
    k.cyl('stone', 0, ring, mid, 58, 104, 20, 24, '#d8c8a6')
    k.cyl('stone', 0, ring + 20, mid, 108, 108, 8, 24, '#efe0bd')
    k.cyl('flat', 0, ring + 28, mid, 98, 98, 1, 24, '#d99a62')
    k.cyl('flat', 0, ring + 28, mid, 109, 109, 3, 24, GOLD)
    for (let i = 0; i < 16; i++) {
      const a = ((i + 0.5) / 16) * Math.PI * 2
      const [x, z] = [Math.sin(a) * 102, mid + Math.cos(a) * 102]
      k.cyl('stone', x, ring + 31, z, 4, 3.4, 26, 7, '#f3e6c8')
      if (i % 2) k.cyl('glow', x, ring + 57, z, 3, 5, 8, 7, '#ffb347')
      else {
        k.box('flat', x, ring + 57, z, 1.6, 26, 1.6, '#6b4430')
        k.tri('flat', [x, ring + 68, z], [x + 19, ring + 74, z], [x, ring + 82, z], i % 4 ? '#e2475a' : '#6a5ae0')
      }
    }
    // 擂台上方的塔身越來越細
    block(ring + 29, 48, 41, 49, 2)
    block(ring + 82, 45, 34, 41, 2)
    block(ring + 132, 40, 26, 32, 2)
    const top = ring + 177
    k.cyl('flat', 0, top, mid, 24, 18, 12, 12, JADE)
    k.cyl('flat', 0, top + 12, mid, 15, 10, 14, 12, GOLD)
    k.cyl('flat', 0, top + 26, mid, 6, 1.4, 74, 8, '#e9d9a6')
    for (const [q, h] of [[9, 34], [7, 50], [5, 66]]) k.cyl('flat', 0, top + h, mid, q, q, 3, 10, GOLD)
    // 外牆電梯的軌道
    for (const x of [-9, 9]) k.box('flat', x, FLOOR, 2, 2.5, ring - FLOOR + 4, 2.5, GOLD)
    for (let q = FLOOR + 30; q < ring; q += 59) k.box('flat', 0, q, -14, 20, 3, 34, DEEP)
    for (const s of [-1, 1]) lantern(k, s * 70, FLOOR + 3, -12, '#c8ffe6', 1)
  },
  residents: [
    { code: 'penguin', x: -62, y: 507, z: -36, size: 0.5, turn: 0.4 },
    { code: 'kitty', x: 62, y: 507, z: -36, size: 0.5, turn: -0.4 },
  ],
  moving(upper) {
    const box = new THREE.Group()
    const cab = new THREE.Mesh(new THREE.BoxGeometry(17, 24, 13), new THREE.MeshBasicMaterial({ color: '#d5fff2' }))
    const lid = new THREE.Mesh(new THREE.BoxGeometry(20, 4, 16), new THREE.MeshLambertMaterial({ color: GOLD }))
    lid.position.y = 14
    box.add(cab, lid)
    box.position.z = 8
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(5, 12, 8), new THREE.MeshBasicMaterial({ color: '#ff6a5a' }))
    beacon.position.set(0, 758, -100)
    upper.add(box, beacon)
    return (now) => {
      // 上去停一下、下來停一下
      const t = (Math.sin(now / 3200) * 1.3 + 1) / 2
      box.position.y = 104 + Math.min(1, Math.max(0, t)) * 342
      beacon.scale.setScalar(0.8 + Math.max(0, Math.sin(now / 420)) * 0.7)
    }
  },
}

const looks: Record<HomeKey, Look> = { maomao, tower }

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
    return { h, look, upper, residents, snow, move: look.moving?.(upper) }
  })

  return (now: number, dt: number, at: { x: number; z: number }) => {
    for (const { h, look, upper, residents, snow, move } of built) {
      upper.visible = !(at.z < h.z - h.d && at.z > h.z - h.d - h.behind && Math.abs(at.x - h.x) < h.w / 2 + 30)
      if (!upper.visible || Math.abs(at.x - h.x) > 1000) continue
      move?.(now)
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
