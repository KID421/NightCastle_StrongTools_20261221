import * as THREE from 'three'
import { buildRoom, type RoomView } from './streetRoom'
import { Kit, createMaterials, paint, rng, type P, type Textures } from './streetKit'
import {
  benches, BOAT, bridges, CRATE, crates, dock, EDGE, inYard, grills, ground, HILL, houses, lamps, PLAZA, RIVER, stairs, TERRACE, trees, WINDMILL, WORLD_W, YARD,
  type House,
} from './streetWorld'
import { createDecors, type DecorModel } from './streetDecor'
import { buildHomes } from './streetHomes'
import { horses, noticeBoards, yards, type Board } from './streetYards'
import { GATE, HOME_KEYS, homes, zones, ZONE_KEYS } from './streetZones'

/** 夜城街道的小鎮：地面、河、房子、樹與路燈。全部由程式產生，沒有外部模型 */

const WOOD = '#8a5a3c'
const DARK = '#6b4430'
const TRIM = '#f0d9a8'
const GREENS = ['#9dbb4a', '#8aac42', '#b4c95a', '#7a9e3e']
const PINES = ['#7fa050', '#6d9148', '#94ad58']
const AUTUMN = ['#dfae48', '#d3953c', '#e8c560']
const FAR = { x0: -900, x1: 5700, z0: -1750, z1: 950 }

// ---------- 地面 ----------
/** 石板路畫在一張遮罩上，材質再依遮罩混合草地與石板，邊緣就會自然不規則 */
function pathMask() {
  const k = 0.32
  const w = Math.round((FAR.x1 - FAR.x0) * k)
  const h = Math.round((FAR.z1 - FAR.z0) * k)
  const t = paint(w, h, (c) => {
    const r = rng(77)
    // 綠色頻道：草地的明暗塊
    c.fillStyle = 'rgb(0, 128, 0)'
    c.fillRect(0, 0, w, h)
    for (let i = 0; i < 900; i++) {
      const [x, y, s] = [r() * w, r() * h, 12 + r() * 46]
      const g = c.createRadialGradient(x, y, 0, x, y, s)
      const n = r() < 0.5 ? 60 : 210
      g.addColorStop(0, `rgba(0, ${n}, 0, 0.28)`)
      g.addColorStop(1, `rgba(0, ${n}, 0, 0)`)
      c.fillStyle = g
      c.fillRect(x - s, y - s, s * 2, s * 2)
    }
    // 紅色頻道：路
    c.globalCompositeOperation = 'lighter'
    c.setTransform(k, 0, 0, k, -FAR.x0 * k, -FAR.z0 * k)
    c.strokeStyle = c.fillStyle = 'rgb(255, 0, 0)'
    c.lineCap = 'round'
    c.lineJoin = 'round'
    c.filter = 'blur(2px)'
    const road = (width: number, pts: number[][]) => {
      c.lineWidth = width
      c.beginPath()
      c.moveTo(pts[0][0], pts[0][1])
      for (let i = 1; i < pts.length - 1; i++) {
        const [a, b] = [pts[i], pts[i + 1]]
        c.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
      }
      const e = pts[pts.length - 1]
      c.lineTo(e[0], e[1])
      c.stroke()
    }
    // 主街與北邊的小路
    road(212, [[-900, 6], [600, 6], [1200, 16], [1700, 6], [2300, 14], [3000, 2], [3700, 12], [5700, 10]])
    road(82, [[-900, -400], [200, -428], [700, -414], [1200, -432], [1700, -426], [2100, -426]])
    road(82, [[1900, -426], [2400, -424], [2800, -432], [3300, -426], [3700, -424], [4050, -410], [4090, -300], [4060, -60]])
    // 南北向的連接
    road(76, [[415, 0], [425, -160], [395, -300], [430, -430]])
    road(72, [[1165, 0], [1185, -170], [1160, -300], [1190, -430]])
    road(80, [[1905, 0], [1915, -200], [1890, -330], [1930, -426]])
    road(190, [[2500, -40], [2500, -200]])
    road(150, [[2500, -330], [2500, -426]])
    road(90, [[3080, -40], [3060, -120]])
    // 南邊的四區與通往那裡的小路
    for (const key of ZONE_KEYS) {
      const { x, z } = zones[key]
      road(82, [[x, 60], [x + 5, GATE.z - 60], [x - 4, GATE.z + 30], [x, z]])
      c.beginPath()
      c.ellipse(x, z, YARD.rx, YARD.rz, 0, 0, 7)
      c.fill()
    }
    road(70, [[1290, 419], [1450, 419], [1590, 419]])
    // 廣場
    c.beginPath()
    c.arc(PLAZA.x, PLAZA.z, PLAZA.r + 32, 0, 7)
    c.fill()
    c.beginPath()
    c.arc(3745, -20, 135, 0, 7)
    c.fill()
    c.beginPath()
    c.arc(4540, 0, 150, 0, 7)
    c.fill()
  })
  t.colorSpace = THREE.NoColorSpace
  return t
}

function groundMaterial(map: Textures) {
  const m = new THREE.MeshLambertMaterial({ map: map.grass })
  const mask = pathMask()
  m.onBeforeCompile = (s) => {
    s.uniforms.uPath = { value: map.cobble }
    s.uniforms.uMask = { value: mask }
    s.vertexShader = `varying vec2 vAt;\n${s.vertexShader}`.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xz;',
    )
    s.fragmentShader = `uniform sampler2D uPath;\nuniform sampler2D uMask;\nvarying vec2 vAt;\n${s.fragmentShader}`.replace(
      '#include <map_fragment>',
      `vec2 area = (vAt - vec2(${FAR.x0}.0, ${FAR.z0}.0)) / vec2(${FAR.x1 - FAR.x0}.0, ${FAR.z1 - FAR.z0}.0);
      vec4 mask = texture2D(uMask, vec2(area.x, 1.0 - area.y));
      vec3 grass = texture2D(map, vAt / 210.0).rgb * (0.72 + mask.g * 0.62);
      vec3 stone = texture2D(uPath, (vAt + vec2(0.0, sin(vAt.x / 90.0) * 5.0)) * vec2(1.0, 1.1) / 260.0).rgb;
      stone *= 0.9 + 0.2 * mask.g;
      float edge = mask.r + (dot(stone, vec3(0.333)) - 0.55) * 0.5 + (grass.g - 0.35) * 0.35;
      float path = smoothstep(0.44, 0.56, edge);
      grass *= 1.0 - 0.3 * smoothstep(0.1, 0.45, edge);
      diffuseColor.rgb *= mix(grass, stone, path);`,
    )
  }
  return m
}

/** 廣場的圓形石板拼花：月亮與星星 */
function mosaic() {
  return paint(512, 512, (c) => {
    const ring = (r: number, color: string, w: number) => {
      c.strokeStyle = color
      c.lineWidth = w
      c.beginPath()
      c.arc(256, 256, r, 0, 7)
      c.stroke()
    }
    // 一圈一圈的扇形石板
    const r = rng(5)
    for (let k = 0; k < 7; k++) {
      const r0 = 246 - k * 26
      const n = Math.round(r0 / 7)
      for (let i = 0; i < n; i++) {
        const [a, b] = [(i / n) * Math.PI * 2, ((i + 0.9) / n) * Math.PI * 2]
        const v = r() * 30
        c.fillStyle = k === 2 ? `rgb(${108 + v}, ${128 + v}, ${142 + v})` : `rgb(${208 + v}, ${190 + v}, ${152 + v})`
        c.beginPath()
        c.arc(256, 256, r0, a, b)
        c.arc(256, 256, r0 - 23, b, a, true)
        c.fill()
      }
    }
    c.fillStyle = '#3f5870'
    c.beginPath()
    c.arc(256, 256, 118, 0, 7)
    c.fill()
    ring(118, '#d9b45c', 6)
    ring(248, '#7d6c56', 5)
    c.fillStyle = '#8ba3b5'
    for (let i = 0; i < 8; i++) {
      c.save()
      c.translate(256, 256)
      c.rotate((i * Math.PI) / 4)
      c.beginPath()
      c.moveTo(-9, -40)
      c.lineTo(0, i % 2 ? -84 : -112)
      c.lineTo(9, -40)
      c.fill()
      c.restore()
    }
    c.fillStyle = '#f0d078'
    c.beginPath()
    c.arc(256, 256, 58, 0, 7)
    c.fill()
    c.fillStyle = '#3f5870'
    c.beginPath()
    c.arc(280, 240, 50, 0, 7)
    c.fill()
    c.fillStyle = '#f6ead0'
    c.beginPath()
    for (let i = 0; i < 10; i++) c.lineTo(292 + Math.sin(i * 0.628) * (i % 2 ? 9 : 21), 238 - Math.cos(i * 0.628) * (i % 2 ? 9 : 21))
    c.fill()
  })
}

/** 河面：兩層流動的波紋、反光與岸邊的白沫 */
function waterMaterial(time: { value: number }, fog: THREE.Fog) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: time, uFog: { value: fog.color }, uNear: { get value() { return fog.near } }, uFar: { get value() { return fog.far } } },
    vertexShader: `varying vec2 vAt; varying float vDepth;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vAt = w.xz;
        vec4 v = viewMatrix * w;
        vDepth = -v.z;
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `uniform float uTime, uNear, uFar; uniform vec3 uFog; varying vec2 vAt; varying float vDepth;
      float hash(vec2 p) { p = fract(p * vec2(0.1031, 0.1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        vec2 p = floor(vAt / 2.0) * 2.0; // 像素感
        float flow = uTime * 26.0;
        float a = noise(vec2(p.x / 15.0, (p.y - flow) / 11.0));
        float b = noise(vec2(p.x / 6.0 + 9.0, (p.y - flow * 1.5) / 5.0));
        float big = noise(vec2(p.x / 60.0, (p.y - flow * 0.5) / 120.0));
        float w = a * 0.6 + b * 0.4;
        vec3 col = mix(vec3(0.022, 0.062, 0.075), vec3(0.10, 0.19, 0.18), smoothstep(0.25, 0.7, w * 0.6 + big * 0.4));
        col = mix(col, vec3(0.55, 0.42, 0.2), smoothstep(0.45, 0.95, big) * 0.55);
        col += vec3(1.0, 0.86, 0.56) * smoothstep(0.71, 0.79, w) * 0.4;
        float bank = min(p.x - ${RIVER.x0}.0, ${RIVER.x1}.0 - p.x);
        col = mix(col, vec3(0.62, 0.62, 0.48), smoothstep(26.0, 2.0, bank + b * 24.0) * 0.6);
        ${bridges.map((q) => `col *= 1.0 - 0.5 * smoothstep(${(q.z0 - 40).toFixed(1)}, ${(q.z0 - 10).toFixed(1)}, p.y) * smoothstep(${(q.z1 - 14).toFixed(1)}, ${(q.z1 - 44).toFixed(1)}, p.y);`).join('\n')}
        col = mix(col, uFog, smoothstep(uNear, uFar, vDepth));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  })
}

// ---------- 零件 ----------
/** 窗：亮著的玻璃、窗框、窗扇與花台 */
function windowAt(k: Kit, r: () => number, x: number, y: number, z: number, w: number, h: number, shutter?: string, box = false) {
  k.box('flat', x, y - 3, z, w + 8, h + 6, 4, WOOD)
  k.quad('glow', [x - w / 2, y, z + 2.4], [x + w / 2, y, z + 2.4], [x + w / 2, y + h, z + 2.4], [x - w / 2, y + h, z + 2.4], '#ffd07a', [0.8, 0.86, 1.1, 1])
  k.box('flat', x, y, z + 2, 2.4, h, 2.4, DARK)
  k.box('flat', x, y + h * 0.55, z + 2, w, 2.4, 2.4, DARK)
  k.box('flat', x, y - 6, z + 3, w + 14, 4, 9, TRIM)
  if (shutter)
    for (const d of [-1, 1]) {
      k.box('plank', x + d * (w / 2 + 10), y - 2, z + 1, 13, h + 4, 4, shutter, true)
      k.box('flat', x + d * (w / 2 + 10), y + h * 0.25, z + 3.4, 11, 2, 1, TRIM)
      k.box('flat', x + d * (w / 2 + 10), y + h * 0.75, z + 3.4, 11, 2, 1, TRIM)
    }
  if (box) {
    k.box('plank', x, y - 13, z + 8, w + 8, 9, 10, '#a5653c')
    for (let i = 0; i < 7; i++) {
      const fx = x - w / 2 + (i / 6) * w
      k.card('leaf', fx, y - 2, z + 10, 13, GREENS[i % 4], r() * 6, [0, 0.7, 0.7])
      k.card('flower', fx + r() * 4 - 2, y + 1 + r() * 4, z + 15, 6, ['#ff7d8f', '#ffd45e', '#fff'][i % 3], 0, [0, 0.7, 0.7])
    }
  }
}

function doorAt(k: Kit, x: number, z: number, w: number, h: number, color: string) {
  k.box('stone', x, 0, z + 8, w + 22, 6, 24, '#cfc2ac')
  k.box('flat', x, 4, z, w + 12, h + 8, 5, DARK)
  k.box('plank', x, 6, z + 1.5, w, h, 5, color, true)
  k.box('glow', x, h * 0.6, z + 2.4, w * 0.5, h * 0.26, 4, '#ffd07a')
  k.box('flat', x, h * 0.6, z + 4.6, 2, h * 0.26, 1, DARK)
  k.box('flat', x + w * 0.34, h * 0.42, z + 5, 3, 5, 3, '#f0c050')
}

function lantern(k: Kit, x: number, y: number, z: number, color = '#ffd98a', size = 1) {
  k.box('flat', x, y, z, 11 * size, 2, 11 * size, '#3c4a4a')
  k.box('glow', x, y + 2, z, 8 * size, 11 * size, 8 * size, color)
  k.cyl('flat', x, y + 2 + 11 * size, z, 8 * size, 1, 6 * size, 4, '#3c4a4a')
  k.card('halo', x, y + 7 * size, z + 6, 62 * size, '#b5793a')
}

/** 條紋遮雨棚：從牆面往前下方伸出去 */
function awning(k: Kit, x: number, y: number, z: number, w: number, depth: number, drop: number, colors: [string, string]) {
  const n = Math.max(5, Math.round(w / 17) | 1)
  for (let i = 0; i < n; i++) {
    const [l, r] = [x - w / 2 + (i / n) * w, x - w / 2 + ((i + 1) / n) * w]
    const c = colors[i % 2]
    k.slab('flat', [l, y - drop, z + depth], [r, y - drop, z + depth], [r, y, z], [l, y, z], 2, c, c)
    // 前緣的波浪垂片
    const m = (l + r) / 2
    k.quad('flat', [l + 3, y - drop - 11, z + depth], [r - 3, y - drop - 11, z + depth], [r, y - drop, z + depth], [l, y - drop, z + depth], c, [0.85, 0.85, 1, 1])
    k.tri('flat', [l + 3, y - drop - 11, z + depth], [m, y - drop - 14, z + depth], [r - 3, y - drop - 11, z + depth], c)
  }
}

/** 斜屋頂。gable＝屋脊朝南，正面是三角牆；否則正面是屋簷 */
function roof(k: Kit, w: number, d: number, h: number, rise: number, color: string, wall: string, gable: boolean) {
  const out = 14
  const edge = '#7a4c33'
  if (gable) {
    const half = w / 2
    const low = h - (out * rise) / half
    const [f, b] = [out + 4, -d - out]
    k.slab('shingle', [-half - out, low, b], [-half - out, low, f], [0, h + rise, f], [0, h + rise, b], 7, color, edge)
    k.slab('shingle', [half + out, low, f], [half + out, low, b], [0, h + rise, b], [0, h + rise, f], 7, color, edge)
    k.tri('plaster', [-half, h - 8, 0.5], [half, h - 8, 0.5], [0, h + rise - 8, 0.5], wall)
    k.tri('plaster', [half, h - 8, -d], [-half, h - 8, -d], [0, h + rise - 8, -d], wall)
    // 博風板
    const slope = Math.atan2(rise, half)
    const long = Math.hypot(half + out, ((half + out) * rise) / half)
    for (const s of [-1, 1])
      k.at(s * (half + out) * 0.5, h + rise - ((half + out) * 0.5 * rise) / half - 3, f + 1, () => k.box('flat', 0, -6, 0, long, 10, 4, TRIM), -s * slope, 'z')
    k.box('shingle', 0, h + rise - 4, (f + b) / 2, 11, 7, f - b + 4, color)
  } else {
    const half = d / 2
    const low = h - (out * rise) / half
    const [l, r] = [-w / 2 - out, w / 2 + out]
    k.slab('shingle', [l, low, out], [r, low, out], [r, h + rise, -half], [l, h + rise, -half], 7, color, edge)
    k.slab('shingle', [r, low, -d - out], [l, low, -d - out], [l, h + rise, -half], [r, h + rise, -half], 7, color, edge)
    k.tri('plaster', [w / 2, h - 8, 0], [w / 2, h - 8, -d], [w / 2, h + rise - 8, -half], wall)
    k.tri('plaster', [-w / 2, h - 8, -d], [-w / 2, h - 8, 0], [-w / 2, h + rise - 8, -half], wall)
    k.box('flat', 0, low - 7, out + 1, r - l + 2, 7, 4, TRIM)
    k.box('shingle', 0, h + rise - 4, -half, r - l + 4, 7, 11, color)
  }
}

/** 突出屋頂的小閣樓窗 */
function dormer(k: Kit, x: number, y: number, z: number, color: string, wall: string) {
  k.at(x, y, z, () => {
    k.box('plaster', 0, -20, -22, 40, 46, 44, wall)
    k.box('flat', -18, -18, 0, 5, 44, 4, WOOD)
    k.box('flat', 18, -18, 0, 5, 44, 4, WOOD)
    k.box('flat', 0, 3, 0.5, 23, 23, 4, WOOD)
    k.quad('glow', [-9, 6, 3], [9, 6, 3], [9, 23, 3], [-9, 23, 3], '#ffd07a')
    k.box('flat', 0, 6, 3, 2, 17, 2, DARK)
    k.slab('shingle', [-28, 18, -48], [-28, 18, 8], [0, 46, 8], [0, 46, -48], 5, color, TRIM)
    k.slab('shingle', [28, 18, 8], [28, 18, -48], [0, 46, -48], [0, 46, 8], 5, color, TRIM)
    k.tri('plaster', [-20, 25, 0.5], [20, 25, 0.5], [0, 43, 0.5], wall)
  })
}

function chimney(k: Kit, x: number, y: number, z: number, h: number) {
  k.box('stone', x, y, z, 24, h, 22, '#b98a78')
  k.box('stone', x, y + h, z, 31, 6, 29, '#d9c8b0')
  for (const d of [-6, 6]) k.cyl('flat', x + d, y + h + 6, z, 4, 3.4, 9, 6, '#a8553c')
}

function signText(text: string, color: string, w: number) {
  return paint(Math.round(w * 4), 116, (c) => {
    const W = Math.round(w * 4)
    c.fillStyle = '#4a2f24'
    c.fillRect(0, 0, W, 116)
    c.fillStyle = '#5e3d2d'
    for (let i = 0; i < 4; i++) c.fillRect(0, i * 29 + 2, W, 24)
    c.strokeStyle = '#d9a94e'
    c.lineWidth = 7
    c.strokeRect(5, 5, W - 10, 106)
    c.fillStyle = color
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = '700 70px "Noto Sans TC", "Microsoft JhengHei", sans-serif'
    c.shadowColor = 'rgba(0, 0, 0, 0.6)'
    c.shadowOffsetY = 5
    c.fillText(text, W / 2, 62, W - 36)
  })
}

export interface Chimney {
  x: number
  y: number
  z: number
}

function house(k: Kit, scene: THREE.Scene, h: House, r: () => number, smoke: Chimney[]) {
  const gable = !!h.gable
  const rise = gable ? h.w * 0.42 : h.d * 0.56
  const y = h.y ?? 0
  const shutter = ['#3f8a8c', '#4f7fae', '#5c9a5a', '#a8503f'][(r() * 4) | 0]
  const { w, d } = h

  k.at(h.x, y, h.z, () => {
    if (h.kind === 'castle') return castle(k, r, h)
    // 石頭地基、牆、木樑
    k.box('stone', 0, 0, -d / 2, w + 8, 20, d + 8, '#c9bba6')
    k.box(h.kind === 'barn' ? 'plank' : 'plaster', 0, 18, -d / 2, w, h.h - 18, d, h.wall, h.kind === 'barn')
    for (const x of [-w / 2 + 4, w / 2 - 4]) for (const z of [0, -d]) k.box('plank', x, 18, z, 11, h.h - 20, 6, WOOD, true)
    k.box('plank', 0, h.h - 13, 0, w, 9, 7, WOOD)
    k.box('plank', 0, 18, 0, w, 7, 7, WOOD)
    for (const x of [-w / 2, w / 2]) {
      k.box('plank', x, h.h - 13, -d / 2, 6, 9, d, WOOD)
      k.box('plank', x, 18, -d / 2, 6, 7, d, WOOD)
      k.box('plank', x, 18, -d / 2, 6, h.h - 24, 9, WOOD, true)
      // 側牆的窗
      k.at(x, 0, -d * 0.27, () => windowAt(k, r, 0, 46, 0, 24, 30), x < 0 ? -Math.PI / 2 : Math.PI / 2)
    }
    roof(k, w, d, h.h, rise, h.roof, h.wall, gable)

    if (gable) {
      // 三角牆的木架與圓窗
      const top = h.h + rise
      k.box('plank', 0, h.h - 4, 1, 8, rise - 16, 5, WOOD, true)
      for (const s of [-1, 1]) k.at(s * w * 0.2, h.h + rise * 0.26, 1.5, () => k.box('plank', 0, -4, 0, w * 0.3, 7, 4, WOOD), -s * 0.75, 'z')
      k.at(0, h.h + rise * 0.42, 3, () => {
        k.cyl('flat', 0, 0, 0, 19, 19, 5, 14, WOOD)
        k.cyl('glow', 0, 1, 0, 14, 14, 5, 14, '#ffd98f')
        k.box('flat', 0, 5, 0, 28, 2, 2.5, DARK)
        k.box('flat', 0, 5, 0, 2.5, 2, 28, DARK)
      }, Math.PI / 2, 'x')
      chimney(k, w * 0.27, top - rise * 0.62, -d * 0.62, rise * 0.62 + 18)
      smoke.push({ x: h.x + w * 0.27, y: y + top + 34, z: h.z - d * 0.62 })
    } else {
      const spots = w > 180 ? [-w * 0.24, w * 0.24] : [-w * 0.16]
      for (const x of spots) dormer(k, x, h.h + rise * 0.3, -d * 0.12, h.roof, h.wall)
      const cx = w > 180 ? 0 : w * 0.28
      chimney(k, cx, h.h + rise * 0.4, -d * 0.62, rise * 0.6 + 22)
      smoke.push({ x: h.x + cx, y: y + h.h + rise + 38, z: h.z - d * 0.62 })
    }

    // 正面
    if (h.kind === 'cottage') {
      const side = r() < 0.5 ? -1 : 1
      doorAt(k, side * w * 0.22, 2, 26, 50, shutter)
      windowAt(k, r, -side * w * 0.2, 36, 2, 32, 30, shutter, true)
      lantern(k, side * w * 0.22 + 24, 48, 9, '#ffd98a', 0.7)
    } else if (h.kind === 'barn') {
      for (const s of [-1, 1]) {
        k.box('plank', s * 24, 4, 3, 46, 62, 5, '#7e4030', true)
        k.at(s * 24, 35, 6.5, () => k.box('flat', 0, -3, 0, 68, 6, 2, TRIM), s * 0.9, 'z')
        k.box('flat', s * 24, 62, 6, 46, 5, 3, TRIM)
        k.box('flat', s * 24, 4, 6, 46, 5, 3, TRIM)
        windowAt(k, r, s * w * 0.37, 34, 2, 26, 28)
      }
    } else {
      doorAt(k, 0, 2, 34, 56, '#94503a')
      for (const s of [-1, 1]) windowAt(k, r, s * w * 0.31, 34, 2, 38, 34, shutter, true)
    }

    // 招牌掛在正面上方
    if (h.label) {
      const sw = Math.min(w * 0.72, 44 + [...h.label].length * 20)
      // 屋簷朝前的房子，招牌要伸到屋簷外面
      const sy = h.gable ? h.h - 30 : h.h - 24
      const sz = h.gable ? 12 : 24
      k.box('plank', 0, sy - 2, sz, sw + 6, 33, 6, DARK)
      for (const s of [-1, 1]) lantern(k, s * (sw / 2 + 14), sy, sz + 2, '#ffe0a0', 0.8)
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(sw, 29), new THREE.MeshBasicMaterial({ map: signText(h.label, h.color ?? '#fff', sw) }))
      sign.position.set(h.x, y + sy + 14.5, h.z + sz + 3.4)
      scene.add(sign)
    }
    if (h.kind === 'diner') {
      awning(k, 0, 80, 2, w - 6, 40, 20, ['#d8402f', '#fff3dc'])
      for (let i = 0; i < 5; i++) redLantern(k, -w / 2 + 18 + (i * (w - 36)) / 4, 44, 40)
    }
    if (h.kind === 'banquet') {
      awning(k, 0, 98, 2, 120, 38, 14, ['#b8324a', '#f0c45c'])
      for (const x of [-w / 2 + 12, -w * 0.27, w * 0.27, w / 2 - 12]) redLantern(k, x, 78, 16, 1.25)
    }
    if (h.kind === 'observatory') {
      // 觀星的圓頂與望遠鏡
      k.at(w * 0.02, h.h + rise * 0.35, -d * 0.5, () => {
        k.cyl('plaster', 0, -44, 0, 56, 56, 96, 16, h.wall)
        k.cyl('flat', 0, 50, 0, 61, 61, 8, 16, TRIM)
        const dome = [[58, 0], [54, 24], [40, 44], [20, 56], [0, 60]]
        dome.slice(0, -1).forEach(([a, p], i) => k.cyl('flat', 0, 58 + p, 0, a, dome[i + 1][0], dome[i + 1][1] - p, 16, i % 2 ? '#5f8ccc' : '#527fc0'))
        k.box('glow', 0, 66, 46, 20, 26, 12, '#ffe2a0')
        k.at(0, 86, 44, () => k.cyl('flat', 0, 0, 0, 8, 11, 52, 10, '#e8c468'), 0.9, 'x')
      })
    }
  })
}

function redLantern(k: Kit, x: number, y: number, z: number, s = 1) {
  k.cyl('glow', x, y, z, 5 * s, 9 * s, 6 * s, 10, '#e8452f')
  k.cyl('glow', x, y + 6 * s, z, 9 * s, 5 * s, 6 * s, 10, '#ff6a45')
  k.box('flat', x, y - 3 * s, z, 6 * s, 3 * s, 6 * s, '#e8b84a')
  k.box('flat', x, y + 12 * s, z, 6 * s, 3 * s, 6 * s, '#e8b84a')
  k.card('halo', x, y + 6, z + 8, 50 * s, '#8a3418')
}

function castle(k: Kit, r: () => number, h: House) {
  const merlons = (x: number, y: number, z: number, w: number, d: number) => {
    k.box('stone', x, y, z, w + 10, 9, d + 10, '#cfc6d6')
    for (let i = 0; i * 20 <= w; i++) k.box('stone', x - w / 2 + i * 20, y + 9, z + d / 2, 11, 13, 9, '#d8d0de')
  }
  const { w, d } = h
  k.box('stone', 0, 0, -d / 2, w - 50, 126, d - 24, h.wall)
  merlons(0, 126, -d / 2, w - 50, d - 24)
  // 城門：拱形的洞、木門與鐵條
  const front = -11.5
  k.box('stone', 0, 0, front, 96, 84, 8, '#d8cedd')
  k.cyl('flat', 0, 0, front, 0, 0, 0, 3, DARK)
  k.quad('glow', [-34, 0, front + 5], [34, 0, front + 5], [34, 54, front + 5], [-34, 54, front + 5], '#ffcf7e', [0.55, 0.55, 0.95, 0.95])
  for (let i = 0; i < 8; i++) {
    const [a, b] = [(i / 8) * Math.PI, ((i + 1) / 8) * Math.PI]
    k.tri('glow', [0, 54, front + 5], [Math.cos(a) * 34, 54 + Math.sin(a) * 24, front + 5], [Math.cos(b) * 34, 54 + Math.sin(b) * 24, front + 5], '#ffcf7e')
  }
  for (let i = -2; i <= 2; i++) k.box('flat', i * 12, 0, front + 6, 3, i ? 68 : 76, 2, '#54465e')
  for (const y of [22, 44, 60]) k.box('flat', 0, y, front + 6, 66, 3, 2, '#54465e')
  // 兩座塔
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 28)
    k.cyl('stone', x, 0, -34, 39, 35, h.h, 14, '#c4bccd')
    k.cyl('stone', x, 0, -34, 44, 40, 20, 14, '#b2a9bd')
    k.cyl('stone', x, h.h, -34, 43, 43, 12, 14, '#d8d0de')
    k.cyl('shingle', x, h.h + 12, -34, 50, 0, 92, 14, h.roof)
    k.box('flat', x, h.h + 100, -34, 3, 38, 3, DARK)
    k.tri('flat', [x, h.h + 120, -34], [x + 32, h.h + 128, -34], [x, h.h + 137, -34], '#ffcf5a')
    for (const y of [66, 122]) {
      k.box('flat', x, y - 3, 2, 18, 30, 5, '#8c8298')
      k.box('glow', x, y, 3, 12, 24, 5, '#ffd484')
    }
    k.foliage(r, x + s * 20, 26, 4, 22, 28, 16, 24, PINES)
  }
}

function tree(k: Kit, r: () => number, x: number, y: number, z: number, s: number, near: boolean) {
  const pick = r()
  const colors = pick < 0.62 ? GREENS : pick < 0.86 ? PINES : AUTUMN
  k.cyl('plank', x, y - 4, z, 10 * s, 6 * s, 74 * s, near ? 8 : 5, '#8b684c')
  if (near) for (const a of [0.5, 2.6, 4.6]) k.at(x, y + 46 * s, z, () => k.at(0, 0, 0, () => k.cyl('plank', 0, 0, 0, 4 * s, 2.5 * s, 40 * s, 5, '#8b684c'), 0.75, 'z'), a)
  const blobs = near
    ? [[0, 128, 0, 46], [-36, 98, 10, 36], [36, 102, 6, 36], [4, 92, 32, 32], [0, 100, -30, 34]]
    : [[0, 122, 0, 56], [-28, 92, 12, 40], [32, 96, 8, 40]]
  for (const [bx, by, bz, br] of blobs) {
    const q = br * s * (0.92 + r() * 0.16)
    // 裡面墊一顆深色的球，縫隙才不會透光
    k.cyl('flat', x + bx * s, y + by * s - q * 0.55, z + bz * s, q * 0.55, q * 0.62, q * 0.6, 7, '#5f7a34')
    k.cyl('flat', x + bx * s, y + by * s + q * 0.05, z + bz * s, q * 0.62, q * 0.2, q * 0.5, 7, '#6b8838')
    k.foliage(r, x + bx * s, y + by * s, z + bz * s, q, q * 0.84, near ? 44 : 20, (near ? 25 : 40) * s, colors)
  }
}

function bush(k: Kit, r: () => number, x: number, y: number, z: number, s: number, flowers = false) {
  k.foliage(r, x, y + 11 * s, z, 19 * s, 15 * s, 15, 19 * s, GREENS)
  if (flowers)
    for (let i = 0; i < 6; i++)
      k.card('flower', x + (r() - 0.5) * 32 * s, y + (12 + r() * 15) * s, z + 13 * s, 7, ['#ff8fa8', '#ffe07a', '#fff', '#c9a2ff'][(r() * 4) | 0], r(), [0, 0.8, 0.6])
}

function lampPost(k: Kit, x: number, z: number) {
  const y = ground(x, z)
  k.at(x, Number.isFinite(y) ? y : 0, z, () => {
    k.cyl('flat', 0, 0, 0, 7, 5, 9, 8, '#35504d')
    k.cyl('flat', 0, 9, 0, 2.8, 2.4, 74, 6, '#3f625d')
    k.box('flat', 0, 70, 0, 18, 3, 3, '#3f625d')
    lantern(k, 0, 82, 0, '#ffe39a', 1.25)
    k.card('halo', 0, 90, 10, 120, '#5a3c18')
  })
}

function stall(k: Kit, x: number, z: number) {
  k.at(x, 0, z, () => {
    // 櫃台、烤架與炭火
    k.box('plank', 0, 0, 8, 104, 36, 26, '#9c5b38')
    for (const s of [-27, 27]) {
      k.box('flat', s, 7, 21.6, 44, 22, 1.5, '#2f7a78')
      k.box('flat', s, 9, 22, 38, 18, 1.6, '#3c9490')
      k.at(s, 18, 23, () => k.box('flat', 0, -4, 0, 8, 8, 1.4, '#f0c860'), Math.PI / 4, 'z')
    }
    k.box('plank', 0, 36, 8, 110, 4, 34, '#c58a55')
    k.box('flat', 0, 40, 10, 84, 4, 20, '#4a4650')
    k.box('glow', 0, 42, 10, 78, 2.6, 15, '#ff7a30')
    for (let i = -6; i <= 6; i++) k.box('flat', i * 6.4, 45, 10, 1.4, 1.4, 19, '#2b2a33')
    // 棚子
    for (const s of [-1, 1]) {
      k.box('plank', s * 50, 0, 20, 5, 88, 5, WOOD, true)
      k.box('plank', s * 50, 0, -18, 5, 112, 5, WOOD, true)
    }
    awning(k, 0, 116, -20, 122, 56, 26, ['#d8402f', '#fff3dc'])
    k.box('plank', -72, 0, -4, 26, 24, 24, '#b98050')
    k.box('flat', -72, 24, -4, 20, 5, 18, '#d9603f')
    k.cyl('plank', 74, 0, 0, 13, 13, 30, 10, '#a06a42')
    k.cyl('flat', 74, 8, 0, 13.8, 13.8, 3, 10, '#55504e')
    k.cyl('flat', 74, 21, 0, 13.8, 13.8, 3, 10, '#55504e')
  })
}

function bridge(k: Kit, z0: number, z1: number) {
  const n = 26
  const red = '#b5533a'
  const at = (i: number) => {
    const x = RIVER.x0 - 16 + (i / n) * (RIVER.x1 - RIVER.x0 + 32)
    const y = ground(Math.min(RIVER.x1 - 0.1, Math.max(RIVER.x0 + 0.1, x)), (z0 + z1) / 2)
    return { x, y }
  }
  for (let i = 0; i < n; i++) {
    const [a, b] = [at(i), at(i + 1)]
    const shade = i % 2 ? '#c4694a' : '#b45a3e'
    k.slab('plank', [a.x + 0.7, a.y + 0.6, z1 + 6], [b.x - 0.7, b.y + 0.6, z1 + 6], [b.x - 0.7, b.y + 0.6, z0 - 6], [a.x + 0.7, a.y + 0.6, z0 - 6], 6, shade, '#7a3a28')
    for (const z of [z0 - 4, z1 + 4]) {
      k.slab('flat', [a.x, a.y + 30, z + 3.5], [b.x, b.y + 30, z + 3.5], [b.x, b.y + 30, z - 3.5], [a.x, a.y + 30, z - 3.5], 5, '#cf6d4c', red)
      k.slab('flat', [a.x, a.y + 16, z + 2], [b.x, b.y + 16, z + 2], [b.x, b.y + 16, z - 2], [a.x, a.y + 16, z - 2], 3.5, '#c4694a', red)
      if (i % 4 === 1) {
        k.box('plank', a.x, a.y - 6, z, 9, 42, 9, '#a04a34', true)
        k.box('flat', a.x, a.y + 36, z, 13, 4, 13, '#d98a5c')
      }
      // 橋身的側板
      k.quad('plank', [a.x, a.y - 16, z + 3], [b.x, b.y - 16, z + 3], [b.x, b.y - 1, z + 3], [a.x, a.y - 1, z + 3], '#8f4430')
    }
  }
  for (const p of [0.3, 0.7]) {
    const x = RIVER.x0 + (RIVER.x1 - RIVER.x0) * p
    for (const z of [z0, z1]) k.box('stone', x, -60, z, 20, 74, 16, '#b3a792')
  }
}

function steps(k: Kit) {
  for (const s of stairs) {
    const n = Math.round(s.h / 10)
    const dir = Math.sign(s.to - s.from)
    const run = Math.abs(s.to - s.from) / n
    const mid = (s.lo + s.hi) / 2
    const wide = s.hi - s.lo
    for (let i = 0; i < n; i++) {
      const at = s.from + dir * (i + 0.5) * run
      const top = ((i + 1) / n) * s.h
      const tone = i % 2 ? '#e8d9bd' : '#dccbad'
      if (s.axis === 'z') {
        k.box('stone', mid, 0, at, wide, top - 1, run, tone)
        k.box('flat', mid, top - 3, at - dir * run * 0.5, wide, 3, 3, '#f6ead0')
      } else {
        k.box('stone', at, 0, mid, run, top - 1, wide, tone)
        k.box('flat', at - dir * run * 0.5, top - 3, mid, 3, 3, wide, '#f6ead0')
      }
    }
    // 兩側的石扶手
    for (const side of [s.lo - 7, s.hi + 7]) {
      for (let i = 0; i <= 4; i++) {
        const at = s.from + ((s.to - s.from) * i) / 4
        const y = (i / 4) * s.h
        const [x, z] = s.axis === 'z' ? [side, at] : [at, side]
        k.box('stone', x, 0, z, 15, y + 30, 15, '#d3c5ab')
        k.box('flat', x, y + 30, z, 19, 5, 19, '#eee0c4')
      }
      const len = Math.hypot(s.to - s.from, s.h)
      const slope = Math.atan2(s.h, Math.abs(s.to - s.from))
      const c = (s.from + s.to) / 2
      if (s.axis === 'z') k.at(side, s.h / 2 + 16, c, () => k.box('stone', 0, -4, 0, 9, 9, len, '#e2d4b8'), slope, 'x')
      else k.at(c, s.h / 2 + 16, side, () => k.box('stone', 0, -4, 0, len, 9, 9, '#e2d4b8'), dir * slope, 'z')
    }
  }
}

/** 石牆：頂上有一排壓頂石與矮欄杆 */
function wallX(k: Kit, x0: number, x1: number, z: number, h: number, r: () => number) {
  k.quad('stone', [x0, 0, z], [x1, 0, z], [x1, h, z], [x0, h, z], '#cdbfa6', [0.72, 0.72, 1, 1])
  k.box('stone', (x0 + x1) / 2, h - 2, z - 5, x1 - x0, 7, 16, '#e6d8bc')
  const n = Math.max(1, Math.round((x1 - x0) / 70))
  for (let i = 0; i <= n; i++) k.box('stone', x0 + ((x1 - x0) * i) / n, h, z - 5, 12, 25, 12, '#d8c9ad')
  k.box('flat', (x0 + x1) / 2, h + 17, z - 5, x1 - x0, 5, 6, '#9c6a48')
  // 牆上的藤蔓
  for (let x = x0 + 20; x < x1; x += 60 + r() * 90) k.foliage(r, x, h - 12 - r() * 30, z + 2, 26, 30, 14, 21, PINES)
}

function windmill(k: Kit) {
  const { x, y, z, r } = WINDMILL
  k.at(x, y, z, () => {
    k.cyl('stone', 0, 0, 0, r + 6, r + 2, 26, 12, '#bfae98')
    k.cyl('plaster', 0, 26, 0, r, r * 0.68, 128, 12, '#f3e6cc')
    k.cyl('plank', 0, 150, 0, r * 0.8, r * 0.8, 8, 12, WOOD)
    k.cyl('shingle', 0, 158, 0, r * 0.95, 0, 52, 12, '#c4502f')
    doorAt(k, 0, r - 2, 26, 46, '#3f7a8c')
    k.box('flat', 0, 82, r * 0.84, 22, 26, 6, WOOD)
    k.box('glow', 0, 85, r * 0.84 + 1, 16, 20, 6, '#ffd07a')
  })
}

/** 港口的木棧橋與小船 */
function pier(k: Kit) {
  const [w, mid] = [dock.x1 - dock.x0, (dock.z0 + dock.z1) / 2]
  for (let i = 0; i * 9 < w + 14; i++) k.box('plank', dock.x0 - 10 + i * 9, -5, mid, 8.2, 6, dock.z1 - dock.z0 + 8, i % 2 ? '#b9855a' : '#a9774e', true)
  for (const x of [dock.x0 + 12, dock.x0 + 56, dock.x1])
    for (const z of [dock.z0 - 2, dock.z1 + 2]) {
      k.cyl('plank', x, -60, z, 5, 5, 78, 7, '#7d5539')
      k.cyl('flat', x, 14, z, 6, 6, 4, 7, '#e8d3a4')
    }
  lantern(k, dock.x1, 20, dock.z0 - 2, '#ffd98a', 1)
  k.at(BOAT.x, RIVER.y + 2, BOAT.z, () => {
    // 船身：中間寬、兩頭尖
    const ribs = [[-70, 3, 34], [-52, 17, 26], [-20, 25, 21], [20, 25, 21], [52, 17, 26], [70, 3, 34]]
    for (let i = 0; i < ribs.length - 1; i++) {
      const [[a, wa, ha], [b, wb, hb]] = [ribs[i], ribs[i + 1]]
      for (const s of [1, -1]) {
        const p: P[] = [[wa * 0.6 * s, 0, a], [wb * 0.6 * s, 0, b], [wb * s, hb, b], [wa * s, ha, a]]
        if (s > 0) p.reverse()
        k.quad('plank', p[0], p[1], p[2], p[3], '#a5492f')
        k.quad('plank', p[3], p[2], p[1], p[0], '#7a3a28')
        k.at((wa + wb) * 0.5 * s, (ha + hb) / 2, (a + b) / 2, () => k.box('flat', 0, -2, 0, 4, 5, Math.hypot(b - a, wb - wa) + 2, '#f0d9a8'), Math.atan2((wb - wa) * s, b - a))
      }
      k.quad('plank', [-(wa + 1) * 0.8, 10, a], [-(wb + 1) * 0.8, 10, b], [(wb + 1) * 0.8, 10, b], [(wa + 1) * 0.8, 10, a], '#c08a55')
    }
    k.cyl('plank', 0, 8, -8, 3.4, 2.4, 124, 7, WOOD)
    k.box('plank', 0, 114, -8, 74, 4, 4, WOOD)
    for (let i = 0; i < 5; i++) k.slab('flat', [-34 + i * 13.6, 44, 6], [-20.4 + i * 13.6, 44, 6], [-20.4 + i * 13.6, 114, -4], [-34 + i * 13.6, 114, -4], 1.4, i % 2 ? '#fff3dc' : '#e0634a', '#d9c8a8')
    k.tri('flat', [2, 122, -8], [30, 128, -8], [2, 136, -8], '#ffcf5a')
    k.box('plank', -8, 10, 34, 18, 16, 18, '#c08a55')
    k.box('plank', 8, 10, -40, 16, 14, 16, '#b0774a')
  })
}

export interface Town {
  /** 蓋一間大樓裡的房間，回傳收掉它的方法 */
  room: (view: RoomView) => () => void
  makeDecor: (code: string) => DecorModel | null
  /** 個人大樓的動物與飄雪；at 是自己站的位置 */
  moveHomes: (now: number, dt: number, at: { x: number; z: number }) => void
  /** 蓋佈告欄與各區入口的牌樓；重蓋時先拆掉舊的 */
  setBoards: (list: Board[]) => void
  /** 旋轉木馬 */
  carousel: THREE.Object3D
  smoke: Chimney[]
  /** 會轉的風車葉片 */
  blades: THREE.Object3D
}

/** 蓋好整個小鎮 */
export function buildTown(scene: THREE.Scene, time: { value: number }, fog: THREE.Fog): Town {
  const { list, map } = createMaterials(time)
  const r = rng(2026)
  const k = new Kit()
  const smoke: Chimney[] = []

  // 地面：平地、高台與山丘共用同一個材質
  const floor = groundMaterial(map)
  const plane = (x0: number, x1: number, z0: number, z1: number, y: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), floor)
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2)
    m.receiveShadow = true
    scene.add(m)
  }
  plane(FAR.x0, RIVER.x0, FAR.z0, FAR.z1, 0)
  plane(RIVER.x1, HILL.x, FAR.z0, FAR.z1, 0)
  plane(TERRACE.x0, TERRACE.x1, FAR.z0, TERRACE.z, TERRACE.h)
  plane(HILL.x, FAR.x1, FAR.z0, FAR.z1, HILL.h)
  const emblem = new THREE.Mesh(
    new THREE.PlaneGeometry(PLAZA.r * 2, PLAZA.r * 2).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ map: mosaic(), transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  )
  emblem.position.set(PLAZA.x, 0.8, PLAZA.z)
  emblem.receiveShadow = true
  scene.add(emblem)

  // 河
  const river = new THREE.Mesh(new THREE.PlaneGeometry(RIVER.x1 - RIVER.x0, FAR.z1 - FAR.z0).rotateX(-Math.PI / 2), waterMaterial(time, fog))
  river.position.set((RIVER.x0 + RIVER.x1) / 2, RIVER.y, (FAR.z0 + FAR.z1) / 2)
  scene.add(river)
  for (const [x, s] of [[RIVER.x0, 1], [RIVER.x1, -1]]) {
    const wall: P[] = s > 0 ? [[x, -60, 900], [x, -60, -1700], [x, 0, -1700], [x, 0, 900]] : [[x, -60, -1700], [x, -60, 900], [x, 0, 900], [x, 0, -1700]]
    k.quad('stone', wall[0], wall[1], wall[2], wall[3], '#a89a84', [0.6, 0.6, 1, 1])
    for (let z = -1300; z < 880; z += 48) {
      if (s > 0 && z > dock.z0 - 26 && z < dock.z1 + 26) continue
      if (bridges.some((b) => z > b.z0 - 26 && z < b.z1 + 26)) continue
      k.box('stone', x - s * 7, -3, z, 17, 12 + r() * 3, 46, r() < 0.5 ? '#d8c9ad' : '#cbbb9e')
      if (r() < 0.3) k.box('stone', x - s * 7, 8, z, 15, 20, 15, '#c4b498')
      // 岸邊的石頭
      for (let i = 0; i < 2; i++) {
        const [q, rx] = [9 + r() * 15, x + s * (8 + r() * 26)]
        const rz = z + r() * 40
        const tone = ['#9c9482', '#b0a68e', '#8a8676'][(r() * 3) | 0]
        k.at(rx, RIVER.y - 6, rz, () => {
          k.cyl('stone', 0, 0, 0, q, q * 0.86, q * 0.55, 7, tone)
          k.cyl('stone', 0, q * 0.55, 0, q * 0.86, q * 0.35, q * 0.35, 7, tone)
        }, r() * 3)
      }
      if (r() < 0.6) k.card('tuft', x - s * 20, 9, z, 22, GREENS[(r() * 4) | 0], 0, [0, 0.9, 0.4])
    }
  }
  bridges.forEach((b) => bridge(k, b.z0, b.z1))

  // 高低差
  steps(k)
  wallX(k, TERRACE.x0, 2392, TERRACE.z, TERRACE.h, r)
  wallX(k, 2608, TERRACE.x1, TERRACE.z, TERRACE.h, r)
  const cliff = (x: number, z0: number, z1: number, h: number) => {
    // 面向西的牆
    k.quad('stone', [x, 0, z0], [x, 0, z1], [x, h, z1], [x, h, z0], '#c4b69c', [0.72, 0.72, 1, 1])
    k.box('stone', x + 5, h - 2, (z0 + z1) / 2, 16, 7, z1 - z0, '#e6d8bc')
  }
  cliff(TERRACE.x0, -1700, -484, TERRACE.h)
  cliff(TERRACE.x0, -370, TERRACE.z, TERRACE.h)
  cliff(HILL.x, -1700, -70, HILL.h)
  cliff(HILL.x, 100, 900, HILL.h)
  k.quad('stone', [TERRACE.x1, 0, TERRACE.z], [TERRACE.x1, 0, -1700], [TERRACE.x1, TERRACE.h, -1700], [TERRACE.x1, TERRACE.h, TERRACE.z], '#c4b69c', [0.72, 0.72, 1, 1])

  houses.forEach((h) => house(k, scene, h, r, smoke))
  const makeDecor = createDecors(list)
  const moveHomes = buildHomes(scene, k, r, list, { windowAt, doorAt, lantern, bush }, makeDecor)
  windmill(k)
  grills.forEach((g) => stall(k, g.x, g.z))
  lamps.forEach(([x, z]) => lampPost(k, x, z))
  for (const c of crates)
    for (let i = 0; i < c.n; i++)
      k.at(c.x, i * CRATE, c.z, () => {
        k.box('plank', 0, 0, 0, CRATE, CRATE, CRATE, '#c08a55')
        for (const y of [0, CRATE - 6]) k.box('flat', 0, y, CRATE / 2, CRATE + 1, 6, 2, '#8a5a3a')
        for (const x of [-1, 1]) k.box('flat', (x * (CRATE - 5)) / 2, 0, CRATE / 2, 6, CRATE, 2, '#8a5a3a')
        k.at(0, CRATE / 2, CRATE / 2 + 0.5, () => k.box('flat', 0, -3, 0, CRATE * 1.15, 5, 1.6, '#9c6a44'), 0.78, 'z')
      })
  for (const b of benches)
    k.at(b.x, b.y ?? 0, b.z, () => {
      k.box('plank', 0, 15, 0, 62, 4, 18, '#c07a4a')
      k.box('plank', 0, 24, -9, 62, 12, 3, '#b56f42')
      for (const x of [-25, 25]) k.box('flat', x, 0, 0, 5, 15, 16, '#3f5a55')
    })

  // 樹、灌木、草與花
  for (const [x, z, s] of trees) tree(k, r, x, ground(x, z), z, s, true)
  const land = (x: number, z: number) => {
    const y = ground(x, z)
    return Number.isFinite(y) ? y : null
  }
  for (let row = 0; row < 4; row++)
    for (let x = -500; x < WORLD_W + 500; x += 118) {
      const [tx, tz] = [x + r() * 70 + (row % 2) * 55, -720 - row * 165 - r() * 70]
      if (tx > RIVER.x0 - 50 && tx < RIVER.x1 + 50) continue
      tree(k, r, tx, land(tx, tz) ?? 0, tz, 1.15 + r() * 0.55, false)
    }
  for (const x of [-60, -190, -330, 4880, 5000, 5130])
    for (let z = -560; z < 560; z += 135) if (Math.abs(z - 5) > 130) tree(k, r, x + r() * 60, land(x, z) ?? 0, z + r() * 40, 1 + r() * 0.4, false)
  const free = (x: number, z: number) => {
    if (x > RIVER.x0 - 45 && x < RIVER.x1 + 45) return false
    if (houses.some((h) => Math.abs(x - h.x) < h.w / 2 + 14 && z < h.z + 26 && z > h.z - h.d - 14)) return false
    if (HOME_KEYS.some((q) => Math.abs(x - homes[q].x) < homes[q].w / 2 + 16 && z < homes[q].z + 30 && z > homes[q].z - homes[q].d - 14)) return false
    if (ZONE_KEYS.some((q) => inYard(q, x, z, 8) || (z > 0 && z < zones[q].z && Math.abs(x - zones[q].x) < 46))) return false
    return !grills.some((g) => Math.abs(x - g.x) < 100 && Math.abs(z - g.z) < 60)
  }
  // 房子前面的花圃
  for (const h of houses)
    for (const s of [-1, 1]) {
      bush(k, r, h.x + s * (h.w / 2 - 14), h.y ?? 0, h.z + 14, 0.72, true)
      bush(k, r, h.x + s * (h.w / 2 + 16), h.y ?? 0, h.z - 26, 0.95, r() < 0.4)
    }
  // 南側的矮石牆與花叢，走不出去的地方看得出來
  for (let x = -600; x < 5400; x += 60) {
    if (x > RIVER.x0 - 50 && x < RIVER.x1 + 34) continue
    const y = land(x, EDGE.z1 + 30) ?? 0
    if (Math.abs(x - HILL.x) > 40) {
      k.box('stone', x, y, EDGE.z1 + 30, 58, 20 + r() * 4, 18, r() < 0.5 ? '#cbbb9e' : '#bfae92')
      k.box('stone', x, y + 22, EDGE.z1 + 30, 61, 5, 22, '#e0d2b4')
    }
    bush(k, r, x + r() * 30, y, EDGE.z1 + 62 + r() * 24, 1 + r() * 0.5, r() < 0.5)
  }
  for (let i = 0; i < 3300; i++) {
    const [x, z] = [-500 + r() * 5800, -660 + r() * 1460]
    // 避開主要道路
    if ((z > -112 && z < 128) || (z > -478 && z < -372) || !free(x, z)) continue
    const y = land(x, z)
    if (y === null) continue
    if (Math.abs(x - 2500) < 110 && z > -345 && z < 0) continue
    k.card('tuft', x, y + 7, z, 14 + r() * 12, GREENS[(r() * 4) | 0], 0, [0, 0.95, 0.3])
    if (r() < 0.2) k.card('flower', x + 5, y + 9 + r() * 5, z + 2, 7, ['#fff6d8', '#ffd45e', '#ff9fb0', '#cdb0ff'][(r() * 4) | 0], r(), [0, 0.95, 0.3])
  }
  yards(k, r, { bush, lantern, awning })
  pier(k)
  k.build(list, scene)

  const blades = new THREE.Group()
  blades.position.set(WINDMILL.x, WINDMILL.y + 146, WINDMILL.z + WINDMILL.r * 0.9)
  const bk = new Kit()
  for (let i = 0; i < 4; i++)
    bk.at(0, 0, 0, () => {
      bk.box('plank', 0, 0, 0, 5, 104, 4, WOOD, true)
      bk.box('flat', 13, 24, 0, 22, 76, 1.5, '#f6ead0')
      for (let y = 30; y < 100; y += 14) bk.box('flat', 13, y, 1, 23, 2, 2, WOOD)
    }, (i * Math.PI) / 2, 'z')
  const inner = new THREE.Scene()
  bk.build(list, inner)
  blades.add(...inner.children)
  scene.add(blades)

  const yard = new THREE.Group()
  scene.add(yard)
  const carousel = new THREE.Group()
  carousel.position.set(zones.park.x, 0, zones.park.z)
  const ck = new Kit()
  horses(ck)
  ck.build(list, carousel)
  scene.add(carousel)

  return {
    makeDecor,
    room: (view) => buildRoom(scene, list, view),
    moveHomes,
    smoke,
    blades,
    carousel,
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
