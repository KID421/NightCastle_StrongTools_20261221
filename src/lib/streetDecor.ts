import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Kit, paint, rng, type Materials } from './streetKit'

/** 成員擺在街上的裝飾：和房子同一套材質的 3D 模型。原點在底部中央，正面朝鏡頭 */

const WOOD = '#8a5a3c'
const GOLD = '#f0c050'
const FONT = '"Noto Sans TC", "Microsoft JhengHei", sans-serif'

export interface DecorModel {
  group: THREE.Group
  /** age＝互動後過了幾毫秒 */
  update: (now: number, age: number) => void
  remove: () => void
}

type Move = (g: THREE.Group, part: (name: string) => THREE.Object3D, now: number, age: number) => void
interface Kind {
  build: (g: THREE.Group) => void
  move: Move
}

export function createDecors(mats: Materials) {
  const lamb = (color: string, emissive = '#000000') => new THREE.MeshLambertMaterial({ color, emissive })
  const add = (to: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.castShadow = m.receiveShadow = true
    to.add(m)
    return m
  }
  const kit = (to: THREE.Object3D, draw: (k: Kit) => void) => {
    const k = new Kit()
    draw(k)
    k.build(mats, to)
  }
  /** 很多顆球合成一個模型，數量多的動物才不會拖慢畫面 */
  const lump = (to: THREE.Object3D, list: [color: string, geo: THREE.BufferGeometry, x: number, y: number, z: number, turn?: [number, number, number]][]) => {
    const parts = list.map(([color, geo, x, y, z, turn = [0, 0, 0]]) => {
      const g = geo.rotateX(turn[0]).rotateY(turn[1]).rotateZ(turn[2]).translate(x, y, z)
      const c = new THREE.Color(color)
      const n = g.getAttribute('position').count
      return g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3))
    })
    add(to, mergeGeometries(parts), mats.flat)
    parts.forEach((g) => g.dispose())
  }
  const part = (to: THREE.Object3D, name: string, x: number, y: number, z: number) => {
    const g = new THREE.Group()
    g.name = name
    g.position.set(x, y, z)
    to.add(g)
    return g
  }
  const ball = (r: number, x = 1, y = 1, z = 1) => new THREE.SphereGeometry(r, 20, 14).scale(x, y, z)
  const plate = (w: number, h: number, map: THREE.Texture) => {
    map.magFilter = THREE.NearestFilter
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map }))
  }
  const words = (w: number, h: number, text: string, back: string, color: string, size: number) =>
    paint(w, h, (c) => {
      c.fillStyle = back
      c.fillRect(0, 0, w, h)
      c.fillStyle = color
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.font = `900 ${size}px ${FONT}`
      c.fillText(text, w / 2, h / 2 + 2, w - 8)
    })
  /** 剛互動時是 1，慢慢降到 0 */
  const energy = (age: number, ms = 1500) => Math.max(0, 1 - age / ms) ** 1.5

  // ---------- 電玩機台的畫面：平常展示、有人玩的時候 ----------
  const screens = [0, 1].map((mode) => {
    const c = document.createElement('canvas')
    c.width = 48
    c.height = 36
    const map = new THREE.CanvasTexture(c)
    map.colorSpace = THREE.SRGBColorSpace
    map.magFilter = map.minFilter = THREE.NearestFilter
    map.generateMipmaps = false
    return { ctx: c.getContext('2d')!, map, mat: new THREE.MeshBasicMaterial({ map }), mode, drawn: -1 }
  })
  const drawScreen = (now: number) => {
    for (const s of screens) {
      const t = Math.floor(now / (s.mode ? 70 : 220))
      if (t === s.drawn) continue
      s.drawn = t
      const { ctx: c } = s
      c.fillStyle = s.mode && t % 6 === 0 ? '#3a1d5c' : '#0b1020'
      c.fillRect(0, 0, 48, 36)
      c.fillStyle = '#6f7bb0'
      for (let i = 0; i < 12; i++) c.fillRect((i * 19) % 48, (i * 13 + t) % 36, 1, 1)
      for (let i = 0; i < 8; i++) {
        c.fillStyle = i < 4 ? '#4fe0a0' : '#ffb84d'
        const [x, y] = [4 + (i % 4) * 10 + (Math.abs((t % 12) - 6) | 0), 5 + (i >> 2) * 7]
        c.fillRect(x, y, 6, 3)
        c.fillRect(x + (t % 2), y + 3, 1, 1)
        c.fillRect(x + 5 - (t % 2), y + 3, 1, 1)
      }
      const ship = 20 + Math.round(Math.sin(t / 4) * 14)
      c.fillStyle = '#fff'
      c.fillRect(ship, 31, 7, 2)
      c.fillRect(ship + 3, 29, 1, 2)
      c.fillStyle = '#ff6f91'
      for (let i = 0; i < (s.mode ? 4 : 1); i++) c.fillRect(ship + 3, 27 - ((t * 3 + i * 8) % 26), 1, 3)
      s.map.needsUpdate = true
    }
  }

  const kinds: Record<string, Kind> = {
    lantern: {
      build(g) {
        kit(g, (k) => {
          k.box('stone', -13, 0, 0, 26, 9, 24, '#cfc2ac')
          k.box('stone', -13, 9, 0, 17, 6, 16, '#bfae98')
          k.box('plank', -13, 14, 0, 8, 84, 8, WOOD, true)
          k.box('plank', 2, 86, 0, 46, 6, 6, WOOD)
          k.at(-5, 77, 0, () => k.box('plank', 0, -3, 0, 24, 5, 5, WOOD), 0.75, 'z')
          // 小屋頂，和佈告欄同一種瓦
          k.slab('shingle', [-25, 94, 15], [29, 94, 15], [29, 106, 0], [-25, 106, 0], 3, '#c4502f', '#7a4c33')
          k.slab('shingle', [29, 94, -15], [-25, 94, -15], [-25, 106, 0], [29, 106, 0], 3, '#c4502f', '#7a4c33')
        })
        const swing = part(g, 'swing', 12, 86, 0)
        kit(swing, (k) => {
          k.box('flat', 0, -10, 0, 1.4, 10, 1.4, '#4a2f24')
          k.cyl('flat', 0, -14, 0, 9, 7, 4, 12, GOLD)
          k.cyl('flat', 0, -46, 0, 7, 9, 4, 12, GOLD)
          k.cyl('flat', 0, -51, 0, 1.6, 1.6, 6, 6, GOLD)
          for (const x of [-2.2, 0, 2.2]) k.box('flat', x, -64, 0, 1.3, 14, 1.3, '#d8402f')
        })
        const paper = add(swing, ball(17, 1, 0.86, 1), lamb('#e8402c', '#a82414'), 0, -28, 0)
        paper.receiveShadow = false
        for (let i = 0; i < 5; i++) {
          const rib = add(swing, new THREE.TorusGeometry(17.2, 0.5, 4, 32).scale(1, 0.86, 1), lamb('#ffb070', '#8a3414'), 0, -28, 0)
          rib.rotation.y = (i / 5) * Math.PI
          rib.castShadow = false
        }
        const word = plate(17, 17, paint(48, 48, (c) => {
          c.fillStyle = '#ffd98a'
          c.textAlign = 'center'
          c.textBaseline = 'middle'
          c.font = `900 40px ${FONT}`
          c.fillText('夜', 24, 26)
        }))
        word.material.transparent = true
        word.position.set(0, -28, 17.6)
        swing.add(word)
        const halo = part(swing, 'halo', 0, -28, 4)
        kit(halo, (k) => k.card('halo', 0, 0, 0, 104, '#c0562a'))
      },
      move(_, p, now, age) {
        const e = energy(age, 2600)
        p('swing').rotation.z = Math.sin(now / 900) * 0.05 + Math.sin(age / 130) * 0.45 * e
        p('halo').scale.setScalar(0.85 + Math.sin(now / 700) * 0.05 + e * 1.1)
      },
    },

    plant: {
      build(g) {
        kit(g, (k) => {
          k.cyl('stone', 0, 0, 0, 19, 19, 5, 14, '#cfc2ac')
          k.cyl('flat', 0, 5, 0, 12, 17, 22, 14, '#c8553d')
          k.cyl('flat', 0, 15, 0, 15.3, 16.3, 4, 14, GOLD)
          k.cyl('flat', 0, 26, 0, 18.5, 18.5, 5, 14, '#d96a4e')
          k.cyl('flat', 0, 31, 0, 15, 15, 0.6, 14, '#4a3226')
        })
        const crown = part(g, 'crown', 0, 31, 0)
        kit(crown, (k) => {
          // 編成辮子的樹幹
          for (let s = 0; s < 3; s++)
            for (let i = 0; i < 6; i++) {
              const at = (n: number) => (n / 6) * Math.PI * 1.7 + (s * Math.PI * 2) / 3
              const [a, b] = [at(i), at(i + 1)]
              const [ax, az, bx, bz] = [Math.cos(a) * 4, Math.sin(a) * 4, Math.cos(b) * 4, Math.sin(b) * 4]
              k.at(ax, i * 5, az, () => k.at(0, 0, 0, () => k.cyl('plank', 0, 0, 0, 3.4, 3.2, 6, 7, ['#a87a50', '#96683f', '#b58658'][s]), Math.atan2(bz - az, 5), 'x'), -Math.atan2(bx - ax, 5), 'z')
            }
          const r = rng(88)
          const greens = ['#4fa85a', '#3f9450', '#68b860', '#57a24a']
          for (const [x, y, z, q] of [[0, 50, 0, 20], [-15, 40, 5, 15], [15, 41, 4, 15], [2, 36, 14, 13]]) {
            k.cyl('flat', x, y - q * 0.5, z, q * 0.5, q * 0.6, q * 0.9, 7, '#2f6b3a')
            k.foliage(r, x, y, z, q, q * 0.85, 26, 15, greens)
          }
          // 掛在樹上的金幣與紅緞帶
          for (const [x, y, z] of [[-18, 36, 18], [12, 48, 19], [20, 34, 15], [-6, 56, 18], [0, 34, 26]]) {
            k.at(x, y, z, () => k.cyl('flat', 0, 0, 0, 4.4, 4.4, 1.6, 12, '#ffcf4a'), Math.PI / 2 - 0.35, 'x')
            k.box('flat', x, y + 4, z, 1, 6, 1, '#d8402f')
          }
          k.box('flat', 0, 16, 7, 14, 4, 3, '#d8402f')
          for (const s of [-1, 1]) k.at(s * 6, 13, 8, () => k.box('flat', 0, -6, 0, 4, 12, 1.6, '#e25541'), s * 0.4, 'z')
        })
      },
      move(_, p, now, age) {
        const e = energy(age)
        const c = p('crown')
        c.rotation.z = Math.sin(now / 1300) * 0.02 + Math.sin(age / 42) * 0.13 * e
        c.scale.y = 1 + Math.sin(age / 60) * 0.04 * e
      },
    },

    cat: {
      build(g) {
        kit(g, (k) => {
          k.cyl('plank', 0, 0, 0, 25, 25, 5, 18, WOOD)
          k.cyl('flat', 0, 5, 0, 23, 24, 6, 18, '#c9304a')
          k.cyl('flat', 0, 7, 0, 24.6, 24.6, 2, 18, GOLD)
        })
        const hop = part(g, 'hop', 0, 11, 0)
        const white = lamb('#fbf6ea', '#2a2620')
        const gold = lamb('#ffc83d', '#5a3a08')
        const red = lamb('#d8402f', '#3a0c08')
        const ink = lamb('#3a2a22')
        const pink = lamb('#ff9fa8', '#4a1c20')
        add(hop, ball(19, 1, 1, 0.9), white, 0, 17, 0)
        add(hop, ball(17.5, 1.06, 0.9, 0.92), white, 0, 45, 1)
        // 一邊耳朵與尾巴是橘色的花紋
        const orange = lamb('#f0a04b', '#4a2808')
        for (const s of [-1, 1]) {
          const ear = add(hop, new THREE.ConeGeometry(7, 13, 4), s < 0 ? orange : white, s * 11, 61, 0)
          ear.rotation.set(0, Math.PI / 4, -s * 0.22)
          const inner = add(hop, new THREE.ConeGeometry(4, 8, 4), pink, s * 11, 60, 3)
          inner.rotation.set(0.12, Math.PI / 4, -s * 0.22)
          add(hop, ball(7, 1, 0.7, 1.25), white, s * 9, 4, 13)
          const eye = add(hop, new THREE.TorusGeometry(3.6, 0.95, 6, 12, Math.PI), ink, s * 7.4, 46, 15.6)
          eye.rotation.x = -0.1
          add(hop, ball(2.8, 1.2, 0.7, 0.5), pink, s * 12, 41.5, 13.6)
          for (const d of [-1, 1]) {
            const hair = add(hop, new THREE.CylinderGeometry(0.4, 0.4, 9, 4), ink, s * 18, 42 + d * 2, 10)
            hair.rotation.set(0, 0, Math.PI / 2 + s * d * 0.18)
          }
        }
        add(hop, ball(1.9, 1.3, 0.8, 1), pink, 0, 42.5, 17.3)
        for (const s of [-1, 1]) {
          const lip = add(hop, new THREE.TorusGeometry(2.1, 0.6, 5, 10, Math.PI), ink, s * 2, 40, 16.8)
          lip.rotation.z = Math.PI
        }
        const collar = add(hop, new THREE.TorusGeometry(13.6, 2.4, 8, 24), red, 0, 32, 1)
        collar.rotation.x = Math.PI / 2
        add(hop, ball(4), gold, 0, 29, 15.5)
        // 抱著的小判金幣
        const coin = add(hop, new THREE.CylinderGeometry(8.5, 8.5, 2.6, 22).rotateX(Math.PI / 2).scale(0.82, 1.2, 1), gold, -3, 15, 18.4)
        const luck = plate(11, 14, words(44, 56, '福', '#ffc83d', '#8a4a10', 40))
        luck.position.set(-3, 15, 19.9)
        coin.rotation.z = luck.rotation.z = 0.12
        hop.add(luck)
        const paw = add(hop, new THREE.CapsuleGeometry(4.6, 10, 4, 10), white, -13, 18, 13)
        paw.rotation.set(-0.6, 0, 0.7)
        const tail = add(hop, new THREE.TorusGeometry(9, 3.4, 8, 14, 3.6), orange, 15, 14, -13)
        tail.rotation.set(0, 0.5, -0.5)
        const arm = part(hop, 'arm', 17, 27, 4)
        const upper = add(arm, new THREE.CapsuleGeometry(5, 18, 4, 12), white, 3, 11, 2)
        upper.rotation.z = -0.18
        add(arm, ball(6.4, 1, 0.95, 1), white, 5, 23, 4)
        add(arm, ball(2.4, 1, 1, 0.5), pink, 5, 23, 9.6)
      },
      move(_, p, now, age) {
        const e = energy(age)
        p('arm').rotation.x = 0.15 + Math.sin(now / 300) * 0.28 + Math.sin(age / 60) * 0.45 * e
        const hop = p('hop')
        hop.position.y = 11 + Math.abs(Math.sin(age / 130)) * 13 * e
        hop.rotation.z = Math.sin(age / 130) * 0.1 * e
      },
    },

    helper: {
      build(g) {
        const [meat, dark, ink, white, blush, gold] = ['#e8714f', '#b5452c', '#33181a', '#ffffff', '#ff9d8a', '#ffd24a']
        const body = part(g, 'body', 0, 0, 0)
        lump(body, [
          [meat, new THREE.CapsuleGeometry(18, 40, 8, 22), 0, 46, 0],
          // 兩端的結
          [dark, new THREE.ConeGeometry(6, 10, 8), 0, 87, 0, [Math.PI, 0, 0]],
          [dark, ball(4, 1, 0.8, 1), 0, 83, 0],
          // 炭烤的痕跡
          ...[26, 36].map((y): Parameters<typeof lump>[1][number] => [dark, new THREE.TorusGeometry(18, 1.6, 6, 18, 1.7), 0, y, 0, [Math.PI / 2, 0.75, 0.2]]),
          ...[-1, 1].flatMap((s): Parameters<typeof lump>[1] => [
            [ink, ball(3.4, 0.9, 1.35, 0.6), s * 7, 62, 16.6],
            [white, ball(1.2), s * 7 + 1, 64, 18.3],
            [blush, ball(3.2, 1.3, 0.7, 0.4), s * 12, 55, 13.6],
            [meat, new THREE.CapsuleGeometry(4.6, 9, 4, 10), s * 7.5, 9, 1],
            [dark, ball(6, 1, 0.55, 1.4), s * 7.5, 3.4, 4],
          ]),
          [ink, new THREE.TorusGeometry(4.4, 1.1, 6, 14, Math.PI), 0, 56, 17.6, [0, 0, Math.PI]],
          // 領巾，別著金色的扣子
          ['#6a5ae0', new THREE.TorusGeometry(18.4, 2.8, 8, 26), 0, 45, 0, [Math.PI / 2, 0, 0]],
          ['#6a5ae0', new THREE.ConeGeometry(8, 15, 4), 0, 37, 18.6, [Math.PI, Math.PI / 4, 0]],
          [gold, ball(3.6), 0, 40, 23],
        ])
        for (const [name, s] of [['left', -1], ['right', 1]] as const)
          lump(part(body, name, s * 17, 48, 2), [
            [meat, new THREE.CapsuleGeometry(4, 13, 4, 10), s * 7, 5, 0, [0, 0, -s * 0.95]],
            [meat, ball(5.4), s * 14, 10, 0],
          ])
      },
      move(_, p, now, age) {
        const e = energy(age, 2600)
        // 平常揮手，互動時跳舞
        p('left').rotation.z = Math.sin(now / 600) * 0.12 - Math.sin(age / 120) * 0.8 * e
        p('right').rotation.z = 0.35 + Math.sin(now / 210) * 0.38 + Math.sin(age / 120) * 0.6 * e
        p('body').rotation.set(0, Math.sin(age / 210) * 0.7 * e, Math.sin(now / 820) * 0.05 + Math.sin(age / 150) * 0.16 * e)
        p('body').position.y = Math.abs(Math.sin(now / 640)) * 2.5 + Math.abs(Math.sin(age / 150)) * 13 * e
      },
    },

    penguin: {
      build(g) {
        const [navy, white, beak, ink, red] = ['#33476b', '#fffaf0', '#ffa62e', '#1c2233', '#e2475a']
        const body = part(g, 'body', 0, 0, 0)
        lump(body, [
          [navy, ball(18, 1, 1.25, 0.92), 0, 26, 0],
          [white, ball(15, 1, 1.25, 0.8), 0, 24, 5.4],
          [navy, ball(16, 1.04, 0.95, 0.96), 0, 54, 0],
          ...[-1, 1].flatMap((s): Parameters<typeof lump>[1] => [
            [white, ball(8.4, 1, 1.1, 0.75), s * 5.6, 53, 9.6],
            [ink, ball(2.5, 1, 1.25, 0.6), s * 6, 55, 15.6],
            [white, ball(0.9), s * 6 + 0.8, 56.4, 16.9],
            ['#ffb0b8', ball(2.4, 1.2, 0.7, 0.4), s * 10.6, 50, 14],
            [beak, ball(7, 1, 0.42, 1.4), s * 8, 3, 6],
          ]),
          [beak, new THREE.ConeGeometry(3.6, 8, 10), 0, 50.5, 18.6, [Math.PI / 2, 0, 0]],
          [navy, new THREE.ConeGeometry(6, 12, 8), 0, 9, -17, [-1.9, 0, 0]],
          // 紅圍巾
          [red, new THREE.TorusGeometry(13.4, 3.4, 8, 22), 0, 41, 1, [Math.PI / 2, 0, 0]],
          [red, new THREE.BoxGeometry(7, 18, 2.6), 8, 31, 15.6, [-0.1, 0.3, 0.12]],
          // 一撮呆毛
          [navy, new THREE.ConeGeometry(1.8, 9, 6), -2, 71, 0, [0, 0, 0.35]],
          [navy, new THREE.ConeGeometry(1.8, 8, 6), 2, 71, 0, [0, 0, -0.35]],
        ])
        for (const [name, s] of [['left', -1], ['right', 1]] as const)
          lump(part(body, name, s * 16, 38, 0), [[navy, ball(11, 0.36, 1.15, 0.7), s * 2, -10, 0, [0, 0, s * 0.16]]])
      },
      move(_, p, now, age) {
        const e = energy(age)
        const flap = Math.abs(Math.sin(age / 55)) * 1.7 * e
        p('left').rotation.z = -0.1 - Math.abs(Math.sin(now / 520)) * 0.16 - flap
        p('right').rotation.z = 0.1 + Math.abs(Math.sin(now / 520)) * 0.16 + flap
        p('body').rotation.z = Math.sin(now / 520) * 0.05 + Math.sin(age / 90) * 0.12 * e
        p('body').position.y = Math.abs(Math.sin(age / 120)) * 12 * e
      },
    },

    kitty: {
      build(g) {
        const [fur, stripe, white, pink, ink] = ['#f2a65a', '#d07a34', '#fff6e6', '#ff9fa8', '#33241f']
        const body = part(g, 'body', 0, 0, 0)
        lump(body, [
          [fur, ball(16, 1, 1.15, 0.95), 0, 17, -2],
          [white, ball(11, 0.9, 1.2, 0.6), 0, 18, 8],
          ...[-1, 1].flatMap((s): Parameters<typeof lump>[1] => [
            [fur, ball(8.5, 0.85, 1, 1.2), s * 11, 8, 2],
            [fur, new THREE.CapsuleGeometry(4, 15, 4, 10), s * 5.4, 11, 11],
            [white, ball(4.8, 1, 0.75, 1.2), s * 5.4, 3.6, 13.5],
          ]),
          ['#4a9ad0', new THREE.TorusGeometry(10.6, 2, 8, 20), 0, 32, 2, [Math.PI / 2, 0, 0]],
          ['#ffc83d', ball(3.4), 0, 29, 13],
        ])
        const head = part(body, 'head', 0, 33, 2)
        lump(head, [
          [fur, ball(16.5, 1.1, 0.92, 0.95), 0, 13, 0],
          [white, ball(6.4, 1.3, 0.8, 0.8), 0, 7.6, 11.5],
          [pink, ball(1.9, 1.3, 0.8, 1), 0, 10.6, 16.4],
          ...[-1, 0, 1].map((s): Parameters<typeof lump>[1][number] => [stripe, ball(2.2, 0.8, 2.2, 0.6), s * 5, 24.6 - Math.abs(s), 9.6, [-0.7, 0, -s * 0.2]]),
          ...[-1, 1].flatMap((s): Parameters<typeof lump>[1] => [
            [fur, new THREE.ConeGeometry(7, 14, 4), s * 11, 28, -1, [0, Math.PI / 4, -s * 0.25]],
            [pink, new THREE.ConeGeometry(4, 9, 4), s * 10.8, 27, 2, [0.1, Math.PI / 4, -s * 0.25]],
            [ink, ball(2.7, 0.9, 1.25, 0.6), s * 7.2, 14, 14],
            [white, ball(0.95), s * 7.2 + 0.8, 15.6, 15.4],
            [ink, new THREE.CylinderGeometry(0.4, 0.4, 10, 4), s * 17, 10, 8, [0, 0, Math.PI / 2 + s * 0.12]],
            [ink, new THREE.CylinderGeometry(0.4, 0.4, 10, 4), s * 17, 7, 8, [0, 0, Math.PI / 2 - s * 0.12]],
          ]),
        ])
        lump(part(body, 'tail', 11, 7, -9), [
          [fur, new THREE.TorusGeometry(11, 3.2, 8, 14, 2.9), 8, 9, 0, [0, 0, -1.7]],
          [stripe, ball(3.8), 11, 20, 0],
        ])
      },
      move(_, p, now, age) {
        const e = energy(age, 2200)
        p('tail').rotation.set(0, Math.sin(now / 700) * 0.35, Math.sin(now / 460) * 0.14 + Math.sin(age / 90) * 0.3 * e)
        p('head').rotation.z = Math.sin(now / 1500) * 0.07 + Math.sin(age / 170) * 0.28 * e
        p('body').scale.set(1 + Math.sin(age / 100) * 0.04 * e, 1 + Math.sin(now / 900) * 0.012 - Math.abs(Math.sin(age / 170)) * 0.07 * e, 1)
      },
    },

    arcade: {
      build(g) {
        const cab = part(g, 'cab', 0, 0, 0)
        // 側面的輪廓：機身、傾斜的操作台、往後仰的螢幕與上方燈箱
        const side = (grow: number) => {
          const s = new THREE.Shape()
          const pts: [number, number][] = [[-22, 5], [19, 5], [19, 36], [28, 41], [28, 47], [13, 52], [6, 82], [18, 87], [18, 103], [-22, 103]]
          pts.forEach(([z, y], i) => s[i ? 'lineTo' : 'moveTo'](z + (z > 0 ? grow : -grow * 0.6), y + (y > 60 ? grow : 0)))
          return s
        }
        const slab = (shape: THREE.Shape, x: number, w: number, mat: THREE.Material) =>
          add(cab, new THREE.ExtrudeGeometry(shape, { depth: w, bevelEnabled: false }).rotateY(-Math.PI / 2), mat, x + w / 2, 0, 0)
        slab(side(0), 0, 42, lamb('#2f2788', '#0c0830'))
        const panel = lamb('#5a48d6', '#140e40')
        const rim = lamb('#ffcf4a', '#4a2c04')
        for (const s of [-1, 1]) {
          slab(side(2.2), s * 23, 4, panel)
          // 側板上的斜條與星星
          for (const [y, color] of [[30, rim], [22, lamb('#ff6f91', '#40101c')]] as const) {
            const bar = add(cab, new THREE.BoxGeometry(0.8, 5, 42), color, s * 25.4, y, -1)
            bar.rotation.x = -0.32
          }
        }
        kit(cab, (k) => {
          k.box('plank', 0, 0, -1, 54, 6, 46, '#6b4430')
          k.box('flat', 0, 10, 19.6, 22, 19, 1.6, '#1d1758')
          k.box('flat', 0, 11.5, 20.4, 18, 16, 1.4, '#3b3299')
          for (const x of [-4, 4]) {
            k.box('flat', x, 20, 21.2, 4, 5, 1, '#c9cbe0')
            k.box('glow', x, 21, 21.8, 1.4, 3, 0.6, '#ff5c5c')
          }
          k.box('flat', 0, 82.5, 13, 42, 3, 10, '#1d1758')
        })
        const sign = plate(41, 13.5, paint(164, 54, (c) => {
          const f = c.createLinearGradient(0, 0, 0, 54)
          f.addColorStop(0, '#fff0a8')
          f.addColorStop(1, '#ffb52e')
          c.fillStyle = f
          c.fillRect(0, 0, 164, 54)
          c.fillStyle = '#4a2ab8'
          c.textAlign = 'center'
          c.textBaseline = 'middle'
          c.font = `900 34px ${FONT}`
          c.fillText('夜城大戰', 82, 29)
        }))
        sign.position.set(0, 95, 18.6)
        cab.add(sign)
        const lean = Math.atan2(7, 30)
        const frame = add(cab, new THREE.BoxGeometry(41, 31, 2), lamb('#15113f'), 0, 67.2, 9.6)
        const screen = new THREE.Mesh(new THREE.PlaneGeometry(35, 26), screens[0].mat)
        screen.name = 'screen'
        screen.position.set(0, 67.6, 11.2)
        frame.rotation.x = screen.rotation.x = -lean
        cab.add(screen)
        // 操作台：搖桿與按鈕
        const desk = part(cab, 'desk', 0, 49.8, 20.5)
        desk.rotation.x = Math.atan2(5, 15)
        add(desk, new THREE.BoxGeometry(41, 1.6, 15), lamb('#241c78', '#0a0628'))
        const stick = part(desk, 'stick', -10, 1, 0)
        add(stick, new THREE.CylinderGeometry(1, 1, 8, 8), lamb('#d5d7ea'), 0, 4, 0)
        add(stick, ball(3.4), lamb('#ff4d4d', '#5a0c0c'), 0, 9, 0)
        ;['#ff5c5c', '#ffd84d', '#4fe0a0', '#5fb8ff'].forEach((color, i) =>
          add(desk, new THREE.CylinderGeometry(2.3, 2.5, 2, 12), lamb(color, color), 3 + (i % 2) * 7 + (i >> 1) * 2, 1.6, (i >> 1) * 6 - 3),
        )
        const halo = part(cab, 'halo', 0, 72, 22)
        kit(halo, (k) => k.card('halo', 0, 0, 0, 96, '#3d3a9c'))
      },
      move(_, p, now, age) {
        drawScreen(now)
        const e = energy(age, 2600)
        const playing = age < 2600
        ;(p('screen') as THREE.Mesh).material = screens[playing ? 1 : 0].mat
        p('cab').rotation.z = Math.sin(age / 35) * 0.035 * e
        p('stick').rotation.z = playing ? Math.sin(age / 90) * 0.4 : 0
        p('stick').rotation.x = playing ? Math.cos(age / 130) * 0.3 : 0
        p('halo').scale.setScalar(0.8 + e * 0.9)
      },
    },

    statue: {
      build(g) {
        kit(g, (k) => {
          k.box('stone', 0, 0, 0, 62, 8, 50, '#cfc2ac')
          k.box('stone', 0, 8, 0, 48, 24, 38, '#b9ad9c')
          k.box('flat', 0, 32, 0, 53, 5, 43, '#e6d8bc')
          k.box('flat', 0, 13, 19.5, 38, 14, 1.6, '#8a5a25')
        })
        const plaque = plate(35, 11.5, words(140, 46, '鎮街之寶', '#d8a64a', '#4a2c10', 31))
        plaque.position.set(0, 20, 20.6)
        g.add(plaque)
        const body = part(g, 'body', 0, 37, 0)
        const bronze = new THREE.MeshPhongMaterial({ color: '#d8963f', emissive: '#4a2608', specular: '#ffe2a0', shininess: 38 })
        const dark = new THREE.MeshPhongMaterial({ color: '#7d4d1d', emissive: '#1c0c02', specular: '#c9954a', shininess: 30 })
        const ink = lamb('#3a200a')
        const lean = part(body, 'lean', 0, 0, 0)
        lean.rotation.z = -0.1
        add(lean, new THREE.CapsuleGeometry(14, 34, 8, 20), bronze, 0, 36, 0)
        // 兩端的結、背上的烤痕
        const knot = add(lean, new THREE.ConeGeometry(6, 10, 10), dark, 0, 70, 0)
        knot.rotation.x = Math.PI
        for (const y of [22, 32]) {
          const mark = add(lean, new THREE.TorusGeometry(14.1, 1.3, 6, 20, 1.9), dark, 0, y, 0)
          mark.rotation.set(Math.PI / 2, 0.25, 0.65)
        }
        for (const s of [-1, 1]) {
          add(lean, new THREE.CapsuleGeometry(4, 6, 4, 10), bronze, s * 6, 4, 2)
          add(lean, ball(1.9, 1, 1.4, 0.6), ink, s * 5, 46, 13)
        }
        const smile = add(lean, new THREE.TorusGeometry(4, 0.9, 6, 12, Math.PI), ink, 0, 41, 13.2)
        smile.rotation.z = Math.PI
        // 一手舉起火炬般的叉子，一手叉腰
        const up = add(lean, new THREE.CapsuleGeometry(3.4, 16, 4, 10), bronze, 19, 44, 0)
        up.rotation.z = -0.75
        const hip = add(lean, new THREE.CapsuleGeometry(3.4, 11, 4, 10), bronze, -17, 30, 2)
        hip.rotation.z = -0.8
        const fork = part(lean, 'fork', 26, 50, 0)
        add(fork, new THREE.CylinderGeometry(1.3, 1.3, 30, 8), dark, 0, 6, 0)
        add(fork, new THREE.BoxGeometry(11, 2, 2), dark, 0, 21, 0)
        for (const x of [-4.6, 0, 4.6]) add(fork, new THREE.BoxGeometry(1.8, 9, 1.8), dark, x, 26, 0)
      },
      move(_, p, _now, age) {
        // 拜一拜：在台座上轉一圈
        const t = Math.min(1, age / 1400)
        p('body').rotation.y = t < 1 ? (1 - (1 - t) ** 3) * Math.PI * 2 : 0
      },
    },
  }

  type Blob3 = Parameters<typeof lump>[1][number]
  /** 小羊：毛茸茸的身體、彎彎的角，脖子上綁著新年的紅圍巾 */
  const bead = (r: number, x = 1, y = 1, z = 1) => new THREE.SphereGeometry(r, r > 6 ? 14 : 8, r > 6 ? 10 : 6).scale(x, y, z)
  const sheep = (wool: string, shade: string, face: string, stroll = false): Kind => ({
    build(g) {
      const body = part(g, 'body', 0, 0, 0)
      for (const [name, pair] of [['legA', [[-8, 9], [8, -9]]], ['legB', [[8, 9], [-8, -9]]]] as const) {
        const leg = part(body, name, 0, 15, 0)
        lump(leg, pair.flatMap(([x, z]) => [
          [face, new THREE.CylinderGeometry(3, 2.7, 13, 6, 1, true), x, -7, z] as Blob3,
          ['#3a2a34', new THREE.CylinderGeometry(2.9, 3.1, 3.4, 6), x, -13.2, z] as Blob3,
        ]))
      }
      const puff = (r: number) => new THREE.SphereGeometry(r, 9, 6)
      const fluff: Blob3[] = [[wool, puff(16).scale(1, 0.88, 1.15), 0, 27, -3]]
      // 一圈一圈的毛球
      for (const [n, y, rx, rz, q] of [[9, 20, 13, 16, 6.4], [10, 29, 15, 18, 7], [7, 38, 10, 12, 6.6], [3, 42, 4, 5, 6.2]])
        for (let i = 0; i < n; i++) {
          const a = ((i + (y % 2) / 2) / n) * Math.PI * 2
          fluff.push([i % 3 ? wool : shade, puff(q), Math.sin(a) * rx, y, -3 + Math.cos(a) * rz])
        }
      fluff.push([wool, puff(5), 0, 30, -25])
      lump(body, fluff)
      const head = part(body, 'head', 0, 37, 15)
      lump(head, [
        // 紅圍巾與金鈴鐺
        ['#d8262f', new THREE.TorusGeometry(8.6, 3, 6, 14), 0, -4, 0, [1.25, 0, 0]],
        ['#b31c28', new THREE.BoxGeometry(5, 12, 2.4), 7, -12, 8.5, [-0.2, 0, 0.25]],
        ['#ffcb45', puff(3), 0, -7.5, 11],
        [face, bead(11, 1, 0.95, 0.95), 0, 7, 5],
        [face, bead(6.6, 1.1, 0.78, 0.8), 0, 3, 12],
        // 頭頂的毛
        ...[[-6, 15, 3], [0, 17.5, 4], [6, 15, 3], [-3, 17, -2], [4, 17, -2]].map(([x, y, z]) => [wool, puff(5), x, y, z] as Blob3),
        // 彎角
        ...[-1, 1].flatMap((s) => [
          ['#e8b45a', new THREE.TorusGeometry(4.6, 2, 5, 10, 4.6), s * 11.5, 11, 1, [0, s * 1.2, 0]] as Blob3,
          ['#241820', bead(2.5, 0.85, 1.2, 0.6), s * 5, 8.6, 14] as Blob3,
          ['#ffffff', bead(0.95), s * 5 + 0.8, 9.9, 15.3] as Blob3,
          ['#ff9fb0', bead(2.2, 1.1, 0.7, 0.5), s * 7.6, 4.4, 12.6] as Blob3,
        ]),
        // 耳朵
        ...[-1, 1].flatMap((s) => [
          [face, bead(5, 1.35, 0.55, 0.7), s * 15.5, 4.5, 4, [0, 0, -s * 0.35]] as Blob3,
          ['#f2a0ac', bead(3.4, 1.35, 0.45, 0.6), s * 15.8, 4.4, 5.6, [0, 0, -s * 0.35]] as Blob3,
        ]),
        ['#e8808c', bead(1.7, 1.3, 0.8, 0.7), 0, 5, 17.2],
      ])
    },
    move(g, p, now, age) {
      const e = energy(age, 1900)
      const own = g.position.x * 0.37 // 每隻的節奏不一樣
      const t = stroll ? now / 130 + own : 0
      // 散步時一跳一跳；被摸的時候開心地跳起來
      p('body').position.y = stroll ? Math.abs(Math.sin(t / 2)) * 3.4 : Math.abs(Math.sin(age / 150)) * 17 * e
      p('body').rotation.z = stroll ? Math.sin(t / 2) * 0.04 : Math.sin(age / 110) * 0.08 * e
      p('body').scale.y = 1 + Math.sin(now / 620 + own) * 0.018
      p('legA').rotation.x = stroll ? Math.sin(t) * 0.5 : Math.sin(age / 70) * 0.5 * e
      p('legB').rotation.x = -p('legA').rotation.x
      // 偶爾低頭、歪頭
      const nod = stroll ? 0 : Math.max(0, Math.sin(now / 2300 + own) - 0.55) * 1.1 * (1 - e)
      p('head').rotation.x = nod
      p('head').rotation.z = Math.sin(now / 1500 + own) * 0.09 + Math.sin(age / 130) * 0.16 * e
    },
  })
  const [WHITE, DUSK] = [['#fff8ee', '#efe2da', '#ffe0c8'], ['#6b5a74', '#594a64', '#f0d2bc']] as [string, string, string][]
  kinds.sheep = sheep(...WHITE)
  kinds['sheep-dark'] = sheep(...DUSK)
  // 排隊散步的；不能互動，所以不在 streetDecorInfo.ts 裡
  kinds['sheep-stroll'] = sheep(...WHITE, true)
  kinds['sheep-dark-stroll'] = sheep(...DUSK, true)

  kinds.kumquat = {
    build(g) {
      kit(g, (k) => {
        const r = rng(27)
        k.cyl('flat', 0, 0, 0, 12, 15, 18, 12, '#c42632')
        k.cyl('flat', 0, 17, 0, 16.5, 16.5, 4, 12, '#e8b040')
        k.cyl('plank', 0, 20, 0, 3, 2.4, 20, 7, '#8a5a3c')
        k.cyl('flat', 0, 36, 0, 12, 7, 38, 8, '#1f6a44')
        k.foliage(r, 0, 50, 0, 17, 21, 52, 13, ['#3f9a58', '#57b468', '#2f8450'])
      })
      const top = part(g, 'top', 0, 0, 0)
      const r = rng(9)
      lump(top, [
        ...Array.from({ length: 24 }, (_, i) => {
          const [a, h] = [i * 2.39996, (i + 0.5) / 24]
          const q = 20 * Math.sqrt(1 - (h * 1.7 - 0.85) ** 2) + 2
          return [i % 4 ? '#ff9a2a' : '#ffb84a', bead(3.1 + r() * 0.8), Math.sin(a) * q, 34 + h * 36, Math.cos(a) * q] as Blob3
        }),
        // 紅包與春聯
        ['#d8262f', new THREE.BoxGeometry(8, 12, 1), -9, 44, 20, [0, -0.3, 0.1]],
        ['#ffd45e', new THREE.BoxGeometry(3.4, 3.4, 1.4), -9, 45, 20.2, [0, -0.3, 0.1]],
        ['#d8262f', new THREE.BoxGeometry(8, 12, 1), 11, 56, 17, [0, 0.4, -0.1]],
        ['#ffd45e', new THREE.BoxGeometry(3.4, 3.4, 1.4), 11, 57, 17.2, [0, 0.4, -0.1]],
      ])
      const word = plate(13, 13, words(48, 48, '福', '#d8262f', '#ffe08a', 36))
      word.position.set(0, 10, 15.6)
      word.rotation.z = Math.PI / 4
      g.add(word)
    },
    move(g, p, now, age) {
      const e = energy(age)
      p('top').rotation.z = Math.sin(age / 60) * 0.05 * e
      p('top').position.y = Math.abs(Math.sin(age / 90)) * 2.5 * e
      g.rotation.z = Math.sin(now / 1700) * 0.006
    },
  }

  const templates = new Map<string, THREE.Group>()
  /** 做一個；同一種共用模型與材質。不認得的種類回傳 null */
  return (code: string): DecorModel | null => {
    if (!Object.hasOwn(kinds, code)) return null
    let base = templates.get(code)
    if (!base) {
      base = new THREE.Group()
      kinds[code].build(base)
      templates.set(code, base)
    }
    const group = base.clone(true)
    const parts = new Map<string, THREE.Object3D>()
    group.traverse((o) => o.name && parts.set(o.name, o))
    return {
      group,
      update: (now, age) => kinds[code].move(group, (n) => parts.get(n)!, now, age),
      remove: () => group.removeFromParent(),
    }
  }
}
