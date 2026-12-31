import * as THREE from 'three'
import { Kit, paint, rng, type Mat, type Materials } from './streetKit'
import { LOBBY, ROOM, roomX } from './streetWorld'

/** 開發大樓裡的房間：格局固定，牆面、地板與海報依照樓層主人的設定 */

/** lobby 是一樓大廳專用，不能選 */
export type RoomTheme = ThemeKey | 'lobby'
export type ThemeKey = 'wood' | 'neon' | 'ocean' | 'forest' | 'candy' | 'space'

export interface RoomView {
  floor: number
  name: string
  owner: string
  ownerName: string
  theme: RoomTheme
  props: string[]
  /** image 是可以直接讀取的網址 */
  games: { title: string; image: string | null }[]
  /** 有幾個連結 */
  links: number
  npc: { look: string; name: string; lines: string[] } | null
}

interface Theme {
  wall: string
  wallMat: Mat
  trim: string
  floor: string
  floorMat: Mat
  /** 地板長草 */
  grass?: boolean
  rug: [string, string]
  sign: string
  /** 牆上的裝飾 */
  extra: (k: Kit, r: () => number) => void
}

/** 大廳的出口 */
export const EXIT = 245
const { w: W, back: BACK, front: FRONT, h: H } = ROOM
const FONT = '"Noto Sans TC", "Microsoft JhengHei", sans-serif'

/** 牆上發亮的圓點（氣泡、星星、小燈） */
const dots = (k: Kit, r: () => number, count: number, colors: string[], size: number) => {
  for (let i = 0; i < count; i++) {
    const [x, y] = [(r() - 0.5) * (W - 30), 14 + r() * (H - 24)]
    const q = size * (0.5 + r())
    k.at(x, y, BACK + 1, () => k.cyl('glow', 0, 0, 0, q, q, 0.8, 8, colors[(r() * colors.length) | 0]), Math.PI / 2, 'x')
  }
}

const themes: Record<RoomTheme, Theme> = {
  lobby: {
    wall: '#3a3562', wallMat: 'metal', trim: '#59e8ff', floor: '#6a6690', floorMat: 'stone', rug: ['#1f1a3a', '#59e8ff'], sign: '#7df3ff',
    extra(k) {
      for (const [y, c] of [[14, '#ff4fa3'], [H - 12, '#59e8ff']] as const) k.box('glow', 0, y, BACK + 2, W - 10, 2.5, 2, c)
      // 樓層的光柱，像一座縮小的塔
      for (const x of [-60, 120]) {
        k.box('flat', x, 10, BACK + 3, 34, 138, 5, '#1b1533')
        for (let i = 0; i < 12; i++) k.box('glow', x, 16 + i * 11, BACK + 6, 24, 6, 1.5, i % 3 ? '#59e8ff' : '#ff4fa3')
      }
      // 大樓的立體投影
      k.cyl('metal', 30, 0, BACK + 34, 36, 30, 12, 20, '#8d86b5')
      k.cyl('glow', 30, 12, BACK + 34, 26, 26, 1, 20, '#59e8ff')
      for (let i = 0; i < 9; i++) {
        const wide = 17 - i * 1.1
        k.cyl('glow', 30, 20 + i * 10, BACK + 34, wide, wide - 0.6, 5, 16, i % 3 ? '#4fc9e6' : '#ff6fb8')
      }
      for (const y of [58, 104]) k.cyl('glow', 30, y, BACK + 34, 25, 25, 2.5, 20, '#ffd76a')
      k.cyl('glow', 30, 108, BACK + 34, 7, 0, 16, 10, '#59e8ff')
      // 服務台
      for (const x of [-140, 156]) {
        k.box('metal', x, 0, BACK + 24, 74, 34, 26, '#7a74a6')
        k.box('glow', x, 26, BACK + 37.5, 66, 2.5, 1, '#ff4fa3')
        k.box('flat', x, 34, BACK + 24, 80, 4, 32, '#2a2548')
        k.box('glow', x - 16, 40, BACK + 20, 26, 18, 1.5, '#59e8ff')
      }
      // 出口
      k.box('flat', EXIT, 0, BACK + 2, 84, 106, 6, '#1b1533')
      k.quad('glow', [EXIT - 34, 3, BACK + 6], [EXIT + 34, 3, BACK + 6], [EXIT + 34, 92, BACK + 6], [EXIT - 34, 92, BACK + 6], '#ffcf8a', [0.7, 0.7, 1, 1])
      k.box('flat', EXIT, 3, BACK + 7, 2.5, 89, 1, '#1b1533')
      for (const s of [-1, 1]) k.box('glow', EXIT + s * 42, 0, BACK + 6, 3, 106, 2, '#ff4fa3')
    },
  },
  wood: {
    wall: '#e9d2a6', wallMat: 'plaster', trim: '#8a5a3a', floor: '#c98f5a', floorMat: 'plank', rug: ['#b8485a', '#f0d6a0'], sign: '#ffe3a3',
    extra(k) {
      for (let x = -W / 2 + 8; x <= W / 2; x += (W - 16) / 6) k.box('plank', x, 0, BACK + 3, 12, H, 6, '#8a5a3a', true)
      k.box('plank', 0, H - 58, BACK + 3, W, 8, 5, '#8a5a3a')
    },
  },
  neon: {
    wall: '#2b2848', wallMat: 'plaster', trim: '#46406e', floor: '#4a4670', floorMat: 'stone', rug: ['#22203c', '#ff4fa3'], sign: '#7df3ff',
    extra(k, r) {
      for (const [y, c] of [[22, '#ff4fa3'], [28, '#59e8ff'], [H - 10, '#a06bff']] as const) k.box('glow', 0, y, BACK + 2, W - 10, 2.5, 2, c)
      // 一排伺服器機櫃的燈
      for (let i = 0; i < 90; i++) k.box('glow', -W / 2 + 14 + (i % 45) * 14, 5 + Math.floor(i / 45) * 7, BACK + 2, 5, 2.5, 1.5, ['#59e8ff', '#7dff9a', '#ff4fa3', '#3a3660'][(r() * 4) | 0])
    },
  },
  ocean: {
    wall: '#3f8fb0', wallMat: 'plaster', trim: '#d9c48f', floor: '#e2cf9f', floorMat: 'plaster', rug: ['#2f7391', '#bff2ff'], sign: '#c8f7ff',
    extra(k, r) {
      dots(k, r, 46, ['#8fd8ee', '#6fc0dc', '#b9ecf8'], 4)
      for (let x = -W / 2 + 12; x < W / 2; x += 17 + r() * 20) {
        const tall = 20 + r() * 34
        const c = ['#3f9a78', '#e8836f', '#5bb58a', '#d977a8'][(r() * 4) | 0]
        k.at(x, 0, BACK + 7 + r() * 6, () => k.cyl('flat', 0, 0, 0, 4, 0.8, tall, 6, c), (r() - 0.5) * 0.3, 'z')
      }
    },
  },
  forest: {
    wall: '#a9b98a', wallMat: 'plaster', trim: '#6f5237', floor: '#a9ba6a', floorMat: 'plaster', grass: true, rug: ['#7a9a4a', '#f2e6b4'], sign: '#e4ffc0',
    extra(k, r) {
      for (let x = -W / 2 + 10; x < W / 2; x += 42) if (Math.abs(x - 30) > 135) k.foliage(r, x + r() * 14, H - 2, BACK + 8, 30, 20, 26, 20, ['#6f9a45', '#8bb455', '#a8c766', '#5d8a42'])
      for (const x of [-190, -40, 100, 236]) k.cyl('plank', x, 0, BACK + 5, 9, 7, H, 8, '#7a5638')
    },
  },
  candy: {
    wall: '#ffd9e4', wallMat: 'plaster', trim: '#ff8fb1', floor: '#fff0dc', floorMat: 'plaster', rug: ['#ff9ec0', '#ffffff'], sign: '#ffd1e2',
    extra(k, r) {
      for (let x = -W / 2 + 20; x < W / 2; x += 40) k.box('flat', x, 0, BACK + 0.6, 20, H, 1, '#ffc4d7')
      for (let x = -W / 2 + 14; x < W / 2; x += 28) k.at(x, H, BACK + 6, () => k.cyl('flat', 0, -4, 0, 11, 9, 9, 10, r() < 0.5 ? '#ffffff' : '#ffb1cb'))
      for (const x of [-190, 236]) {
        k.cyl('flat', x, 0, BACK + 14, 2.5, 2.5, 60, 8, '#ffffff')
        k.at(x, 74, BACK + 14, () => {
          k.cyl('flat', 0, -3, 0, 18, 18, 6, 18, '#ff7fa8')
          k.cyl('flat', 0, 3, 0, 12, 12, 1, 18, '#ffffff')
          k.cyl('flat', 0, 4, 0, 6, 6, 1, 18, '#ff7fa8')
        }, Math.PI / 2, 'x')
      }
    },
  },
  space: {
    wall: '#1d2340', wallMat: 'plaster', trim: '#c9d2e6', floor: '#aab4cc', floorMat: 'stone', rug: ['#3a4672', '#ffd45e'], sign: '#ffe58a',
    extra(k, r) {
      dots(k, r, 110, ['#ffffff', '#cfe0ff', '#ffe9b0'], 1.5)
      k.at(250, 152, BACK + 2, () => k.cyl('glow', 0, 0, 0, 26, 26, 1, 24, '#f0a868'), Math.PI / 2, 'x')
      k.at(250, 152, BACK + 5, () => k.box('glow', 0, -2, 0, 82, 4, 1, '#ffd9a0'), 0.3, 'z')
    },
  },
}

/** 圖片填滿整塊，多的裁掉 */
const cover = (c: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number) => {
  const s = Math.max(w / img.width, h / img.height)
  c.drawImage(img, (w - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s)
}

function poster(title: string, img: HTMLImageElement | null, hue: string) {
  return paint(480, 340, (c) => {
    c.fillStyle = hue
    c.fillRect(0, 0, 480, 340)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    if (img) cover(c, img, 480, 270)
    else {
      c.font = '110px sans-serif'
      c.fillText('🎮', 240, 135)
    }
    c.fillStyle = '#1b1526'
    c.fillRect(0, 268, 480, 72)
    c.fillStyle = '#fff'
    c.font = `800 40px ${FONT}`
    c.fillText(title, 240, 306, 450)
  })
}

const plate = (text: string, sub: string, color: string) =>
  paint(900, 170, (c) => {
    c.fillStyle = '#241c30'
    c.fillRect(0, 0, 900, 170)
    c.strokeStyle = color
    c.lineWidth = 7
    c.strokeRect(8, 8, 884, 154)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = color
    c.shadowColor = color
    c.shadowBlur = 18
    c.font = `900 76px ${FONT}`
    c.fillText(text, 450, 72, 840)
    c.shadowBlur = 0
    c.fillStyle = 'rgba(255, 255, 255, 0.8)'
    c.font = `600 30px ${FONT}`
    c.fillText(sub, 450, 135, 840)
  })

const HUES = ['#6a5ae0', '#e2475a', '#2f8f8c']

/** 蓋一間房間；回傳收掉它的方法 */
export function buildRoom(scene: THREE.Object3D, mats: Materials, view: RoomView) {
  const t = themes[view.theme] ?? themes.wood
  const r = rng(700 + view.floor)
  const group = new THREE.Group()
  group.position.set(roomX(view.floor), 0, 0)
  const k = new Kit()
  const depth = FRONT - BACK
  const mid = (FRONT + BACK) / 2

  // 地板與外緣
  k.quad(t.floorMat, [-W / 2, 0, FRONT], [W / 2, 0, FRONT], [W / 2, 0, BACK], [-W / 2, 0, BACK], t.floor)
  k.box('stone', 0, -40, mid, W + 16, 39.5, depth + 16, '#6f6a8c')
  k.box('flat', 0, -4, FRONT + 8, W + 20, 6, 4, t.trim)
  if (t.grass)
    for (let i = 0; i < 260; i++) k.card('tuft', (r() - 0.5) * (W - 20), 5, BACK + 14 + r() * (depth - 22), 9 + r() * 8, ['#8fb04c', '#a5c45c', '#7c9c42'][(r() * 3) | 0], 0, [0, 0.95, 0.3])
  // 後牆，兩側只有矮牆，才不會擋住光線
  k.box(t.wallMat, 0, 0, BACK - 6, W + 16, H, 12, t.wall)
  k.box('flat', 0, 0, BACK + 1, W, 8, 3, t.trim)
  k.box('flat', 0, H, BACK - 6, W + 24, 6, 18, t.trim)
  for (const s of [-1, 1]) {
    k.box(t.wallMat, s * (W / 2 + 4), 0, mid, 8, 34, depth, t.wall)
    k.box('flat', s * (W / 2 + 4), 34, mid, 12, 4, depth + 4, t.trim)
  }
  t.extra(k, r)

  // 傳送門與地上的傳送台：每一層都有，選要去的樓層
  k.at(ROOM.lift, 0, BACK, () => {
    k.box('flat', 0, 0, 3, 86, 108, 6, '#1b1533')
    k.quad('glow', [-34, 3, 7], [34, 3, 7], [34, 98, 7], [-34, 98, 7], '#4fd8f5', [0.35, 0.35, 1, 1])
    for (let i = 0; i < 5; i++) k.box('glow', 0, 14 + i * 18, 7.5, 62 - i * 9, 2, 1, i % 2 ? '#ffffff' : '#b7f6ff')
    for (const s of [-1, 1]) k.box('glow', s * 42, 0, 6, 3, 108, 2, '#59e8ff')
    k.box('glow', 0, 108, 6, 87, 3, 2, '#ff4fa3')
    k.cyl('glow', 0, 0.3, 46, 40, 40, 1.2, 28, '#59e8ff')
    k.cyl('flat', 0, 0.6, 46, 36, 36, 1.4, 28, '#1f1a3a')
    k.cyl('glow', 0, 0.9, 46, 22, 22, 1.5, 28, '#ff4fa3')
    k.cyl('flat', 0, 1.2, 46, 19, 19, 1.6, 28, '#1f1a3a')
  })
  // 地毯
  k.cyl('flat', 30, 0.2, 8, 108, 108, 0.8, 32, t.rug[1])
  k.cyl('flat', 30, 0.8, 8, 100, 100, 0.8, 32, t.rug[0])
  k.cyl('flat', 30, 1.5, 8, 62, 62, 0.4, 32, t.rug[1])
  k.cyl('flat', 30, 1.9, 8, 57, 57, 0.4, 32, t.rug[0])
  const lobby = view.floor === LOBBY
  const games = lobby ? [] : view.games.length ? view.games : [{ title: '遊戲準備中', image: null }]
  const slots = ROOM.posters.slice(0, games.length)
  for (const x of slots) {
    k.box('flat', x, 38, BACK + 4, 128, 92, 6, '#efc562')
    k.box('flat', x, 41, BACK + 6, 122, 86, 5, '#2c2036')
    for (const s of [-1, 1]) k.box('glow', x + s * 40, 133, BACK + 11, 14, 3, 8, '#fff0c0')
  }
  if (view.links)
    k.at(ROOM.kiosk.x, 0, ROOM.kiosk.z, () => {
      k.box('plank', 0, 0, 0, 58, 5, 20, '#8a5a3a')
      for (const s of [-1, 1]) k.box('plank', s * 24, 5, 0, 5, 74, 5, '#8a5a3a', true)
      k.box('plank', 0, 30, 0, 58, 46, 5, '#c08a55')
      k.box('shingle', 0, 79, 0, 68, 6, 18, t.trim)
    })
  // 外面的雲
  for (let i = 0; i < 16; i++) {
    const side = i % 2 ? 1 : -1
    const [x, z, q] = i < 10 ? [side * (W / 2 + 90 + r() * 330), BACK + r() * depth, 30 + r() * 26] : [(r() - 0.5) * 1500, BACK - 200 - r() * 160, 46 + r() * 40]
    for (let n = -2; n < 3; n++) k.card('halo', x + n * q * 0.9, -70 + r() * 14, z, q * (n ? 2.6 : 3.6), '#4d4438')
  }
  k.build(mats, group)

  const own: { map: THREE.Texture; mat: THREE.Material; geo: THREE.BufferGeometry }[] = []
  const picture = (map: THREE.Texture, x: number, y: number, z: number, w: number, h: number) => {
    const [geo, mat] = [new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map })]
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    group.add(m)
    own.push({ map, mat, geo })
    return mat
  }
  picture(plate(view.name, lobby ? '左邊傳送到各樓層　右邊回到街上' : `${view.floor} 樓・${view.ownerName}`, t.sign), 30, 167, BACK + 12, 244, 46)
  let gone = false
  games.forEach((g, i) => {
    const mat = picture(poster(g.title, null, HUES[i % 3]), slots[i], 84, BACK + 9, 118, 82)
    if (!g.image) return
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (gone) return
      const map = poster(g.title, img, HUES[i % 3])
      mat.map?.dispose()
      mat.map = map
      own[i + 1].map = map
    }
    img.src = g.image
  })
  if (view.links)
    picture(
      paint(240, 180, (c) => {
        c.fillStyle = '#fff8e6'
        c.fillRect(0, 0, 240, 180)
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.font = '70px sans-serif'
        c.fillText('🔗', 120, 68)
        c.fillStyle = '#4a2f24'
        c.font = `800 38px ${FONT}`
        c.fillText('相關連結', 120, 142)
      }),
      ROOM.kiosk.x, 53, ROOM.kiosk.z + 3, 52, 39,
    )
  scene.add(group)

  return () => {
    gone = true
    scene.remove(group)
    group.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose())
    for (const { map, mat, geo } of own) {
      map.dispose()
      mat.dispose()
      geo.dispose()
    }
  }
}
