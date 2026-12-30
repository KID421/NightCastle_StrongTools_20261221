import * as THREE from 'three'
import { buildRoom, type RoomView } from './streetRoom'
import { bevel, createMaterials, CYAN, DARK, Kit, NAVY, paint, PINK, rng, slashes, STEEL, type Textures } from './streetKit'
import {
  benches, covers, CRATE, crates, EDGE, grills, ground, lamps, PAD, pads, RAIL, RIVER, scooters, shops, stairs, TERRACE, trees, WALL, WORLD_W,
  type Cover, type Shop,
} from './streetWorld'
import { createDecors, type DecorModel } from './streetDecor'
import { buildHomes } from './streetHomes'
import { noticeBoards, zonePoles, type Board } from './streetYards'
import { CITY_GATE, homes, MARKET } from './streetZones'
import type { Sky } from './streetClock'
import cityUrl from '../assets/card/city.webp'

/** 夜城街道：未來的臺灣。騎樓店面、鐵窗、廟、捷運與霓虹招牌，全部由程式產生，沒有外部模型 */

const WOOD = '#6b5a78'
const GREENS = ['#5fae6a', '#4a9660', '#7cc070', '#3f8a62']
const FAR = { x0: -900, x1: 5700, z0: -1300, z1: 400 }
const FONT = '"Noto Sans TC", "Microsoft JhengHei", sans-serif'

/** 地上的反光：招牌與路燈各記一筆，畫成一張光的地圖 */
interface Light {
  x: number
  z: number
  color: string
  size: number
}

// ---------- 地面 ----------
function groundMaterial(map: Textures, lights: Light[], night: { value: number }) {
  const k = 0.32
  const [w, h] = [Math.round((FAR.x1 - FAR.x0) * k), Math.round((FAR.z1 - FAR.z0) * k)]
  // 紅＝人行道，綠＝明暗塊，藍＝積水
  const mask = paint(w, h, (c) => {
    const r = rng(77)
    c.fillStyle = 'rgb(0, 128, 0)'
    c.fillRect(0, 0, w, h)
    c.globalCompositeOperation = 'lighter'
    for (let i = 0; i < 800; i++) {
      const [x, y, s] = [r() * w, r() * h, 8 + r() * 34]
      const g = c.createRadialGradient(x, y, 0, x, y, s)
      const color = i % 2 ? '0, 90, 0' : '0, 0, 200'
      g.addColorStop(0, `rgba(${color}, 0.5)`)
      g.addColorStop(1, `rgba(${color}, 0)`)
      c.fillStyle = g
      c.fillRect(x - s, y - s, s * 2, s * 2)
    }
    c.setTransform(k, 0, 0, k, -FAR.x0 * k, -FAR.z0 * k)
    c.fillStyle = 'rgb(255, 0, 0)'
    const area = (x0: number, z0: number, x1: number, z1: number) => c.fillRect(x0, z0, x1 - x0, z1 - z0)
    area(FAR.x0, -160, FAR.x1, -62)
    area(FAR.x0, 128, FAR.x1, FAR.z1)
    area(WALL.logo - 330, -160, WALL.logo + 330, 128) // 城門前的廣場
    area(MARKET.x0, MARKET.z0 - 20, MARKET.x1, FAR.z1)
    area(homes.tower.x - 190, -160, homes.tower.x + 190, 128)
  })
  mask.colorSpace = THREE.NoColorSpace
  const glow = paint(w, h, (c) => {
    c.fillStyle = '#000'
    c.fillRect(0, 0, w, h)
    c.globalCompositeOperation = 'lighter'
    c.setTransform(k, 0, 0, k, -FAR.x0 * k, -FAR.z0 * k)
    for (const l of lights) {
      // 一圈光，加上往鏡頭方向拉長的倒影
      for (const [rx, rz, dz, a] of [[l.size, l.size * 0.8, 0, 0.42], [l.size * 0.3, l.size * 1.25, l.size * 0.8, 0.5]]) {
        c.save()
        c.translate(l.x, l.z + dz)
        c.scale(rx, rz)
        const g = c.createRadialGradient(0, 0, 0, 0, 0, 1)
        g.addColorStop(0, l.color)
        g.addColorStop(1, 'rgba(0, 0, 0, 0)')
        c.globalAlpha = a
        c.fillStyle = g
        c.fillRect(-1, -1, 2, 2)
        c.restore()
      }
    }
  })
  const m = new THREE.MeshLambertMaterial({ map: map.asphalt })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uPave: { value: map.pave }, uMask: { value: mask }, uGlow: { value: glow }, uNight: night })
    s.vertexShader = `varying vec2 vAt;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xz;')
    s.fragmentShader = `uniform sampler2D uPave, uMask, uGlow;\nuniform float uNight;\nvarying vec2 vAt;\n${s.fragmentShader}`
      .replace(
        '#include <map_fragment>',
        `vec2 area = (vAt - vec2(${FAR.x0}.0, ${FAR.z0}.0)) / vec2(${FAR.x1 - FAR.x0}.0, ${FAR.z1 - FAR.z0}.0);
        area.y = 1.0 - area.y;
        vec4 mask = texture2D(uMask, area);
        vec3 road = texture2D(map, vAt / 240.0).rgb;
        vec3 pave = texture2D(uPave, vAt / 170.0).rgb;
        float wet = smoothstep(0.3, 0.62, mask.b);
        diffuseColor.rgb *= mix(road, pave, smoothstep(0.4, 0.6, mask.r)) * (0.7 + mask.g * 0.6) * (1.0 - 0.28 * wet);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `vec3 shine = texture2D(uGlow, area + vec2(sin(vAt.y / 7.0) * 0.0006 * wet, 0.0)).rgb;
        totalEmissiveRadiance += shine * (0.35 + 0.95 * wet) * (0.05 + 0.95 * uNight);`,
      )
  }
  return m
}

/** 河：流動的波紋，晚上映著對岸的霓虹 */
function waterMaterial(time: { value: number }, night: { value: number }, fog: THREE.Fog) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: time, uNight: night, uFog: { value: fog.color } },
    vertexShader: `varying vec2 vAt;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vAt = w.xz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `uniform float uTime, uNight; uniform vec3 uFog; varying vec2 vAt;
      float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec2 p = floor(vAt / 2.0) * 2.0; // 像素感
        float flow = uTime * 16.0;
        float w = noise(vec2((p.x - flow) / 22.0, p.y / 7.0)) * 0.6 + noise(vec2((p.x - flow * 1.6) / 9.0, p.y / 4.0 + 7.0)) * 0.4;
        vec3 day = mix(vec3(0.05, 0.13, 0.16), uFog * 0.6, smoothstep(0.35, 0.8, w));
        vec3 dark = mix(vec3(0.012, 0.012, 0.04), uFog * 0.5, smoothstep(0.35, 0.8, w));
        float hue = noise(vec2(p.x / 110.0, 3.0));
        vec3 neon = mix(vec3(1.0, 0.12, 0.5), vec3(0.08, 0.75, 1.0), smoothstep(0.35, 0.65, hue));
        vec3 col = mix(day, dark, uNight) + neon * smoothstep(0.62, 0.74, w) * uNight * 0.7 + vec3(0.8) * smoothstep(0.74, 0.8, w) * (1.0 - uNight) * 0.4;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  })
}

// ---------- 招牌 ----------
/** 霓虹字：深色底、發光的框與字。直的時候一個字一行 */
function neonText(text: string, color: string, w: number, h: number, upright = false) {
  const q = 3
  return paint(Math.round(w * q), Math.round(h * q), (c) => {
    const [W, H] = [w * q, h * q]
    c.fillStyle = NAVY
    c.fillRect(0, 0, W, H)
    c.strokeStyle = color
    c.lineWidth = 5
    c.shadowColor = color
    c.shadowBlur = 14
    bevel(c, 6, 6, W - 12, H - 12, Math.min(W, H) * 0.16)
    c.stroke()
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    const glyphs = upright ? [...text] : [text]
    const step = (H - 24) / glyphs.length
    const size = upright ? Math.min(W * 0.72, step * 0.92) : H * 0.62
    c.font = `900 ${size}px ${FONT}`
    glyphs.forEach((g, i) => {
      const y = 12 + step * (i + 0.5) + size * 0.04
      c.shadowBlur = 20
      c.fillStyle = color
      c.fillText(g, W / 2, y, W - 26)
      c.shadowBlur = 0
      c.globalAlpha = 0.84
      c.fillStyle = '#fff'
      c.fillText(g, W / 2, y, W - 26)
      c.globalAlpha = 1
    })
  })
}

// ---------- 零件（個人大樓也會用到） ----------
/** 窗：亮著的玻璃與窗框 */
function windowAt(k: Kit, _r: () => number, x: number, y: number, z: number, w: number, h: number) {
  k.box('flat', x, y - 3, z, w + 8, h + 6, 4, WOOD)
  k.quad('glow', [x - w / 2, y, z + 2.4], [x + w / 2, y, z + 2.4], [x + w / 2, y + h, z + 2.4], [x - w / 2, y + h, z + 2.4], '#ffd9a0', [0.8, 0.86, 1.1, 1])
  k.box('flat', x, y, z + 2, 2.4, h, 2.4, DARK)
  k.box('flat', x, y + h * 0.55, z + 2, w, 2.4, 2.4, DARK)
}
function doorAt(k: Kit, x: number, z: number, w: number, h: number, color: string) {
  k.box('stone', x, 0, z + 8, w + 22, 6, 24, '#8f8ba6')
  k.box('flat', x, 4, z, w + 12, h + 8, 5, DARK)
  k.box('metal', x, 6, z + 1.5, w, h, 5, color)
  k.box('glow', x, h * 0.6, z + 2.4, w * 0.5, h * 0.26, 4, '#d5fff2')
}
function lantern(k: Kit, x: number, y: number, z: number, color = '#ffd98a', size = 1) {
  k.box('flat', x, y, z, 11 * size, 2, 11 * size, DARK)
  k.box('glow', x, y + 2, z, 8 * size, 11 * size, 8 * size, color)
  k.box('flat', x, y + 13 * size, z, 11 * size, 3 * size, 11 * size, DARK)
  k.card('aura', x, y + 7 * size, z + 6, 62 * size, color, 0, undefined, 0.4)
}
function redLantern(k: Kit, x: number, y: number, z: number, s = 1) {
  k.cyl('glow', x, y, z, 5 * s, 9 * s, 6 * s, 10, '#ff4a3a')
  k.cyl('glow', x, y + 6 * s, z, 9 * s, 5 * s, 6 * s, 10, '#ff7a4a')
  for (const q of [-3, 12]) k.box('flat', x, y + q * s, z, 6 * s, 3 * s, 6 * s, '#e8b84a')
  k.card('aura', x, y + 6, z + 8, 50 * s, '#ff4a2a', 0, undefined, 0.45)
}
function bush(k: Kit, r: () => number, x: number, y: number, z: number, s: number, flowers = false) {
  k.foliage(r, x, y + 11 * s, z, 19 * s, 15 * s, 15, 19 * s, GREENS)
  if (flowers) for (let i = 0; i < 6; i++) k.card('flower', x + (r() - 0.5) * 32 * s, y + (12 + r() * 15) * s, z + 13 * s, 7, ['#ff8fc8', '#ffe07a', '#fff', '#c9a2ff'][(r() * 4) | 0], r(), [0, 0.8, 0.6])
}
function tree(k: Kit, r: () => number, x: number, y: number, z: number, s: number) {
  // 樹圍座是發光的方框
  k.box('stone', x, y, z, 44 * s, 8, 40 * s, '#6a6684')
  k.box('glow', x, y + 8, z, 46 * s, 1.5, 42 * s, '#4fd8a8')
  k.cyl('plank', x, y, z, 8 * s, 5 * s, 72 * s, 7, '#6d5a5c')
  for (const [bx, by, bz, br] of [[0, 112, 0, 38], [-28, 92, 6, 28], [28, 94, 6, 28], [2, 84, 22, 26]]) {
    const q = br * s
    k.cyl('flat', x + bx * s, y + by * s - q * 0.5, z + bz * s, q * 0.55, q * 0.5, q, 7, '#2f6a50')
    k.foliage(r, x + bx * s, y + by * s, z + bz * s, q, q * 0.84, 34, 22 * s, GREENS)
  }
}

// ---------- 店面 ----------
const FLOOR = 66 // 騎樓的高度

type Sign = (text: string, color: string, x: number, y: number, z: number, w: number, h: number, upright?: boolean, parent?: THREE.Object3D) => void

function shopGround(k: Kit, r: () => number, h: Shop, sign: Sign) {
  const { w, d, neon } = h
  k.at(h.x, 0, h.z, () => {
    k.box('stone', 0, 0, -d / 2, w, 3, d, '#7f7a98')
    for (const s of [-1, 1]) k.box('mosaic', s * (w / 2 - 6), 0, -6, 12, FLOOR, 12, h.wall)
    // 店面在騎樓裡面，兩側是牆
    k.box('mosaic', 0, 3, -30 - (d - 30) / 2, w, FLOOR - 3, d - 30, h.wall)
    const inner = w - 30
    k.quad('glow', [-inner / 2, 6, -29], [inner / 2, 6, -29], [inner / 2, 54, -29], [-inner / 2, 54, -29], h.kind === 'mall' ? '#d6f4ff' : '#ffdca6', [0.75, 0.75, 1, 1])
    for (let i = 0; i <= 4; i++) k.box('flat', -inner / 2 + (i / 4) * inner, 4, -28, 3, 52, 4, DARK)
    k.box('flat', 0, 28, -28, inner, 2, 4, DARK)
    if (h.kind === 'diner') {
      // 攤車、圓凳與鍋子
      k.box('metal', -w * 0.1, 3, -12, w * 0.56, 24, 16, '#a9b2c4')
      k.box('flat', -w * 0.1, 27, -12, w * 0.6, 2, 20, '#d9dfea')
      for (const q of [-0.3, -0.12, 0.06]) k.cyl('flat', w * q, 29, -12, 7, 8, 8, 10, '#8a93a8')
      for (let i = 0; i < 3; i++) k.cyl('flat', w * 0.28, 3, -16 + i * 1, 5, 5, 12, 8, '#e0584a')
      for (let i = 0; i < 4; i++) redLantern(k, -w / 2 + 26 + (i * (w - 52)) / 3, 48, 6, 0.8)
    } else if (h.kind === 'mall') {
      // 一排機台的螢幕
      const n = Math.floor(inner / 24)
      for (let i = 0; i < n; i++) {
        const x = -inner / 2 + 12 + i * 24
        k.box('flat', x, 3, -20, 17, 34, 12, ['#4a4580', '#7a3f78', '#2f6a8a'][i % 3])
        k.box('glow', x, 18, -13.6, 13, 13, 1, [CYAN, PINK, '#ffe45c', '#7dff9a'][(r() * 4) | 0])
      }
    } else for (let i = 0; i < 8; i++) k.box('flat', -inner / 2 + 10 + (i * (inner - 20)) / 7, 6, -26, 11, 10 + r() * 14, 4, ['#e0584a', '#f0c04a', '#4fa8c8', '#6fc08a'][i % 4])
    // 騎樓的天花板與燈管
    k.box('flat', 0, FLOOR - 3, -15, w, 3, 30, '#3a3454')
    for (const s of [-0.25, 0.25]) k.box('glow', w * s, FLOOR - 5, -14, 34, 2, 3, neon)
    k.box('flat', 0, FLOOR, 3, w + 4, 26, 8, DARK)
  })
  sign(h.name, neon, h.x, FLOOR + 13, h.z + 7.6, w, 24)
}

function shopUpper(k: Kit, r: () => number, h: Shop, group: THREE.Group, sign: Sign) {
  const { w, d, neon } = h
  const levels = Math.floor((h.h - FLOOR - 34) / 44)
  const y0 = FLOOR + 26
  k.box('mosaic', 0, FLOOR, -d / 2, w, h.h - FLOOR, d, h.wall)
  const cols = h.kind === 'mall' ? 4 : 3
  const left = -w / 2 + 34 // 左邊留給直招牌
  const each = (w - 44) / cols
  for (let f = 0; f < levels; f++) {
    const y = y0 + 8 + f * 44
    k.box('flat', 0, y - 7, 1, w + 4, 3, 5, '#2c4559')
    for (let i = 0; i < cols; i++) {
      const x = left + each * (i + 0.5) - 6
      const ww = each - 12
      const lit = r() < 0.68
      k.box('flat', x, y - 1, 0.5, ww + 5, 29, 3, DARK)
      k.quad(lit ? 'glow' : 'flat', [x - ww / 2, y + 1, 2.6], [x + ww / 2, y + 1, 2.6], [x + ww / 2, y + 26, 2.6], [x - ww / 2, y + 26, 2.6], lit ? ['#ffd9a0', '#ffd9a0', '#c9f4ff', '#ffc4e4'][(r() * 4) | 0] : '#38406a', [0.75, 0.75, 1, 1])
      if (h.kind !== 'mall' && r() < 0.6) {
        // 鐵窗：往外凸的欄杆，裡面放盆栽
        for (let b = 0; b <= 5; b++) k.box('flat', x - ww / 2 + (b / 5) * ww, y - 1, 11, 1.4, 27, 1.4, '#c3c8dc')
        for (const q of [-1, 12, 25]) k.box('flat', x, y + q, 11, ww + 2, 1.4, 1.4, '#c3c8dc')
        k.box('flat', x, y - 2, 6, ww + 2, 1.5, 11, '#8f94ac')
        if (r() < 0.6) bush(k, r, x + (r() - 0.5) * ww * 0.5, y - 1, 7, 0.36)
      } else if (r() < 0.5) {
        // 冷氣
        k.box('flat', x + ww * 0.2, y - 6, 9, 17, 12, 14, '#d4d9e6')
        k.box('flat', x + ww * 0.2, y - 4, 16.2, 10, 8, 0.8, '#7f86a0')
      }
    }
  }
  // 大樓邊緣的霓虹燈管
  for (const s of [-1, 1]) k.box('glow', s * (w / 2 + 0.5), y0, 1, 2, h.h - y0 - 4, 2, neon)
  k.box('glow', 0, h.h - 3, 1.5, w, 2, 2, neon)
  k.box('flat', 0, h.h, -d / 2, w + 6, 7, d + 6, '#2c4559')
  // 屋頂：水塔、鐵皮屋、天線
  const y = h.h + 7
  for (const s of [-0.28, -0.12]) {
    k.cyl('flat', w * s, y + 8, -d * 0.6, 11, 11, 24, 12, '#cdd5e6')
    k.cyl('flat', w * s, y + 32, -d * 0.6, 11, 3, 5, 12, '#a7b0c8')
    k.box('flat', w * s, y, -d * 0.6, 17, 8, 17, STEEL)
  }
  k.box('metal', w * 0.22, y, -d * 0.55, w * 0.36, 26, d * 0.5, ['#5f9a7c', '#9a5f6c', '#5f7c9a'][(r() * 3) | 0])
  k.box('flat', w * 0.4, y, -d * 0.2, 2, 46, 2, STEEL)
  k.box('glow', w * 0.4, y + 46, -d * 0.2, 4, 4, 4, '#ff5a5a')
  if (h.signs[0]) {
    const tall = Math.min(26 * [...h.signs[0]].length + 12, h.h - y0 - 24)
    k.box('flat', -w / 2 + 14, h.h - tall - 14, 12, 28, tall + 4, 10, DARK)
    sign(h.signs[0], neon, -w / 2 + 14, h.h - 12 - tall / 2, 17.6, 25, tall, true, group)
    k.card('aura', -w / 2 + 14, h.h - 12 - tall / 2, 26, tall * 1.7, neon, 0, undefined, 0.22)
  }
  if (h.signs[1]) {
    const other = neon === CYAN ? PINK : CYAN
    k.box('flat', w * 0.14, h.h + 5, 2, w * 0.62, 34, 5, DARK)
    sign(h.signs[1], other, w * 0.14, h.h + 23, 5, w * 0.6, 30, false, group)
  }
}

/** 夜城宮：燕尾脊的廟，屋脊描上霓虹 */
function temple(k: Kit, h: Shop, sign: Sign) {
  const { w, d } = h
  k.at(h.x, 0, h.z, () => {
    k.box('stone', 0, 0, -d / 2 + 4, w, 10, d, '#a39db8')
    k.box('plaster', 0, 10, -40 - (d - 40) / 2, w - 16, 70, d - 40, h.wall)
    k.quad('glow', [-26, 10, -39], [26, 10, -39], [26, 62, -39], [-26, 62, -39], '#ffca7a', [0.7, 0.7, 1, 1])
    for (const s of [-1, 1]) {
      k.box('flat', s * 13, 10, -38, 24, 50, 2, '#8a2430')
      k.cyl('flat', s * 62, 34, -38, 15, 15, 1, 16, '#d9a83c')
      for (const x of [34, w / 2 - 14]) {
        k.cyl('flat', s * x, 10, -4, 6, 6, 66, 10, '#c0342f')
        k.cyl('glow', s * x, 24, -4, 6.8, 6.8, 2, 10, h.neon)
        k.cyl('glow', s * x, 62, -4, 6.8, 6.8, 2, 10, h.neon)
      }
      redLantern(k, s * 50, 50, 2, 1.1)
      // 石獅子
      k.box('stone', s * 34, 10, 6, 14, 8, 12, '#bdb8cc')
      k.box('stone', s * 34, 18, 6, 10, 14, 9, '#d5d1e0')
      k.box('glow', s * 34, 27, 11, 6, 2, 1, CYAN)
    }
    k.cyl('flat', 0, 10, 8, 12, 14, 14, 10, '#d9a83c')
    k.box('flat', 0, 74, -d / 2, w + 4, 8, d + 4, '#d9a83c')
    // 屋頂往兩端翹起來
    const n = 12
    const rise = (u: number) => 30 + 26 * Math.abs(u) ** 3
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i / n) * 2 - 1, ((i + 1) / n) * 2 - 1]
      const X = w / 2 + 12
      const eave = (u: number) => 78 + 12 * Math.abs(u) ** 3
      const top = (u: number) => 84 + rise(u)
      const tone = i % 2 ? '#e08a3c' : '#d47a34'
      k.slab('shingle', [a * X, eave(a), 14], [b * X, eave(b), 14], [b * X, top(b), -46], [a * X, top(a), -46], 5, tone, '#8a3a2c')
      k.slab('shingle', [b * X, eave(b), -d], [a * X, eave(a), -d], [a * X, top(a), -46], [b * X, top(b), -46], 5, tone, '#8a3a2c')
      k.slab('flat', [a * X, top(a) + 9, -42], [b * X, top(b) + 9, -42], [b * X, top(b) + 9, -50], [a * X, top(a) + 9, -50], 9, '#3fae9c', '#2b7d72')
      k.slab('glow', [a * X, top(a) + 11, -44], [b * X, top(b) + 11, -44], [b * X, top(b) + 11, -48], [a * X, top(a) + 11, -48], 2, PINK, PINK)
      k.slab('glow', [a * X, eave(a) - 3, 15], [b * X, eave(b) - 3, 15], [b * X, eave(b) - 3, 13], [a * X, eave(a) - 3, 13], 2, CYAN, CYAN)
    }
    k.cyl('glow', 0, 124, -46, 7, 7, 14, 10, '#ffe45c')
    k.card('aura', 0, 130, -40, 90, '#ffb347', 0, undefined, 0.5)
  })
  sign(h.name, h.neon, h.x, 69, h.z + 16, 78, 22)
}

// ---------- 城牆與大門 ----------
/** 城牆上的大螢幕：名片上那張臺北夜景，前面掛著盾牌 LOGO 與「夜」「城」 */
const MURAL = { w: 740, h: 226, y: 146 }
function mural(city: HTMLImageElement) {
  const q = 2
  const [w, h] = [MURAL.w * q, MURAL.h * q]
  return paint(w, h, (c) => {
    bevel(c, 8, 8, w - 16, h - 16, 44)
    c.save()
    c.clip()
    // 裁掉上面的天空與下面的河，留下山、橋和高樓
    const cut = (city.width * h) / w
    c.drawImage(city, 0, city.height * 0.84 - cut, city.width, cut, 0, 0, w, h)
    const g = c.createLinearGradient(0, h * 0.7, 0, h)
    g.addColorStop(0, 'rgba(1, 13, 23, 0)')
    g.addColorStop(1, 'rgba(1, 13, 23, 0.85)')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    c.restore()
    c.strokeStyle = CYAN
    c.lineWidth = 6
    c.shadowColor = CYAN
    c.shadowBlur = 18
    bevel(c, 12, 12, w - 24, h - 24, 42)
    c.stroke()
    c.shadowBlur = 0
    slashes(c, 66, 34, 20)
    slashes(c, w - 140, h - 54, 20)
    c.fillStyle = '#fff'
    c.font = `italic 700 26px "Exo 2", Inter, sans-serif`
    c.textBaseline = 'middle'
    c.fillText('NIGHT CASTLE // CITY GATE', 150, 45)
  })
}
/** 「夜」「城」：名片上的平行四邊形招牌（形狀同 assets/card 的 pink.svg、cyan.svg） */
function gateSign(word: string, color: string, flip: boolean) {
  return paint(456, 384, (c) => {
    c.translate(32, 32)
    c.scale(3, 3)
    c.beginPath()
    for (const [x, y] of [[3, 3], [114, 3], [128, 102], [17, 102]]) c.lineTo(flip ? 131 - x : x, y)
    c.closePath()
    c.fillStyle = 'rgba(9, 22, 44, 0.92)'
    c.fill()
    c.strokeStyle = color
    c.lineWidth = 5
    c.lineJoin = 'round'
    c.shadowColor = color
    c.shadowBlur = 30
    c.stroke()
    c.stroke()
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = `900 74px ${FONT}`
    c.fillStyle = color
    c.fillText(word, 65, 56)
    c.fillStyle = '#fff'
    c.shadowBlur = 12
    c.fillText(word, 65, 56)
  })
}

/** 開發者大樓後面的遠景：同一張夜景，晚上才亮出來，邊緣淡出接到後面的樓房 */
const VIEW = { x: 4400, z: -742, w: 2400, h: 1350 }
function backdrop(city: HTMLImageElement) {
  return paint(1344, 756, (c) => {
    c.drawImage(city, 0, 0, 1344, 756)
    c.globalCompositeOperation = 'destination-in'
    const g = c.createLinearGradient(0, 0, 1344, 0)
    for (const [t, a] of [[0, 0], [0.12, 1], [0.88, 1], [1, 0]]) g.addColorStop(t, `rgba(0, 0, 0, ${a})`)
    c.fillStyle = g
    c.fillRect(0, 0, 1344, 756)
  })
}
function cityWall(k: Kit, lights: Light[]) {
  const { x0, x1, z, d, h } = WALL
  k.box('stone', (x0 + x1) / 2, 0, z - d / 2, x1 - x0, h, d, '#4b6379')
  k.box('stone', (x0 + x1) / 2, 0, z + 5, x1 - x0, 22, 10, '#364d62')
  k.box('flat', (x0 + x1) / 2, h, z - d / 2, x1 - x0, 8, d + 14, '#6d8aa0')
  for (let x = x0 + 20; x < x1; x += 44) k.box('stone', x, h + 8, z + 2, 24, 20, 10, '#5a748b')
  // 裝甲板的縱向接縫與管線
  for (let x = x0 + 60; x < x1 - 20; x += 112) {
    if (Math.abs(x - WALL.logo) < MURAL.w / 2 + 16) continue
    k.box('metal', x, 22, z + 3, 16, h - 34, 8, '#5f7b92')
    k.box('glow', x, 40, z + 8, 3, h - 74, 1.5, x < WALL.logo ? PINK : CYAN)
    k.box('flat', x + 44, 30, z + 2, 46, 2, 3, '#2c4559')
    k.box('flat', x + 44, h - 60, z + 2, 46, 2, 3, '#2c4559')
    lights.push({ x, z: z + 40, color: x < WALL.logo ? PINK : CYAN, size: 110 })
  }
  k.box('glow', (x0 + x1) / 2, h - 8, z + 1, x1 - x0, 3, 2, CYAN)
  k.box('glow', (x0 + x1) / 2, 24, z + 10.5, x1 - x0, 2, 1, PINK)
  // 城市夜景大螢幕的支架
  for (const s of [-1, 1]) for (const y of [70, 196]) k.box('metal', WALL.logo + s * (MURAL.w / 2 + 2), y, z + 5, 18, 26, 10, STEEL)
  k.card('aura', WALL.logo, 140, z + 20, 460, CYAN, 0, undefined, 0.22)
  lights.push({ x: WALL.logo, z: z + 80, color: CYAN, size: 230 })
}

function cityGate(k: Kit, sign: Sign, lights: Light[]) {
  const { x, w, north, south, top } = CITY_GATE
  for (const [z, d] of [[north, 70], [south, 46]]) {
    k.box('stone', x, 0, z, w, top, d, '#4b6379')
    k.box('metal', x, 0, z, w + 8, 16, d + 8, STEEL)
    k.box('flat', x, top - 12, z, w + 8, 12, d + 8, '#6d8aa0')
    for (const s of [-1, 1]) k.box('glow', x + s * (w / 2 + 0.5), 20, z + d / 2 - 3, 2, top - 40, 3, s < 0 ? PINK : CYAN)
  }
  const [z0, z1] = [north - 35, south + 23]
  k.box('metal', x, top, (z0 + z1) / 2, w, 30, z1 - z0, '#456076')
  k.box('flat', x, top + 30, (z0 + z1) / 2, w + 12, 6, z1 - z0 + 12, '#6d8aa0')
  for (const s of [-1, 1]) k.box('glow', x + s * (w / 2 + 6), top + 33, (z0 + z1) / 2, 2, 4, z1 - z0 + 12, s < 0 ? PINK : CYAN)
  for (let z = z0 + 30; z < z1; z += 44) k.box('glow', x, top + 36, z, w - 26, 1.5, 5, '#c08bff')
  // 地上的感應線
  for (const s of [-1, 1]) k.box('glow', x + s * 26, 0.3, 22, 3, 0.6, 220, s < 0 ? PINK : CYAN)
  sign('夜城', PINK, x, 98, south + 23.8, 46, 92, true)
  sign('入城', CYAN, x, top + 15, south + 23.8, 62, 26)
  lights.push({ x, z: 20, color: '#8f5fff', size: 170 }, { x, z: south + 50, color: PINK, size: 110 })
}

// ---------- 躲藏點 ----------
function cover(k: Kit, r: () => number, c: Cover, sign: Sign, lights: Light[]) {
  const { w, d, h } = c
  const y = c.y ?? 0
  k.at(c.x, y, c.z, () => {
    if (c.kind === 'container') {
      k.box('metal', 0, 3, 0, w, h - 5, d, c.color)
      for (const q of [0, h - 5]) k.box('flat', 0, q, 0, w + 3, 5, d + 3, DARK)
      for (const s of [-1, 1]) k.box('flat', s * (w / 2 - 1), 0, d / 2, 5, h, 3, DARK)
      k.box('flat', w * 0.2, h * 0.35, d / 2 + 0.6, w * 0.34, h * 0.3, 1, '#ece8f6')
      k.box('glow', -w * 0.28, h - 13, d / 2 + 1, w * 0.26, 2.5, 1.5, CYAN)
    } else if (c.kind === 'vending') {
      const n = 3
      for (let i = 0; i < n; i++) {
        const [x, q] = [-w / 2 + (w / n) * (i + 0.5), w / n - 3]
        const tone = [c.color, '#f4f1fb', '#ff6a8a'][i]
        k.box('flat', x, 0, 0, q, h, d, tone)
        k.box('glow', x - 2, 32, d / 2 + 0.6, q - 9, h - 42, 1, '#e4f8ff')
        for (let row = 0; row < 3; row++) for (let m = 0; m < 4; m++) k.box('flat', x - q / 2 + 6 + m * 4.4, 35 + row * 14, d / 2 + 1.6, 3, 8, 1, ['#e0483c', '#3f9ae0', '#f0b83c', '#4fb878'][(r() * 4) | 0])
        k.box('flat', x, 10, d / 2 + 0.6, q - 8, 11, 1, DARK)
      }
    } else if (c.kind === 'truck') {
      // 藍色小貨車，後面有篷子
      const cab = w * 0.28
      k.box('flat', w / 2 - cab / 2, 14, 0, cab, 44, d - 6, c.color)
      k.box('glow', w / 2 - cab / 2, 36, (d - 6) / 2 + 0.5, cab - 14, 15, 1, '#bfeaff')
      k.box('flat', -cab / 2, 12, 0, w - cab, 14, d, c.color)
      k.box('metal', -cab / 2, 26, 0, w - cab - 2, h - 26, d - 2, '#8f94b4')
      k.box('glow', -cab / 2, h - 9, d / 2 + 0.2, w - cab - 8, 2.5, 1, PINK)
      k.box('glow', w / 2, 20, d / 2 - 8, 2, 7, 8, '#fff0c0')
      for (const x of [-w * 0.32, w * 0.32]) k.at(x, 11, d / 2 - 5, () => k.cyl('flat', 0, 0, 0, 11, 11, 6, 12, '#1c1828'), Math.PI / 2, 'x')
    } else if (c.kind === 'dumpster') {
      k.box('metal', 0, 6, 0, w, h - 14, d, c.color)
      k.box('flat', 0, h - 10, 0, w + 5, 8, d + 5, DARK)
      for (const x of [-w * 0.3, w * 0.1]) k.cyl('flat', x, h - 2, 0, 13, 5, 13, 8, '#3a3850')
      k.box('glow', w * 0.28, h * 0.45, d / 2 + 0.8, 13, 13, 1, '#7dff9a')
    } else if (c.kind === 'planter') {
      k.box('stone', 0, 0, 0, w, 26, d, '#77739a')
      k.box('glow', 0, 24, 0, w + 2, 2, d + 2, '#4fd8a8')
      for (let x = -w / 2 + 14; x <= w / 2 - 12; x += 19) k.foliage(r, x, 48 + r() * 6, 0, 18, 24, 26, 21, GREENS)
    } else if (c.kind === 'booth') {
      k.box('flat', 0, 0, 0, w, 6, d, DARK)
      k.box('flat', 0, 6, -d / 2 + 3, w, h - 14, 5, '#3a4a78')
      for (const s of [-1, 1]) {
        k.box('flat', (s * w) / 2 - s * 3, 6, 0, 5, h - 14, d - 2, '#3a4a78')
        k.box('glow', (s * w) / 2, 10, d / 2 - 1, 2, h - 22, 2, c.color)
      }
      k.box('glow', 0, 42, -d / 2 + 7, 24, 20, 2, '#9fe8ff')
      k.box('flat', 0, h - 10, 0, w + 6, 10, d + 6, c.color)
    } else if (c.kind === 'billboard') {
      for (const s of [-1, 1]) k.box('metal', s * (w / 2 - 12), 0, 0, 9, 26, 12, STEEL)
      k.box('flat', 0, 14, 0, w, h - 14, 10, DARK)
    } else {
      // 疊起來的貨物，蓋著帆布
      k.box('plank', 0, 0, 0, w + 4, 6, d + 4, '#6d5a4c')
      k.box('plank', -w * 0.22, 6, 0, w * 0.52, h * 0.5, d - 6, c.color)
      k.box('plank', w * 0.26, 6, 2, w * 0.44, h * 0.42, d - 10, '#a08a6c')
      k.box('plank', 0, h * 0.54, -3, w * 0.62, h * 0.42, d - 14, '#7f8aa8')
      k.box('flat', 0, h * 0.74, (d - 14) / 2 - 2.4, w * 0.62, 3, 1, '#ffe45c')
    }
  })
  if (c.kind === 'booth') sign('電話', c.color, c.x, y + h - 5, c.z + d / 2 + 3.6, w, 12)
  if (c.kind === 'billboard') sign('躲好了沒？', c.color, c.x, y + h / 2 + 7, c.z + 5.6, w - 6, h - 20)
  if (!y) lights.push({ x: c.x, z: c.z + d / 2 + 18, color: ['container', 'cargo', 'dumpster', 'planter'].includes(c.kind) ? '#2f5f7a' : c.color, size: 84 })
}

function lampPost(k: Kit, x: number, z: number, i: number, lights: Light[]) {
  const y = ground(x, z)
  const color = i % 2 ? '#8fe8ff' : '#ffb0e0'
  k.at(x, y, z, () => {
    k.box('metal', 0, 0, 0, 11, 9, 11, STEEL)
    k.box('flat', 0, 9, 0, 4, 92, 4, '#6a7090')
    k.box('glow', 0, 30, 2.4, 1.6, 48, 1, color)
    k.box('flat', 0, 99, 5, 6, 4, 26, '#6a7090')
    k.box('glow', 0, 97, 8, 5, 2, 19, '#fff4e0')
    k.card('aura', 0, 96, 16, 96, color, 0, undefined, 0.5)
  })
  lights.push({ x, z: z + 10, color: i % 2 ? '#5fb8d8' : '#d880c0', size: 130 })
}

/** 烤香腸攤：夜市推車 */
function stall(k: Kit, x: number, z: number, sign: Sign, lights: Light[]) {
  k.at(x, 0, z, () => {
    k.box('metal', 0, 8, 8, 104, 28, 26, '#8f97b4')
    k.box('glow', 0, 12, 21.6, 98, 2, 1, PINK)
    k.box('glow', 0, 31, 21.6, 98, 2, 1, CYAN)
    for (const s of [-1, 1]) k.at(s * 40, 8, 18, () => k.cyl('flat', 0, -3, 0, 8, 8, 6, 12, DARK), Math.PI / 2, 'x')
    k.box('flat', 0, 36, 8, 110, 4, 34, '#c5cbe0')
    k.box('flat', 0, 40, 10, 84, 4, 20, '#3a3850')
    k.box('glow', 0, 42, 10, 78, 2.6, 15, '#ff7a30')
    for (let i = -6; i <= 6; i++) k.box('flat', i * 6.4, 45, 10, 1.4, 1.4, 19, '#2b2a33')
    for (const s of [-1, 1]) {
      k.box('flat', s * 50, 36, 20, 4, 54, 4, STEEL)
      k.box('flat', s * 50, 0, -14, 4, 112, 4, STEEL)
    }
    const n = 8
    for (let i = 0; i < n; i++) {
      const [l, q] = [-61 + (i / n) * 122, -61 + ((i + 1) / n) * 122]
      const c = i % 2 ? '#f4f1fb' : '#e0407c'
      k.slab('flat', [l, 90, 36], [q, 90, 36], [q, 116, -18], [l, 116, -18], 2, c, c)
    }
    k.box('glow', 0, 87, 37, 122, 2.5, 2, '#ffe45c')
    k.card('aura', 0, 60, 30, 150, '#ff8a3a', 0, undefined, 0.4)
  })
  sign('烤香腸', '#ffb347', x, 128, z - 12, 92, 24)
  lights.push({ x, z: z + 46, color: '#ff8a3a', size: 130 })
}

// ---------- 高低差、後巷、捷運 ----------
function platform(k: Kit) {
  const { x0, x1, z, h } = TERRACE
  // 平台下面是店家的後門與管線，邊緣有欄杆；樓梯口留空
  const gap = stairs.filter((s) => s.axis === 'z').map((s) => [s.lo, s.hi])
  k.quad('metal', [x0, 0, z], [x1, 0, z], [x1, h, z], [x0, h, z], '#5a5f7e', [0.6, 0.6, 1, 1])
  k.quad('metal', [x0, 0, -620], [x0, 0, z], [x0, h, z], [x0, h, -620], '#4f5472')
  k.quad('metal', [x1, 0, z], [x1, 0, -620], [x1, h, -620], [x1, h, z], '#4f5472')
  k.quad('metal', [x0, h, z], [x1, h, z], [x1, h, -640], [x0, h, -640], '#767c9c')
  const rail = (a: number, b: number) => {
    k.box('flat', (a + b) / 2, h - 3, z, b - a, 5, 7, '#3a3658')
    k.box('glow', (a + b) / 2, h - 6, z + 2, b - a, 2, 1, PINK)
    for (let x = a; x <= b; x += Math.max(20, (b - a) / Math.round((b - a) / 42))) k.box('flat', x, h, z, 3, 24, 3, '#9aa0c0')
    for (const y of [12, 23]) k.box('flat', (a + b) / 2, h + y, z, b - a, 2, 2, '#9aa0c0')
  }
  let from = x0
  for (const [a, b] of gap) {
    rail(from, a - 6)
    from = b + 6
  }
  rail(from, x1)
  for (let x = x0 + 50; x < x1 - 20; x += 104) {
    if (gap.some(([a, b]) => x > a - 40 && x < b + 40)) continue
    k.box('flat', x, 0, z + 1, 32, 48, 4, DARK)
    k.box('glow', x, 50, z + 3, 26, 3, 3, x % 3 ? CYAN : '#ffb347')
  }
  for (const s of stairs) {
    const n = Math.round(s.h / 9)
    const dir = Math.sign(s.to - s.from)
    const run = Math.abs(s.to - s.from) / n
    const [mid, wide] = [(s.lo + s.hi) / 2, s.hi - s.lo]
    for (let i = 0; i < n; i++) {
      const at = s.from + dir * (i + 0.5) * run
      const top = ((i + 1) / n) * s.h
      const [x, z2, w, d] = s.axis === 'z' ? [mid, at, wide, run] : [at, mid, run, wide]
      k.box('metal', x, 0, z2, w, top - 1, d, i % 2 ? '#767c9c' : '#6a7090')
      if (s.axis === 'z') k.box('glow', mid, top - 1, at - dir * run * 0.5, wide, 1.2, 1.4, i % 2 ? PINK : CYAN)
      else k.box('glow', at - dir * run * 0.5, top - 1, mid, 1.4, 1.2, wide, i % 2 ? PINK : CYAN)
    }
  }
}

/** 捷運列車；回傳每一格要做的事 */
function train(scene: THREE.Scene, mats: ReturnType<typeof createMaterials>['list']) {
  const group = new THREE.Group()
  const k = new Kit()
  for (let i = 0; i < 5; i++) {
    const x = i * 158
    k.box('flat', x, 6, 0, 152, 40, 34, '#dfe4f2')
    k.box('flat', x, 6, 0, 153, 9, 35, '#3f7fd0')
    k.box('glow', x, 24, 17.4, 136, 14, 1, '#d8f6ff')
    for (const d of [-44, 0, 44]) k.box('flat', x + d, 14, 18, 18, 28, 1, '#a9b2cc')
    k.box('glow', x, 45, 17, 150, 2, 2, CYAN)
  }
  k.build(mats, group)
  group.position.set(-9999, RAIL.y + 10, RAIL.z)
  scene.add(group)
  return (now: number) => {
    // 每 34 秒一班，兩個方向輪流
    const t = now / 34_000
    const p = (t % 1) * 3.2
    group.visible = p < 1
    if (group.visible) group.position.x = -1700 + (Math.floor(t) % 2 ? 1 - p : p) * 8200
  }
}

/** 空中的飛行車與晚上升起的天燈 */
function sky(scene: THREE.Scene, mats: ReturnType<typeof createMaterials>['list'], halo: THREE.Texture) {
  const cars = Array.from({ length: 9 }, (_, i) => {
    const g = new THREE.Group()
    const k = new Kit()
    const color = ['#e0407c', '#3f9ae0', '#e8b03c', '#6a5ae0'][i % 4]
    k.box('flat', 0, 0, 0, 40, 9, 18, color)
    k.box('glow', 2, 9, 0, 20, 7, 14, '#bfeaff')
    k.box('glow', 0, -2, 0, 34, 2, 12, i % 2 ? PINK : CYAN)
    k.box('glow', 20, 3, 0, 2, 4, 14, '#fff4d0')
    k.box('glow', -20, 3, 0, 2, 4, 14, '#ff4a4a')
    k.build(mats, g)
    scene.add(g)
    const way = i % 2 ? 1 : -1
    g.rotation.y = way > 0 ? 0 : Math.PI
    return { g, way, y: 128 + (i % 3) * 26, z: -350 - i * 42, speed: 0.1 + (i % 4) * 0.028, from: i * 911 }
  })
  const lanterns = Array.from({ length: 14 }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: '#ffb060', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))
    scene.add(s)
    return { s, x: 300 + i * 340, phase: (i * 0.37) % 1 }
  })
  return (now: number, night: number) => {
    for (const c of cars) {
      const span = WORLD_W + 1600
      const x = (now * c.speed + c.from) % span
      c.g.position.set(c.way > 0 ? x - 800 : span - 800 - x, c.y + Math.sin(now / 700 + c.from) * 3, c.z)
    }
    for (const { s, x, phase } of lanterns) {
      const t = (now / 46_000 + phase) % 1
      s.visible = night > 0.55
      s.position.set(x + Math.sin(t * 9 + phase * 7) * 26, 40 + t * 330, -640 + t * 120)
      s.scale.set(26, 34, 1)
      s.material.opacity = Math.min(1, t * 8, (1 - t) * 5) * night
    }
  }
}

/** 後面的城市：越遠越高 */
function skyline(k: Kit, r: () => number) {
  const tones = ['#6f6a96', '#5a6590', '#7d6a92', '#55708a', '#6a5c86']
  const words = [CYAN, PINK, '#ffe45c', '#7dff9a', '#c08bff']
  for (let row = 0; row < 3; row++)
    for (let x = -860; x < 5700; ) {
      const w = 110 + r() * 130
      const h = 190 + row * 130 + r() * 220
      const z = -790 - row * 165
      k.box('city', x + w / 2, 0, z, w, h, 110, tones[(r() * 5) | 0])
      const neon = words[(r() * 5) | 0]
      // 屋頂：平台、水塔與紅色警示燈
      k.box('flat', x + w / 2, h, z, w + 6, 6, 116, '#2b2748')
      if (r() < 0.6) k.box('flat', x + w * (0.3 + r() * 0.4), h + 6, z - 10, 26 + r() * 30, 14 + r() * 20, 40, '#383258')
      if (r() < 0.35) {
        k.box('flat', x + w * 0.5, h + 6, z + 20, 3, 60, 3, '#383258')
        k.box('glow', x + w * 0.5, h + 66, z + 20, 6, 6, 6, '#ff4a5e')
      }
      if (r() < 0.3) k.box('glow', x + w / 2, h + 1, z + 58.5, w, 3, 1, neon)
      if (r() < 0.62) k.box('glow', x + w * (0.15 + r() * 0.7), 14, z + 56, 5 + r() * 9, 80 + r() * 100, 2, neon)
      if (r() < 0.5) {
        const y = 36 + r() * 70
        k.box('glow', x + w / 2, y, z + 56, w * 0.72, 4, 2, neon)
        k.box('glow', x + w / 2, y + 26, z + 56, w * 0.72, 4, 2, neon)
        k.box('flat', x + w / 2, y + 4, z + 55.5, w * 0.72, 22, 2, DARK)
      }
      x += w + 8 + r() * 30
    }
}

function railway(k: Kit) {
  const { z, y } = RAIL
  k.box('stone', 2400, y - 12, z, 6600, 18, 58, '#8f8ba6')
  k.box('glow', 2400, y - 8, z + 29.5, 6600, 2, 1, CYAN)
  for (const s of [-8, 8]) k.box('flat', 2400, y + 6, z + s, 6600, 3, 3, '#2c4559')
  for (let x = -840; x < 5700; x += 250) {
    k.box('stone', x, 0, z, 34, y - 12, 34, '#7f7a98')
    k.box('stone', x, y - 30, z, 50, 18, 54, '#8f8ba6')
  }
}

/** 市集：先空著，只有攤位的框、招牌與燈籠 */
function market(k: Kit, sign: Sign, plate: (map: THREE.Texture, x: number, y: number, z: number, w: number, h: number) => void, lights: Light[]) {
  const mid = (MARKET.x0 + MARKET.x1) / 2
  pads.forEach(([x, z], i) => {
    const color = [CYAN, PINK, '#ffe45c', '#7dff9a'][i % 4]
    const { w, d } = PAD
    for (const s of [-1, 1]) {
      k.box('glow', x, 0.3, z + (s * d) / 2, w, 1, 2.5, color)
      k.box('glow', x + (s * w) / 2, 0.3, z, 2.5, 1, d, color)
    }
    plate(
      paint(256, 180, (c) => {
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.fillStyle = color
        c.font = `900 84px ${FONT}`
        c.fillText(String(i + 1).padStart(2, '0'), 128, 74)
        c.font = `700 30px ${FONT}`
        c.fillText('攤位保留', 128, 142)
      }), x, 0.8, z, w * 0.8, d * 0.8)
    lights.push({ x, z, color, size: 70 })
  })
  // 北側的大招牌與兩排燈籠
  const z = MARKET.z0 + 6
  for (const s of [-1, 1]) {
    k.box('metal', mid + s * 190, 0, z, 14, 150, 14, STEEL)
    k.box('glow', mid + s * 190, 10, z + 7.6, 3, 130, 1, PINK)
  }
  k.box('flat', mid, 92, z, 372, 60, 10, DARK)
  sign('夜城市集　籌備中', '#ffb347', mid, 122, z + 5.8, 364, 52)
  lights.push({ x: mid, z: z + 70, color: '#ffa040', size: 220 })
  for (const [zz, y] of [[-252, 104]])
    for (let i = 0; i < 13; i++) {
      const u = i / 12
      redLantern(k, MARKET.x0 + 30 + u * (MARKET.x1 - MARKET.x0 - 60), y - Math.sin(((u * 3) % 1) * Math.PI) * 14, zz, 0.9)
    }
}

/** 路面標線、河邊欄杆、機車 */
function details(k: Kit, r: () => number) {
  // 中線與人行道的路緣
  for (let x = -860; x < 5700; x += 74) k.box('flat', x, 0.2, 33, 38, 0.5, 3, '#e9e2c8')
  for (const z of [-62, 128]) k.box('flat', 2400, 0, z, 6600, 1.6, 5, '#a7a2c0')
  for (const x of [1000, 2310, 3280, 4030]) for (let z = -48; z < 124; z += 19) k.box('flat', x, 0.3, z, 44, 0.6, 9, '#ded9ec')
  // 機車待轉格
  for (const x of [2380, 4110]) {
    for (const s of [-1, 1]) {
      k.box('flat', x + s * 26, 0.3, 92, 3, 0.6, 44, '#ded9ec')
      k.box('flat', x, 0.3, 92 + s * 22, 55, 0.6, 3, '#ded9ec')
    }
  }
  const z = EDGE.z1 + 16
  k.box('stone', 2400, -46, z + 8, 6600, 48, 12, '#6a6684')
  k.box('flat', 2400, 26, z, 6600, 3, 4, '#aab0cc')
  k.box('glow', 2400, 14, z, 6600, 2, 2, CYAN)
  for (let x = -860; x < 5700; x += 58) k.box('flat', x, 0, z, 4, 27, 4, '#7a80a0')
  // 後巷盡頭的浪板圍籬
  for (let x = WALL.x1; x < 5700; x += 120) k.box('metal', x + 60, ground(x + 60, -600), -626, 118, 34 + r() * 12, 5, ['#5f7c8a', '#7a6a8c', '#6a8a7c'][(r() * 3) | 0])
  // 東邊的盡頭
  for (const zz of [-520, -390, -260, 40, 170, 300]) k.box('metal', WORLD_W + 26, 0, zz, 16, 36, 96, '#e0a03c')
  for (const [x, z2, color] of scooters)
    k.at(x, 0, z2, () => {
      for (const q of [-15, 15]) k.at(-3, 7, q, () => k.cyl('flat', 0, 0, 0, 7, 7, 6, 10, '#1c1828'), -Math.PI / 2, 'z')
      k.box('flat', 0, 8, 0, 9, 8, 30, color)
      k.box('flat', 0, 16, -8, 9, 9, 17, color)
      k.box('flat', 0, 25, -8, 8, 3, 18, DARK)
      k.box('flat', 0, 14, 13, 8, 20, 5, color)
      k.box('flat', 0, 33, 12, 20, 2.5, 3, DARK)
      k.box('glow', 0, 25, 16, 5, 5, 1.5, '#fff4d0')
      k.box('glow', 0, 9, 0, 9.6, 1.4, 28, CYAN)
    })
  // 橫跨巷口的電線
  for (const x of [1306, 1764, 2708, 3300]) for (let i = 0; i < 3; i++) k.box('flat', x, 104 + i * 9, -150 - i * 22, 110, 1.2, 1.2, '#15112a')
}

export interface Town {
  /** 蓋一間大樓裡的房間，回傳收掉它的方法 */
  room: (view: RoomView) => () => void
  makeDecor: (code: string) => DecorModel | null
  /** 每一格呼叫：大樓的動物、捷運、飛行車；at 是自己站的位置 */
  move: (now: number, dt: number, at: { x: number; z: number }) => void
  setSky: (sky: Sky) => void
  /** 蓋佈告欄與各區的招牌；重蓋時先拆掉舊的 */
  setBoards: (list: Board[]) => void
}

/** 蓋好整條街 */
export function buildTown(scene: THREE.Scene, time: { value: number }, fog: THREE.Fog): Town {
  const { list, map, setNight } = createMaterials(time)
  const r = rng(2026)
  const k = new Kit()
  const lights: Light[] = []
  const night = { value: 0 }

  /** 有字的招牌：白天暗一點 */
  const faces: THREE.MeshBasicMaterial[] = []
  const plane = (map: THREE.Texture, w: number, h: number, parent: THREE.Object3D, more: THREE.MeshBasicMaterialParameters = {}) => {
    const mat = new THREE.MeshBasicMaterial({ map, ...more })
    faces.push(mat)
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat)
    parent.add(m)
    return m
  }
  const sign: Sign = (text, color, x, y, z, w, h, upright = false, parent = scene) => {
    plane(neonText(text, color, w, h, upright), w, h, parent).position.set(x, y, z)
    // 掛在店面樓上的招牌，座標是相對的
    const at = parent === scene ? { x: 0, z: 0 } : parent.position
    if (at.z + z > -300 && ground(at.x + x, at.z + z) === 0) lights.push({ x: at.x + x, z: at.z + z + 34, color, size: Math.min(190, 46 + Math.max(w, h) * 0.75) })
  }

  cityWall(k, lights)
  cityGate(k, sign, lights)
  for (const [word, x, color] of [['夜', WALL.logo - 205, PINK], ['城', WALL.logo + 205, CYAN]] as const) {
    plane(gateSign(word, color, color === CYAN), 190, 160, scene, { transparent: true, depthWrite: false }).position.set(x, 134, WALL.z + 14)
    lights.push({ x, z: WALL.z + 60, color, size: 170 })
  }
  const far = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false })
  const city = new Image()
  city.onload = () => {
    plane(mural(city), MURAL.w, MURAL.h, scene, { alphaTest: 0.5 }).position.set(WALL.logo, MURAL.y, WALL.z + 10.2)
    far.map = backdrop(city)
    far.needsUpdate = true
    const m = new THREE.Mesh(new THREE.PlaneGeometry(VIEW.w, VIEW.h), far)
    m.position.set(VIEW.x, VIEW.h / 2 - 300, VIEW.z)
    scene.add(m)
  }
  city.src = cityUrl
  // LOGO：白色線條外面加上青色的光
  const logo = document.createElement('canvas')
  logo.width = 560
  logo.height = 784
  const logoMap = new THREE.CanvasTexture(logo)
  logoMap.colorSpace = THREE.SRGBColorSpace
  logoMap.anisotropy = 4
  plane(logoMap, 186, 260, scene, { transparent: true, depthWrite: false }).position.set(WALL.logo, 141, WALL.z + 14)
  const img = new Image()
  img.onload = () => {
    const c = logo.getContext('2d')!
    // 盾牌裡面墊深色，夜景才不會干擾線條
    c.fillStyle = 'rgba(0, 14, 28, 0.88)'
    c.beginPath()
    for (const [x, y] of [[0.02, 0.085], [0.26, 0.075], [0.5, 0.01], [0.74, 0.075], [0.98, 0.085], [0.98, 0.68], [0.93, 0.75], [0.5, 0.985], [0.07, 0.75], [0.02, 0.68]]) c.lineTo(30 + x * 500, 42 + y * 700)
    c.fill()
    c.shadowColor = CYAN
    c.shadowBlur = 26
    c.drawImage(img, 30, 42, 500, 700)
    c.drawImage(img, 30, 42, 500, 700)
    c.shadowBlur = 0
    c.drawImage(img, 30, 42, 500, 700)
    logoMap.needsUpdate = true
  }
  img.src = `${import.meta.env.BASE_URL}street/logo.png`

  const uppers = shops.flatMap((h) => {
    if (h.kind === 'temple') {
      temple(k, h, sign)
      return []
    }
    shopGround(k, r, h, sign)
    const group = new THREE.Group()
    group.position.set(h.x, 0, h.z)
    const uk = new Kit()
    shopUpper(uk, r, h, group, sign)
    uk.build(list, group)
    scene.add(group)
    return [{ h, group }]
  })
  const makeDecor = createDecors(list)
  const moveHomes = buildHomes(scene, k, r, list, { windowAt, doorAt, lantern, bush }, makeDecor)
  lights.push({ x: homes.tower.x, z: homes.tower.z + 90, color: '#5fd8ff', size: 260 }, { x: homes.maomao.x, z: homes.maomao.z + 70, color: '#8fd8ff', size: 170 })
  zonePoles(k, lights)
  grills.forEach((g) => stall(k, g.x, g.z, sign, lights))
  lamps.forEach(([x, z], i) => lampPost(k, x, z, i, lights))
  covers.forEach((c) => cover(k, r, c, sign, lights))
  for (const c of crates)
    for (let i = 0; i < c.n; i++)
      k.at(c.x, i * CRATE, c.z, () => {
        k.box('metal', 0, 0, 0, CRATE, CRATE, CRATE, '#8f86b4')
        for (const y of [0, CRATE - 5]) k.box('flat', 0, y, 0, CRATE + 1.5, 5, CRATE + 1.5, DARK)
        k.box('glow', 0, CRATE / 2 - 1.5, CRATE / 2 + 0.6, CRATE * 0.6, 3, 1, '#ffe45c')
      })
  for (const b of benches)
    k.at(b.x, b.y ?? 0, b.z, () => {
      k.box('metal', 0, 15, 0, 62, 4, 18, '#8f97b4')
      k.box('metal', 0, 24, -9, 62, 12, 3, '#8f97b4')
      k.box('glow', 0, 13, 0, 58, 2, 14, CYAN)
      for (const x of [-25, 25]) k.box('flat', x, 0, 0, 5, 15, 16, DARK)
    })
  for (const [x, z, s] of trees) tree(k, r, x, 0, z, s)
  platform(k)
  railway(k)
  skyline(k, r)
  details(k, r)
  market(k, sign, (texture, x, y, z, w, h) => {
    const m = plane(texture, w, h, scene, { transparent: true, depthWrite: false })
    m.rotation.x = -Math.PI / 2
    m.position.set(x, y, z)
  }, lights)
  k.build(list, scene)

  // 地面最後做，才知道哪裡有燈
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(FAR.x1 - FAR.x0, FAR.z1 - FAR.z0).rotateX(-Math.PI / 2), groundMaterial(map, lights, night))
  floor.position.set((FAR.x0 + FAR.x1) / 2, 0, (FAR.z0 + FAR.z1) / 2)
  floor.receiveShadow = true
  scene.add(floor)
  const river = new THREE.Mesh(new THREE.PlaneGeometry(FAR.x1 - FAR.x0, 700).rotateX(-Math.PI / 2), waterMaterial(time, night, fog))
  river.position.set((FAR.x0 + FAR.x1) / 2, RIVER.y, RIVER.z + 350)
  scene.add(river)

  const moveTrain = train(scene, list)
  const moveSky = sky(scene, list, map.aura)
  const yard = new THREE.Group()
  scene.add(yard)

  return {
    makeDecor,
    room: (view) => buildRoom(scene, list, view),
    move(now, dt, at) {
      moveHomes(now, dt, at)
      // 走到店面後面時收起樓上，才看得到自己
      for (const { h, group } of uppers) group.visible = !(at.z < h.z - h.d && at.z > h.z - h.d - 330 && Math.abs(at.x - h.x) < h.w / 2 + 40)
      moveTrain(now)
      moveSky(now, night.value)
    },
    setSky(s) {
      night.value = s.night
      setNight(s.night)
      far.opacity = s.night ** 2
      for (const m of faces) m.color.setScalar(0.82 + 0.18 * s.night)
    },
    setBoards(items) {
      yard.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return
        o.geometry.dispose()
        const m = o.material as THREE.MeshBasicMaterial
        if (!m.userData.own) return
        m.map?.dispose()
        m.dispose()
      })
      yard.clear()
      const bk = new Kit()
      noticeBoards(bk, yard, items)
      bk.build(list, yard)
    },
  }
}
