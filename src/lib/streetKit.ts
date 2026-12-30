import * as THREE from 'three'

/** 夜城街道的積木：貼圖都是程式畫的，相同材質的形狀合併成一個模型，手機也跑得動 */

export function rng(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

/** 霓虹色與底色：和夜城名片同一套（src/pages/card.css） */
export const CYAN = '#23faff'
export const PINK = '#ff2f9e'
export const NAVY = '#061826'
export const DARK = '#0c2233'
export const STEEL = '#4c667c'

/** 切角的框線路徑 */
export function bevel(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, cut: number) {
  c.beginPath()
  c.moveTo(x + cut, y)
  for (const [px, py] of [[x + w - cut, y], [x + w, y + cut], [x + w, y + h - cut], [x + w - cut, y + h], [x + cut, y + h], [x, y + h - cut], [x, y + cut]]) c.lineTo(px, py)
  c.closePath()
}
/** 名片上的桃紅斜紋 */
export function slashes(c: CanvasRenderingContext2D, x: number, y: number, h: number, n = 3) {
  c.fillStyle = PINK
  for (let i = 0; i < n; i++) {
    const q = x + i * h * 1.1
    c.beginPath()
    c.moveTo(q, y + h)
    c.lineTo(q + h, y)
    c.lineTo(q + h * 1.65, y)
    c.lineTo(q + h * 0.65, y + h)
    c.fill()
  }
}

type Paint = (c: CanvasRenderingContext2D, r: () => number, size: number) => void

export function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d')!)
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}
function tile(size: number, seed: number, draw: Paint) {
  const t = paint(size, size, (c) => draw(c, rng(seed), size))
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.NearestFilter // 近看有像素感
  return t
}
const gray = (n: number, a = 1) => `rgba(${n | 0}, ${n | 0}, ${n | 0}, ${a})`

/** 石頭或磚塊：一排一排、每塊深淺不同，上緣亮、下緣暗 */
const blocks =
  (rows: number, min: number, max: number, gap: string, tone: (r: () => number) => string): Paint =>
  (c, r, size) => {
    c.fillStyle = gap
    c.fillRect(0, 0, size, size)
    const h = size / rows
    for (let i = 0; i < rows; i++) {
      const first = -r() * max
      const cuts: number[] = []
      for (let x = first; x < size + first - min * 0.6; x += min + r() * (max - min)) cuts.push(x)
      cuts.forEach((x, k) => {
        const w = (cuts[k + 1] ?? size + first) - x
        const color = tone(r)
        // 左右相接：超出邊界的那塊在另一邊再畫一次
        for (const off of [0, size]) {
          const [bx, by, bw, bh] = [x + off + 1, i * h + 1, w - 2, h - 2]
          c.fillStyle = color
          c.beginPath()
          c.roundRect(bx, by, bw, bh, 3)
          c.fill()
          c.fillStyle = 'rgba(255, 255, 255, 0.22)'
          c.fillRect(bx + 2, by, bw - 4, 1.5)
          c.fillStyle = 'rgba(40, 25, 30, 0.2)'
          c.fillRect(bx + 2, by + bh - 2, bw - 4, 2)
        }
      })
    }
    for (let i = 0; i < size * 3; i++) {
      c.fillStyle = r() < 0.5 ? 'rgba(255, 255, 255, 0.1)' : 'rgba(50, 30, 30, 0.1)'
      c.fillRect((r() * size) | 0, (r() * size) | 0, 2, 2)
    }
  }

const textures = () => ({
  stone: tile(256, 3, blocks(8, 34, 62, '#6f6a6a', (r) => gray(188 + r() * 55))),
  /** 柏油：深色、有細碎的石子 */
  asphalt: tile(256, 5, (c, r, s) => {
    c.fillStyle = '#5b5a6b'
    c.fillRect(0, 0, s, s)
    for (let i = 0; i < 5200; i++) {
      const n = 62 + r() * 62
      c.fillStyle = `rgba(${n | 0}, ${n | 0}, ${(n * 1.18) | 0}, 0.55)`
      c.fillRect((r() * s) | 0, (r() * s) | 0, 2, 2)
    }
    c.strokeStyle = 'rgba(38, 36, 52, 0.5)'
    c.lineWidth = 2
    for (let i = 0; i < 4; i++) {
      let [x, y] = [r() * s, r() * s]
      c.beginPath()
      c.moveTo(x, y)
      for (let k = 0; k < 6; k++) c.lineTo((x += (r() - 0.5) * 50), (y += r() * 22))
      c.stroke()
    }
  }),
  /** 人行道：紅磚道那樣的方塊磚 */
  pave: tile(256, 8, (c, r, s) => {
    c.fillStyle = '#4e4b60'
    c.fillRect(0, 0, s, s)
    for (let y = 0; y < 16; y++)
      for (let x = -1; x < 8; x++) {
        const n = 118 + r() * 40
        c.fillStyle = r() < 0.12 ? `rgb(${n + 26}, ${n - 8}, ${n + 8})` : `rgb(${n}, ${n - 4}, ${n + 18})`
        c.fillRect(x * 32 + (y % 2) * 16 + 1, y * 16 + 1, 30, 14)
        c.fillStyle = 'rgba(255, 255, 255, 0.12)'
        c.fillRect(x * 32 + (y % 2) * 16 + 1, y * 16 + 1, 30, 2)
      }
  }),
  /** 老公寓外牆的小磁磚 */
  mosaic: tile(128, 14, (c, r, s) => {
    c.fillStyle = gray(150)
    c.fillRect(0, 0, s, s)
    for (let y = 0; y < 16; y++)
      for (let x = -1; x < 8; x++) {
        c.fillStyle = gray(205 + r() * 45)
        c.fillRect(x * 16 + (y % 2) * 8 + 1, y * 8 + 1, 14, 6)
      }
    // 雨水留下的痕跡
    for (let i = 0; i < 9; i++) {
      c.fillStyle = gray(60, 0.1)
      c.fillRect(r() * s, 0, 3 + r() * 8, s)
    }
  }),
  /** 浪板與貨櫃 */
  metal: tile(128, 19, (c, r, s) => {
    for (let x = 0; x < s; x += 8) {
      c.fillStyle = gray(226)
      c.fillRect(x, 0, 4, s)
      c.fillStyle = gray(168)
      c.fillRect(x + 4, 0, 3, s)
      c.fillStyle = gray(120)
      c.fillRect(x + 7, 0, 1, s)
    }
    for (let i = 0; i < 26; i++) {
      c.fillStyle = 'rgba(120, 70, 40, 0.16)'
      c.fillRect((r() * s) | 0, (r() * s) | 0, 3 + r() * 6, 8 + r() * 26)
    }
  }),
  /** 遠方大樓的牆，以及晚上亮著的窗 */
  city: tile(256, 27, (c, _r, s) => {
    c.fillStyle = gray(214)
    c.fillRect(0, 0, s, s)
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        c.fillStyle = gray(120)
        c.fillRect(x * 32 + 6, y * 32 + 7, 20, 18)
        c.fillStyle = gray(160)
        c.fillRect(x * 32 + 6, y * 32 + 7, 20, 4)
      }
  }),
  cityLit: tile(256, 29, (c, r, s) => {
    c.fillStyle = '#000'
    c.fillRect(0, 0, s, s)
    const tones = ['#ffcf7a', '#ffcf7a', '#ffe6b0', '#59e8ff', '#ff6fc0', '#9f8bff']
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        if (r() < 0.6) continue
        c.fillStyle = tones[(r() * tones.length) | 0]
        c.globalAlpha = 0.25 + r() * 0.6
        c.fillRect(x * 32 + 6, y * 32 + 7, 20, 18)
      }
  }),
  /** 開發者大樓的窗：幾乎每層都亮著 */
  towerLit: tile(256, 31, (c, r, s) => {
    c.fillStyle = '#000'
    c.fillRect(0, 0, s, s)
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        if (r() < 0.12) continue
        c.fillStyle = y % 4 === 1 ? '#7df0ff' : y % 4 === 3 ? '#ff8ad0' : '#ffd890'
        c.globalAlpha = 0.6 + r() * 0.4
        c.fillRect(x * 32 + 6, y * 32 + 7, 20, 18)
      }
  }),
  shingle: tile(128, 12, (c, r, s) => {
    c.fillStyle = gray(120)
    c.fillRect(0, 0, s, s)
    // 由下往上疊：每片瓦下緣是圓的
    const [w, h] = [16, 16]
    for (let row = s / h; row >= 0; row--)
      for (let i = -1; i <= s / w; i++) {
        const x = i * w + (row % 2 ? w / 2 : 0)
        const n = 178 + ((Math.sin(row * 91.7 + ((i + 8) % 8) * 37.3) * 43758.5) % 1) * 38 + r() * 8
        c.fillStyle = gray(92)
        c.beginPath()
        c.roundRect(x, (row - 1) * h - 2, w, h + 5, [0, 0, 7, 7])
        c.fill()
        c.fillStyle = gray(n)
        c.beginPath()
        c.roundRect(x + 1, (row - 1) * h - 2, w - 2, h + 2, [0, 0, 6, 6])
        c.fill()
        c.fillStyle = gray(n + 26)
        c.fillRect(x + 3, (row - 1) * h + h - 5, w - 7, 2)
      }
  }),
  plank: tile(128, 17, (c, r, s) => {
    for (let i = 0; i < 8; i++) {
      const n = 190 + r() * 45
      c.fillStyle = gray(n)
      c.fillRect(0, i * 16, s, 16)
      for (let k = 0; k < 9; k++) {
        c.fillStyle = gray(n - 26, 0.6)
        c.fillRect(r() * s, i * 16 + 2 + r() * 11, 10 + r() * 34, 1)
      }
      c.fillStyle = gray(105)
      c.fillRect(0, i * 16 + 14, s, 2)
      c.fillRect(((r() * s) | 0) & ~1, i * 16, 2, 16)
    }
  }),
  plaster: tile(128, 23, (c, r, s) => {
    c.fillStyle = gray(236)
    c.fillRect(0, 0, s, s)
    for (let i = 0; i < 260; i++) {
      c.fillStyle = gray(212 + r() * 43, 0.4)
      c.fillRect((r() * s) | 0, (r() * s) | 0, 4 + r() * 12, 2 + r() * 3)
    }
  }),
  leaf: paint(64, 64, (c) => {
    const r = rng(31)
    for (let i = 0; i < 46; i++) {
      const a = r() * 7
      const d = Math.sqrt(r()) * 25
      c.fillStyle = gray(150 + (i / 46) * 95)
      c.save()
      c.translate(32 + Math.cos(a) * d, 32 + Math.sin(a) * d)
      c.rotate(r() * 7)
      c.beginPath()
      c.ellipse(0, 0, 5.5, 3, 0, 0, 7)
      c.fill()
      c.restore()
    }
  }),
  tuft: paint(32, 32, (c) => {
    const r = rng(37)
    for (let i = 0; i < 13; i++) {
      c.strokeStyle = gray(165 + r() * 85)
      c.lineWidth = 2
      c.beginPath()
      c.moveTo(9 + r() * 14, 32)
      c.lineTo(3 + r() * 26, 6 + r() * 13)
      c.stroke()
    }
  }),
  flower: paint(16, 16, (c) => {
    c.fillStyle = '#fff'
    for (const [x, y] of [[8, 4], [4, 8], [12, 8], [8, 12]]) {
      c.beginPath()
      c.arc(x, y, 3.4, 0, 7)
      c.fill()
    }
    c.fillStyle = '#e8b83a'
    c.fillRect(6, 6, 4, 4)
  }),
  aura: paint(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, 'rgba(255, 255, 255, 0.8)')
    g.addColorStop(0.3, 'rgba(255, 255, 255, 0.28)')
    g.addColorStop(1, 'rgba(255, 255, 255, 0)')
    c.fillStyle = g
    c.fillRect(0, 0, 64, 64)
  }),
  halo: paint(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, 'rgba(255, 220, 140, 0.9)')
    g.addColorStop(0.25, 'rgba(255, 196, 96, 0.38)')
    g.addColorStop(1, 'rgba(255, 180, 80, 0)')
    c.fillStyle = g
    c.fillRect(0, 0, 64, 64)
  }),
})
export type Textures = ReturnType<typeof textures>

/** 讓葉子隨風輕輕搖 */
function sway(m: THREE.Material, time: { value: number }) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = time
    s.vertexShader = `uniform float uTime;\n${s.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      transformed.x += sin(uTime * 1.4 + position.x * 0.021 + position.y * 0.05) * 1.6;
      transformed.y += sin(uTime * 1.1 + position.x * 0.034) * 0.8;`,
    )
  }
}

export function createMaterials(time: { value: number }) {
  const map = textures()
  const solid = (t?: THREE.Texture) => new THREE.MeshLambertMaterial({ map: t ?? null, vertexColors: true })
  const cut = (t: THREE.Texture) => new THREE.MeshLambertMaterial({ map: t, vertexColors: true, alphaTest: 0.45, shadowSide: THREE.DoubleSide })
  const list = {
    stone: solid(map.stone),
    shingle: solid(map.shingle),
    plank: solid(map.plank),
    plaster: solid(map.plaster),
    mosaic: solid(map.mosaic),
    metal: solid(map.metal),
    city: new THREE.MeshLambertMaterial({ map: map.city, vertexColors: true, emissive: '#ffffff', emissiveMap: map.cityLit }),
    tower: new THREE.MeshLambertMaterial({ map: map.city, vertexColors: true, emissive: '#ffffff', emissiveMap: map.towerLit }),
    flat: solid(),
    leaf: cut(map.leaf),
    tuft: cut(map.tuft),
    flower: cut(map.flower),
    /** 自己發亮，不受光影影響（窗戶、燈） */
    glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    halo: new THREE.MeshBasicMaterial({
      map: map.halo,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  }
  const aura = list.halo.clone()
  aura.map = map.aura
  const all = { ...list, /** 霓虹燈的光暈，顏色由頂點決定 */ aura }
  sway(all.leaf, time)
  /** 天色越暗，燈越亮 */
  const setNight = (n: number) => {
    all.glow.color.setScalar(0.86 + 0.24 * n)
    all.halo.opacity = 0.25 + 0.75 * n
    all.aura.opacity = 0.12 + 0.88 * n
    all.city.emissiveIntensity = all.tower.emissiveIntensity = 0.04 + 0.96 * n
  }
  return { list: all, map, setNight }
}
export type Materials = ReturnType<typeof createMaterials>['list']
export type Mat = keyof Materials

/** 每 128 單位重複一次貼圖 */
const TILE = 128
const CHUNK = 800
export type P = [number, number, number]

interface Bucket {
  pos: number[]
  nor: number[]
  uv: number[]
  col: number[]
}

/** 鏡頭方向固定，所以葉片、光暈都直接朝向鏡頭 */
export const PITCH = 0.6
const VIEW_UP: P = [0, Math.cos(PITCH), -Math.sin(PITCH)]

export class Kit {
  private buckets = new Map<string, Bucket>()
  private m = new THREE.Matrix4()
  private a = new THREE.Vector3()
  private b = new THREE.Vector3()
  private n = new THREE.Vector3()
  private colors = new Map<string, THREE.Color>()

  /** 在移動、旋轉過的座標裡蓋東西 */
  at(x: number, y: number, z: number, build: () => void, turn = 0, axis: 'x' | 'y' | 'z' = 'y') {
    const old = this.m.clone()
    const t = new THREE.Matrix4().makeTranslation(x, y, z)
    const r = new THREE.Matrix4()
    if (axis === 'x') r.makeRotationX(turn)
    else if (axis === 'y') r.makeRotationY(turn)
    else r.makeRotationZ(turn)
    this.m.multiply(t.multiply(r))
    build()
    this.m.copy(old)
  }

  private color(c: string) {
    let v = this.colors.get(c)
    if (!v) this.colors.set(c, (v = new THREE.Color(c)))
    return v
  }

  private face(mat: Mat, pts: P[], uvs: [number, number][], color: string, shade: number[], normal?: P) {
    const ps = pts.map((p) => new THREE.Vector3(...p).applyMatrix4(this.m))
    if (normal) this.n.set(...normal).transformDirection(this.m)
    else {
      this.a.subVectors(ps[1], ps[0])
      this.b.subVectors(ps[2], ps[0])
      this.n.crossVectors(this.a, this.b).normalize()
    }
    const key = `${mat}|${Math.floor(ps[0].x / CHUNK)}`
    let k = this.buckets.get(key)
    if (!k) this.buckets.set(key, (k = { pos: [], nor: [], uv: [], col: [] }))
    const c = this.color(color)
    for (const i of pts.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) {
      k.pos.push(ps[i].x, ps[i].y, ps[i].z)
      k.nor.push(this.n.x, this.n.y, this.n.z)
      k.uv.push(...uvs[i])
      k.col.push(c.r * shade[i], c.g * shade[i], c.b * shade[i])
    }
  }

  /** 四邊形，從正面看逆時針：左下、右下、右上、左上 */
  quad(mat: Mat, a: P, b: P, c: P, d: P, color = '#fff', shade: number[] = [1, 1, 1, 1], tilt = false) {
    const len = (p: P, q: P) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) / TILE
    const u = Math.max(len(a, b), len(d, c))
    const v = len(a, d)
    // tilt：木紋轉成直的
    const uv: [number, number][] = [[0, 0], [u, 0], [u, v], [0, v]]
    this.face(mat, [a, b, c, d], tilt ? uv.map(([x, y]) => [y, x]) : uv, color, shade)
  }
  tri(mat: Mat, a: P, b: P, c: P, color = '#fff') {
    const flat = a[1] === b[1] && b[1] === c[1]
    const f = (p: P): [number, number] => (flat ? [p[0] / TILE, p[2] / TILE] : [(p[0] + p[2]) / TILE, p[1] / TILE])
    this.face(mat, [a, b, c], [f(a), f(b), f(c)], color, [1, 1, 1])
  }

  /** 方塊：(x, z) 是中心、y 是底部。底部稍微暗一點，看起來比較踏實 */
  box(mat: Mat, x: number, y: number, z: number, w: number, h: number, d: number, color = '#fff', tilt = false) {
    const [l, r, b, f, t] = [x - w / 2, x + w / 2, z - d / 2, z + d / 2, y + h]
    const s = h > 30 ? [0.78, 0.78, 1, 1] : [1, 1, 1, 1]
    this.quad(mat, [l, y, f], [r, y, f], [r, t, f], [l, t, f], color, s, tilt)
    this.quad(mat, [r, y, f], [r, y, b], [r, t, b], [r, t, f], color, s, tilt)
    this.quad(mat, [l, y, b], [l, y, f], [l, t, f], [l, t, b], color, s, tilt)
    this.quad(mat, [r, y, b], [l, y, b], [l, t, b], [r, t, b], color, s, tilt)
    this.quad(mat, [l, t, f], [r, t, f], [r, t, b], [l, t, b], color)
    this.quad(mat, [l, y, b], [r, y, b], [r, y, f], [l, y, f], color)
  }

  /** 圓柱或圓錐 */
  cyl(mat: Mat, x: number, y: number, z: number, r0: number, r1: number, h: number, seg = 10, color = '#fff') {
    for (let i = 0; i < seg; i++) {
      const [p, q] = [(i / seg) * Math.PI * 2, ((i + 1) / seg) * Math.PI * 2]
      const at = (a: number, r: number, yy: number): P => [x + Math.sin(a) * r, yy, z + Math.cos(a) * r]
      this.quad(mat, at(p, r0, y), at(q, r0, y), at(q, r1, y + h), at(p, r1, y + h), color)
      if (r1 > 0) this.tri(mat, at(p, r1, y + h), at(q, r1, y + h), [x, y + h, z], color)
    }
  }

  /** 有厚度的板子（屋頂用）：四點是上表面 */
  slab(mat: Mat, a: P, b: P, c: P, d: P, thick: number, color: string, edge: string) {
    const low = (p: P): P => [p[0], p[1] - thick, p[2]]
    this.quad(mat, a, b, c, d, color)
    this.quad('flat', low(d), low(c), low(b), low(a), edge)
    const ring = [a, b, c, d]
    ring.forEach((p, i) => {
      const q = ring[(i + 1) % 4]
      this.quad('flat', low(p), low(q), q, p, edge)
    })
  }

  /** 朝向鏡頭的一小片（葉子、草、花、光暈） */
  card(mat: Mat, x: number, y: number, z: number, size: number, color: string, roll = 0, normal?: P, shade = 1) {
    const [cos, sin] = [Math.cos(roll) * size, Math.sin(roll) * size]
    const at = (u: number, v: number): P => [x + u * cos - v * sin, y + (u * sin + v * cos) * VIEW_UP[1], z + (u * sin + v * cos) * VIEW_UP[2]]
    this.face(mat, [at(-0.5, -0.5), at(0.5, -0.5), at(0.5, 0.5), at(-0.5, 0.5)], [[0, 0], [1, 0], [1, 1], [0, 1]], color, [shade, shade, shade, shade], normal)
  }

  /** 一團樹葉：外圈的葉片依照所在方向受光，看起來是蓬鬆的球 */
  foliage(r: () => number, x: number, y: number, z: number, rx: number, ry: number, count: number, size: number, colors: string[]) {
    for (let i = 0; i < count; i++) {
      const up = 1 - (i / count) * 1.75
      const a = i * 2.39996 + r() * 0.5
      const ring = Math.sqrt(Math.max(0, 1 - up * up))
      const dir: P = [Math.cos(a) * ring, up, Math.sin(a) * ring]
      const k = 0.72 + r() * 0.3
      this.card(
        'leaf',
        x + dir[0] * rx * k,
        y + dir[1] * ry * k,
        z + dir[2] * rx * k,
        size * (0.8 + r() * 0.5),
        colors[(r() * colors.length) | 0],
        r() * 6.3,
        [dir[0], dir[1] * 0.8 + 0.45, dir[2] + 0.25],
        0.62 + 0.38 * Math.min(1, Math.max(0, up * 0.6 + 0.6)),
      )
    }
  }

  build(mats: Materials, scene: THREE.Object3D) {
    for (const [key, k] of this.buckets) {
      const mat = key.split('|')[0] as Mat
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(k.pos, 3))
      g.setAttribute('normal', new THREE.Float32BufferAttribute(k.nor, 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(k.uv, 2))
      g.setAttribute('color', new THREE.Float32BufferAttribute(k.col, 3))
      const mesh = new THREE.Mesh(g, mats[mat])
      const lit = mat !== 'glow' && mat !== 'halo' && mat !== 'aura'
      mesh.castShadow = lit && mat !== 'tuft' && mat !== 'flower'
      mesh.receiveShadow = lit
      if (mat === 'halo' || mat === 'aura') mesh.renderOrder = 5
      scene.add(mesh)
    }
    this.buckets.clear()
  }
}
