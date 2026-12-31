import * as THREE from 'three'
import { buildRoom } from './streetRoom'
import { Kit, rng, type createMaterials, type P } from './streetKit'
import { createDecors } from './streetDecor'
import { lantern, neonText, redLantern, stall, type Sign, type Town } from './streetTown'
import { artReady } from './streetArt'
import { starter } from './streetDoll'
import { drawSprite } from './streetSprites'
import {
  ARCH, BACK, BANYAN, BAZAAR, bikes, cats, CHAT, FOUNTAIN, FRONT, inNeon, MID, midBeds, midBikes, midCats, midSeats, midTrees, neonCrates, neonGrills, NEWS, parkBeds, parkSeats,
  PAVILION, pillars, PINNED, PLAZA, planters, QUAY, rails, sakuras, seats, stands, STEP_HALF, steps, stores, TOWER, TRACK, tubs, walkers,
} from './streetNeon'
import * as art from './streetNeonPaint'

/**
 * 霓虹街區：像素畫當布景，前面擺少量的立體物件（大門、大樓、欄杆、公告板）。
 * 光影都畫在圖上，不算即時影子；整條街合併成很少的模型，手機也跑得順
 */

const CYAN = '#35e8ff'
const WARM = '#ffcf78'
const DARK = '#231d38'
const STEEL = '#565c78'
const STONE = '#8a83ae'
const phone = window.matchMedia('(pointer: coarse)').matches

/** 大門：紅柱、三段式的燕尾屋頂，屋脊與屋簷描上霓虹 */
function gate(k: Kit) {
  const { half, top } = ARCH
  for (const s of [-1, 1]) {
    k.box('stone', s * half, 0, 0, 58, 26, 46, STONE)
    k.box('stone', s * half, 26, 0, 50, 8, 40, '#a59dc6')
    k.box('glow', s * half, 32, 20.5, 40, 2, 1, WARM)
    k.box('flat', s * half, 34, 0, 34, top - 34, 30, '#c42c38')
    k.box('flat', s * half, 34, 0, 38, 8, 34, '#e8a83c')
    k.box('flat', s * half, top - 12, 0, 42, 12, 36, '#e8a83c')
    // 柱面的青色迴紋
    k.box('flat', s * half, 48, 15.4, 22, top - 70, 1, '#0f3350')
    for (let i = 0; i < 4; i++) {
      const y = 52 + i * 20
      const d = i % 2 ? 1 : -1
      k.box('glow', s * half, y, 16.4, 14, 2, 1, CYAN)
      k.box('glow', s * half + d * 6, y, 16.4, 2, 14, 1, CYAN)
      k.box('glow', s * half - d * 2, y + 7, 16.4, 2, 7, 1, CYAN)
      k.box('glow', s * half + d * 2, y + 12, 16.4, 9, 2, 1, CYAN)
    }
    // 外側的副柱
    k.box('stone', s * (half + 52), 0, 0, 34, 22, 34, STONE)
    k.box('flat', s * (half + 52), 22, 0, 18, top - 46, 18, '#a82532')
    k.box('flat', s * (half + 26), top - 34, 0, 74, 14, 14, '#8f1f30')
    k.box('glow', s * (half + 26), top - 36, 8, 66, 2, 1, WARM)
    // 斗拱
    for (let i = 0; i < 3; i++) k.box('flat', s * (half - 24 - i * 9), top - 8 - i * 9, 6, 12, 8, 14, i % 2 ? '#e8a83c' : '#d1383a')
    redLantern(k, s * (half + 52), top - 72, 22, 1.7)
    redLantern(k, s * (half - 30), top - 44, 14, 1)
  }
  k.box('flat', 0, top - 2, 0, half * 2 + 30, 18, 28, '#a82532')
  k.box('glow', 0, top - 4, 15, half * 2 - 30, 2.5, 1, WARM)
  k.box('flat', 0, top + 16, -4, half * 2 - 10, 72, 22, '#6d1626')
  /** 一段屋頂：wide 半寬、lift 兩端翹多高；side＝只往外側翹 */
  const roof = (cx: number, wide: number, base: number, rise: number, lift: number, side: number) => {
    const n = 14
    const curl = (u: number) => (side ? Math.max(0, u * side) : Math.abs(u)) ** 3
    const eave = (u: number) => base + lift * 0.62 * curl(u)
    const peak = (u: number) => base + rise + lift * curl(u)
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i / n) * 2 - 1, ((i + 1) / n) * 2 - 1]
      const at = (u: number, y: number, z: number): P => [cx + u * wide, y, z]
      const tone = i % 2 ? '#d8573a' : '#c44a34'
      k.slab('shingle', at(a, eave(a), 38), at(b, eave(b), 38), at(b, peak(b), -8), at(a, peak(a), -8), 6, tone, '#7a2430')
      k.slab('flat', at(a, eave(a) - 5, 39), at(b, eave(b) - 5, 39), at(b, eave(b) - 5, 34), at(a, eave(a) - 5, 34), 5, '#e8a83c', '#c8862c')
      k.slab('glow', at(a, peak(a) + 9, -4), at(b, peak(b) + 9, -4), at(b, peak(b) + 9, -12), at(a, peak(a) + 9, -12), 4, CYAN, CYAN)
      k.slab('flat', at(a, peak(a) + 5, -3), at(b, peak(b) + 5, -3), at(b, peak(b) + 5, -13), at(a, peak(a) + 5, -13), 6, '#3a7fae', '#28587f')
      k.slab('glow', at(a, eave(a) + 2, 39.4), at(b, eave(b) + 2, 39.4), at(b, eave(b) + 2, 38), at(a, eave(a) + 2, 38), 2.5, '#58c8ff', '#58c8ff')
      if (i % 2) k.box('glow', cx + a * wide, eave(a) - 14, 34, 4, 5, 3, WARM)
    }
    // 翹起來的尾端
    for (const s of side ? [side] : [-1, 1]) {
      const [x, y] = [cx + s * wide, peak(s) + 5]
      for (let i = 0; i < 5; i++) k.box('glow', x + s * (i * 4 + 1), y + i * i * 1.3, -8, 6, 7, 5, CYAN)
      k.box('glow', x + s * 20, y + 30, -8, 4, 6, 4, '#ff9a5a')
    }
  }
  for (const s of [-1, 1]) roof(s * (half + 34), 66, top - 14, 30, 20, s)
  roof(0, half + 22, top + 82, 42, 34, 0)
  // 屋脊上的雙龍搶珠
  const y = top + 136
  k.cyl('glow', 0, y, -8, 9, 9, 16, 12, '#ff6a3a')
  k.box('glow', 0, y + 16, -8, 5, 9, 4, '#ffd45e')
  k.card('aura', 0, y + 8, 2, 90, '#ff7a2a', 0, undefined, 0.5)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const u = i / 8
      k.box('glow', s * (24 + u * 62), y - 2 + Math.sin(u * 7.4) * 8 + u * 8, -8, 9, 8 - u * 3, 6, i % 2 ? '#ff8a4a' : '#ffb45a')
      if (i % 2) k.box('glow', s * (24 + u * 62), y + 7 + Math.sin(u * 7.4) * 8 + u * 8, -8, 3, 5, 3, CYAN)
    }
    k.box('glow', s * 19, y + 6, -8, 11, 9, 8, '#ffb45a')
    k.box('glow', s * 21, y + 15, -8, 3, 7, 3, CYAN)
  }
}

/** 涼亭：六角形的石臺、紅柱與尖頂，可以走進去 */
function pavilion(k: Kit) {
  const { r, step } = PAVILION
  k.at(0, 0, 0, () => {
    k.cyl('stone', 0, 0, 0, r + 4, r, step, 6, STONE)
    k.cyl('glow', 0, step - 3, 0, r + 2.5, r + 1.5, 2, 6, WARM)
    k.cyl('flat', 0, 112, 0, r + 26, r + 26, 5, 6, '#8f1f30')
    k.cyl('glow', 0, 110, 0, r + 27, r + 27, 2.5, 6, '#ffb35a')
    k.cyl('shingle', 0, 117, 0, r + 30, 34, 36, 6, '#6a63a8')
    k.cyl('shingle', 0, 153, 0, 36, 5, 34, 6, '#7a72bc')
    k.cyl('glow', 0, 153, 0, 37, 36, 2.5, 6, CYAN)
    k.cyl('glow', 0, 187, 0, 6, 3, 14, 8, '#ffd45e')
  }, Math.PI / 6)
  for (const p of pillars) {
    k.box('stone', p.x, step, p.z, 13, 5, 13, '#a59dc6')
    k.box('flat', p.x, step, p.z, 8, 100, 8, '#c42c38')
  }
  // 屋脊的亮邊與簷角的燈籠
  for (let i = 0; i < 6; i++) {
    const a = (i + 0.5) * (Math.PI / 3)
    const [x, z] = [Math.sin(a) * (r + 24), Math.cos(a) * (r + 24)]
    if (z > -40) redLantern(k, x, 88, z, 0.9)
    k.box('glow', x * 1.03, 114, z * 1.03, 6, 10, 6, CYAN)
  }
  k.card('aura', 0, 70, 20, 240, WARM, 0, undefined, 0.3)
}

/** 噴水池：石圈、水面與中間的水盤 */
function fountain(k: Kit) {
  const { r } = FOUNTAIN
  k.cyl('stone', 0, 0, 0, r + 4, r + 2, 18, 20, STONE)
  k.cyl('glow', 0, 18, 0, r - 5, r - 6, 0.6, 20, '#2a9fd0')
  k.cyl('glow', 0, 19, 0, r * 0.55, r * 0.55, 0.4, 16, '#58d8f0')
  k.cyl('stone', 0, 14, 0, 13, 9, 30, 10, '#a59dc6')
  k.cyl('stone', 0, 42, 0, 14, 26, 8, 14, '#bcb4da')
  k.cyl('glow', 0, 50, 0, 22, 21, 0.8, 14, '#7df3ff')
  k.card('aura', 0, 50, 30, 210, CYAN, 0, undefined, 0.35)
}

/** 一群小方片，動作全部在顯示卡上算；seed 是每片的隨機數 */
function flecks(count: number, r: () => number, time: { value: number }, at: THREE.Vector3, reach: number, move: string, color: string) {
  const corner = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]
  const seeds = Array.from({ length: count }, () => [r(), r(), r()])
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(seeds.flatMap(() => corner.flatMap(([x, y]) => [x, y, 0])), 3))
  geo.setAttribute('seed', new THREE.Float32BufferAttribute(seeds.flatMap((s) => corner.flatMap(() => s)), 3))
  geo.boundingSphere = new THREE.Sphere(at.clone(), reach)
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: time, uAt: { value: at } },
    vertexShader: `uniform float uTime; uniform vec3 uAt; attribute vec3 seed; varying float vA; varying float vS;
      void main() { vec3 p; float size; vS = seed.z; ${move}
        gl_Position = projectionMatrix * viewMatrix * vec4(uAt + p + position * size, 1.0); }`,
    fragmentShader: `varying float vA; varying float vS; void main() { gl_FragColor = vec4(${color}, vA); }`,
  }))
  m.renderOrder = 6
  return m
}

export function buildNeon(scene: THREE.Object3D, { list, setNight }: ReturnType<typeof createMaterials>, time: { value: number }): Town {
  const group = new THREE.Group()
  scene.add(group)
  setNight(1)
  const k = new Kit()

  /** 一片像素畫，左下角在 (x, y, z) */
  const paper = (map: THREE.Texture, x: number, y: number, z: number, w: number, h: number, cut = false) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(w / 2, h / 2, 0), new THREE.MeshBasicMaterial({ map, alphaTest: cut ? 0.5 : 0, fog: false }))
    m.position.set(x, y, z)
    group.add(m)
    return m
  }
  /** 招牌：(x, y) 是中心 */
  const label = (map: THREE.Texture, x: number, y: number, z: number, w: number, h: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false }))
    m.position.set(x, y, z)
    m.renderOrder = 3
    group.add(m)
    return m
  }
  const sign: Sign = (text, color, x, y, z, w, h, upright = false) => void label(neonText(text, color, w, h, upright), x, y, z, w, h)

  // ---------- 布景 ----------
  const wide = art.FAR.x1 - art.FAR.x0
  paper(art.sky(), art.SKY.x0, art.SKY.y0, art.SKY.z, art.SKY.x1 - art.SKY.x0, art.SKY.y1 - art.SKY.y0)
  paper(art.rear(), art.FAR.x0, 0, BACK, wide, art.REAR, true)
  paper(art.facade(), art.FAR.x0, 0, FRONT, wide, art.FACADE, true)
  const side = art.sideWall()
  for (const [x, turn] of [[ARCH.x - ARCH.alley, 1], [ARCH.x + ARCH.alley, -1], [BAZAAR.x - BAZAAR.half, 1], [BAZAAR.x + BAZAAR.half, -1], ...steps.flatMap((s) => [[s - STEP_HALF, 1], [s + STEP_HALF, -1]])]) {
    const m = paper(side, x, 0, turn > 0 ? FRONT : BACK, FRONT - BACK, art.SIDE, true)
    m.rotation.y = (turn * Math.PI) / 2
  }
  const ground = paper(art.floor(), art.FAR.x0, 0, art.FLOOR.z1, wide, art.FLOOR.z1 - art.FLOOR.z0)
  ground.rotation.x = -Math.PI / 2
  paper(art.quay(), art.FAR.x0, -44, QUAY + 10, wide, 44)

  // ---------- 中排的商店街 ----------
  paper(art.shops(), art.FAR.x0, MID.y, MID.shop, wide, art.SHOPS, true)
  paper(art.midFloor(), art.FAR.x0, MID.y, BACK, wide, BACK - MID.shop).rotation.x = -Math.PI / 2
  const flight = art.stairs()
  for (const x of steps) {
    paper(flight, x - STEP_HALF, 0.5, FRONT, STEP_HALF * 2, art.RISE).rotation.x = -Math.atan2(FRONT - BACK, MID.y)
    for (const s of [-1, 1]) {
      k.box('metal', x + s * (STEP_HALF + 4), 0, FRONT + 6, 9, 74, 9, '#3a4478')
      lantern(k, x + s * (STEP_HALF + 4), 74, FRONT + 6, WARM, 1)
      k.box('metal', x + s * (STEP_HALF + 2), MID.y, BACK - 2, 10, 48, 10, '#3a4478')
      lantern(k, x + s * (STEP_HALF + 2), MID.y + 48, BACK - 2, WARM, 1)
    }
  }
  for (const [x0, x1] of rails(art.FAR.x0, art.FAR.x1)) {
    const [mid, w] = [(x0 + x1) / 2, x1 - x0]
    k.box('stone', mid, MID.y - 7, BACK, w, 11, 9, STONE)
    for (const y of [16, 30]) k.box('flat', mid, MID.y + y, BACK - 3, w, 3, 3, y > 20 ? '#7b86c4' : '#4f5a92')
    for (let x = x0 + 11; x < x1; x += 22) k.quad('flat', [x - 1.5, MID.y + 4, BACK - 2], [x + 1.5, MID.y + 4, BACK - 2], [x + 1.5, MID.y + 32, BACK - 2], [x - 1.5, MID.y + 32, BACK - 2], '#4f5a92')
  }
  // 四家店的招牌：同一張圖、同一個模型
  const signPos: number[] = []
  const signUv: number[] = []
  stores.forEach((s, i) => {
    const [l, r, b, t, z] = [s.x - s.w / 2 - 3, s.x + s.w / 2 + 3, MID.y + 72, MID.y + 103, MID.shop + 5]
    const [v0, v1] = [1 - (i + 1) / stores.length, 1 - i / stores.length]
    signPos.push(l, b, z, r, b, z, r, t, z, l, b, z, r, t, z, l, t, z)
    const u = (s.w + 6) / art.SIGN.w
    signUv.push(0, v0, u, v0, u, v1, 0, v0, u, v1, 0, v1)
  })
  const signGeo = new THREE.BufferGeometry()
  signGeo.setAttribute('position', new THREE.Float32BufferAttribute(signPos, 3))
  signGeo.setAttribute('uv', new THREE.Float32BufferAttribute(signUv, 2))
  group.add(new THREE.Mesh(signGeo, new THREE.MeshBasicMaterial({ map: art.storeSigns(), fog: false })))

  // ---------- 最後排：高架軌道與列車 ----------
  const track = paper(art.deck(), art.SKY.x0 + 300, TRACK.y + 18 - art.DECK.h, TRACK.z, art.SKY.x1 - art.SKY.x0 - 600, art.DECK.h, true)
  const tile = track.geometry.getAttribute('uv')
  for (let i = 0; i < tile.count; i++) tile.setX(i, (tile.getX(i) * (art.SKY.x1 - art.SKY.x0 - 600)) / art.DECK.w)
  const train = label(art.train(), 0, TRACK.y + 14 + art.TRAIN.h / 2, TRACK.z - 6, art.TRAIN.w, art.TRAIN.h)

  // ---------- 路人 ----------
  const dolls = walkers.map((_, i) => starter(`passer-${i * 7 + 3}`))
  const crowd = () => art.crowd(walkers.length, (c, who, n) => drawSprite(c, dolls[who], 'side', 'walk', n, false))
  let drawn = artReady() // 角色的圖檔讀好以後再換上去
  const feet: number[] = []
  const way: number[] = []
  walkers.forEach((w, i) => {
    for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) {
      feet.push(x, y, w.z)
      way.push(w.from, w.to - w.from, w.speed, i)
    }
  })
  const walkGeo = new THREE.BufferGeometry()
  walkGeo.setAttribute('position', new THREE.Float32BufferAttribute(feet, 3))
  walkGeo.setAttribute('way', new THREE.Float32BufferAttribute(way, 4))
  const passers = new THREE.Mesh(walkGeo, new THREE.ShaderMaterial({
    uniforms: { map: { value: crowd() }, uTime: time },
    vertexShader: `uniform float uTime; attribute vec4 way; varying vec2 vAt;
      void main() {
        float gone = uTime * way.z + way.w * 517.0;
        float lap = mod(gone, way.y * 2.0);
        float back = step(way.y, lap);
        float x = way.x + mix(lap, way.y * 2.0 - lap, back);
        float side = position.x * (1.0 - 2.0 * back);
        vAt = vec2((mod(floor(gone / 15.0), ${art.WALK.frames}.0) + 0.5 + side * 0.499) / ${art.WALK.frames}.0, 1.0 - (way.w + 1.0 - position.y) / ${walkers.length}.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(x + position.x * ${art.WALK.w}.0, ${MID.y - 6}.0 + position.y * ${art.WALK.h * 2}.0, position.z, 1.0);
      }`,
    fragmentShader: `uniform sampler2D map; varying vec2 vAt;
      void main() {
        vec4 c = texture2D(map, vAt);
        if (c.a < 0.5) discard;
        gl_FragColor = vec4(c.rgb * vec3(0.9, 0.88, 1.0), 1.0);
        #include <colorspace_fragment>
      }`,
  }))
  passers.frustumCulled = false
  group.add(passers)

  // ---------- 兩側的廣場 ----------
  k.at(FOUNTAIN.x, 0, FOUNTAIN.z, () => fountain(k))
  k.at(PAVILION.x, 0, PAVILION.z, () => pavilion(k))
  const spray = flecks(phone ? 60 : 110, rng(51), time, new THREE.Vector3(FOUNTAIN.x, 50, FOUNTAIN.z), 90, `
    float t = fract(uTime * 0.8 + seed.x);
    float a = seed.y * 6.2832;
    p = vec3(cos(a) * t * 46.0 * (0.4 + seed.z * 0.6), 104.0 * t - 138.0 * t * t, sin(a) * t * 30.0 * (0.4 + seed.z * 0.6));
    size = 1.7; vA = 0.9 - t * 0.5;`, 'mix(vec3(0.35, 0.85, 1.0), vec3(0.95), vS)')
  const petals = flecks(phone ? 36 : 80, rng(52), time, new THREE.Vector3(PAVILION.x, 0, 0), 480, `
    float t = fract(uTime * (0.07 + seed.z * 0.05) + seed.x);
    p = vec3((seed.y - 0.5) * 800.0 + sin(uTime * 0.9 + seed.x * 40.0) * 14.0 - t * 70.0, 250.0 * (1.0 - t), mix(-90.0, 130.0, fract(seed.x * 7.31 + seed.z)));
    size = 2.1; vA = 0.9 * smoothstep(0.0, 0.08, t);`, 'mix(vec3(1.0, 0.56, 0.82), vec3(1.0, 0.86, 0.95), vS)')
  group.add(spray, petals)

  // 河：倒影一列一列左右晃
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(wide, 300).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      uniforms: { map: { value: art.river() }, uTime: time },
      vertexShader: 'varying vec2 vAt; void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D map; uniform float uTime; varying vec2 vAt;
        void main() {
          float row = floor(vAt.y * 128.0);
          vec4 c = texture2D(map, vAt + vec2((sin(row * 1.7 + uTime * 1.5) + sin(row * 0.6 - uTime)) * 0.0007, 0.0));
          gl_FragColor = vec4(c.rgb * (0.9 + 0.22 * sin(row * 2.3 + uTime * 2.1)), 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  )
  water.position.set((art.FAR.x0 + art.FAR.x1) / 2, -44, QUAY + 10 + 150)
  group.add(water)

  // ---------- 開發者大樓 ----------
  const { x: tx, z: tz } = TOWER
  paper(art.towerFront(), tx - 110, 0, tz, 220, 316)
  const flank = art.towerSide()
  for (const s of [-1, 1]) {
    // 斜切的轉角
    const m = paper(flank, s < 0 ? tx - 150 : tx + 110, 0, s < 0 ? tz - 46 : tz, Math.hypot(40, 46), 316)
    m.rotation.y = s * Math.atan2(46, 40)
  }
  k.at(tx, 0, tz, () => {
    // 樓頂與門口的雨遮
    k.quad('flat', [-110, 316, 0], [110, 316, 0], [150, 316, -46], [-150, 316, -46], '#1b4470')
    k.box('metal', 0, 316, -44, 190, 22, 40, '#2b7da6')
    k.box('glow', 0, 336, -24, 190, 2.5, 2, CYAN)
    k.box('glow', 0, 315, 1, 222, 3, 2, CYAN)
    k.box('flat', 0, 68, 14, 126, 6, 28, '#123048')
    k.box('glow', 0, 67, 28.5, 126, 3, 1, CYAN)
    k.box('stone', 0, 0, 12, 150, 3, 24, '#6f8fae')
    for (const s of [-1, 1]) k.box('glow', s * 58, 0.5, 34, 3, 1, 44, CYAN)
    k.card('aura', 0, 272, 20, 260, CYAN, 0, undefined, 0.16)
  })
  label(art.towerSign(), tx, 270, tz + 2, 196, 40)
  k.box('flat', tx + 172, 82, tz - 22, 30, 176, 8, DARK)
  label(art.liftSign(), tx + 172, 170, tz - 16, 38, 178)

  // ---------- 大門 ----------
  k.at(ARCH.x, 0, ARCH.z, () => gate(k))
  k.box('flat', ARCH.x, ARCH.top + 8, ARCH.z + 30, 200, 62, 6, '#3d0d18')
  label(art.gateSign(), ARCH.x, ARCH.top + 39, ARCH.z + 34, 196, 58)
  const marker = label(art.pin(), PLAZA.x, 124, PLAZA.z - 26, 68, 82)

  // ---------- 公告板 ----------
  const boards = (['pinned', 'news'] as const).map((kind) => {
    const { x, z, w, h, y } = kind === 'pinned' ? PINNED : NEWS
    const color = kind === 'pinned' ? CYAN : '#ff9a4a'
    for (const s of [-1, 1]) k.box('metal', x + s * w * 0.34, 0, z, 9, y + 4, 9, STEEL)
    k.box('metal', x, 0, z, w * 0.94, 5, 18, STEEL)
    k.box('flat', x, y - 3, z, w + 4, h + 6, 8, DARK)
    k.box('flat', x, y + h + 3, z, w * 0.8, 6, 12, STEEL)
    k.box('glow', x, y + h + 4, z + 6.5, w * 0.72, 2.5, 1, color)
    k.card('aura', x, y + h / 2, z + 12, w * 2.1, color, 0, undefined, 0.2)
    return { kind, face: label(art.notice(kind, []), x, y + h / 2, z + 5, w, h) }
  })
  const setNotices: Town['setNotices'] = (titles) => {
    for (const { kind, face } of boards) {
      face.material.map?.dispose()
      face.material.map = art.notice(kind, titles[kind])
    }
  }

  // ---------- 市集 ----------
  for (const s of [-1, 1]) {
    k.box('plank', BAZAAR.x + s * 176, 0, BAZAAR.arch, 11, 206, 11, '#7a4a3c')
    k.box('stone', BAZAAR.x + s * 176, 0, BAZAAR.arch, 20, 12, 20, STONE)
    for (const y of [70, 104]) redLantern(k, BAZAAR.x + s * 176, y, BAZAAR.arch + 12, 1.1)
  }
  label(art.bazaarSign(), BAZAAR.x, 164, BAZAAR.arch + 8, 372, 116)
  for (const [z, y] of [[BAZAAR.arch - 6, 226], [-190, 150], [-280, 158]])
    for (let i = 0; i < 9; i++) {
      const u = i / 8
      redLantern(k, BAZAAR.x + (u - 0.5) * 400, y - Math.sin(((u * 2) % 1) * Math.PI) * 18, z, 0.9)
    }
  for (const g of neonGrills) stall(k, g.x, g.z, sign, [])

  // ---------- 河岸 ----------
  const mid = (art.FAR.x0 + art.FAR.x1) / 2
  k.box('stone', mid, 0, QUAY + 4, wide, 6, 12, STONE)
  for (const y of [16, 30]) k.box('flat', mid, y, QUAY, wide, 3, 3, '#4f5a92')
  k.box('flat', mid, 34, QUAY, wide, 3, 5, '#7b86c4')
  for (let x = art.FAR.x0 + 10; x < art.FAR.x1; x += 22) k.quad('flat', [x - 1.5, 6, QUAY + 1], [x + 1.5, 6, QUAY + 1], [x + 1.5, 34, QUAY + 1], [x - 1.5, 34, QUAY + 1], '#4f5a92')
  for (let x = art.FAR.x0 + 165; x < art.FAR.x1; x += 190) {
    k.box('metal', x, 0, QUAY, 11, 40, 11, '#3a4478')
    lantern(k, x, 40, QUAY, WARM, 0.95)
  }
  k.box('flat', CHAT.x, CHAT.y - 2, CHAT.z, CHAT.w + 2, CHAT.h + 4, 6, DARK)
  for (const s of [-1, 1]) k.box('metal', CHAT.x + s * 70, 0, CHAT.z, 8, 12, 8, STEEL)
  label(art.chatSign(), CHAT.x, CHAT.y + CHAT.h / 2, CHAT.z + 4, CHAT.w, CHAT.h)
  // 招牌背面朝著街道，走過來的人也看得到光
  k.box('glow', CHAT.x, CHAT.y + CHAT.h + 2, CHAT.z, CHAT.w, 2, 6, CYAN)

  for (const c of neonCrates)
    for (let i = 0; i < c.n; i++)
      k.at(c.x, i * 38, c.z, () => {
        k.box('plank', 0, 0, 0, 38, 38, 38, '#a8785a')
        for (const y of [0, 33]) k.box('flat', 0, y, 0, 39.5, 5, 39.5, '#4a2c38')
        k.box('glow', 0, 17.5, 19.6, 22, 3, 1, '#ffe45c')
      })
  k.build(list, group)

  // ---------- 立在街上的像素小物：合併成一個模型 ----------
  const spots: [art.Prop, number, number, number?, number?][] = [
    ...stands.map((s) => ['stall', s.x, s.z] as [art.Prop, number, number]),
    ...tubs.map((t) => ['tub', t.x, t.z] as [art.Prop, number, number]),
    ...bikes.map(([x, z], i) => [i % 2 ? 'bike2' : 'bike', x, z] as [art.Prop, number, number]),
    ...cats.map(([x, z]) => ['cat', x, z] as [art.Prop, number, number]),
    ...seats.map((b) => ['bench', b.x, b.z] as [art.Prop, number, number]),
    ...planters.map((p) => ['planter', p.x, p.z] as [art.Prop, number, number]),
    // 橫跨街上的燈籠
    ...Array.from({ length: 22 }, (_, i) => ['lantern', 7540 + i * 30, FRONT + 8, 86 - Math.sin(((i / 7) % 1) * Math.PI) * 10, 0.62] as [art.Prop, number, number, number, number]).filter(([, x]) => !steps.some((s) => Math.abs(x - s) < STEP_HALF + 12)),
    // 兩側的廣場
    ['banyan', BANYAN.x, BANYAN.z],
    ...sakuras.map((t, i) => ['sakura', t.x, t.z, 0, i ? -0.9 : 1] as [art.Prop, number, number, number, number]),
    ...parkBeds.map((b) => ['bed', b.x, b.z] as [art.Prop, number, number]),
    ...parkSeats.map((b) => ['bench', b.x, b.z] as [art.Prop, number, number]),
    // 中排
    ...([['tree', midTrees], ['bench', midSeats], ['bed', midBeds]] as const).flatMap(([key, list]) => list.map((p) => [key, p.x, p.z, MID.y] as [art.Prop, number, number, number])),
    ...midBikes.map(([x, z], i) => [i % 2 ? 'bike' : 'bike2', x, z, MID.y] as [art.Prop, number, number, number]),
    ...midCats.map(([x, z]) => ['cat', x, z, MID.y] as [art.Prop, number, number, number]),
  ]
  const pos: number[] = []
  const uv: number[] = []
  for (const [key, x, z, y = 0, size = 1] of [...spots].sort((a, b) => a[2] - b[2])) {
    const p = art.propAt(key)
    const [l, r, t] = [x - (p.w * Math.abs(size)) / 2, x + (p.w * Math.abs(size)) / 2, y + p.h * Math.abs(size)]
    pos.push(l, y, z, r, y, z, r, t, z, l, y, z, r, t, z, l, t, z)
    const [u0, u1] = size < 0 ? [p.u1, p.u0] : [p.u0, p.u1] // 負的大小＝左右相反
    uv.push(u0, p.v0, u1, p.v0, u1, p.v1, u0, p.v0, u1, p.v1, u0, p.v1)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: art.atlas(), alphaTest: 0.5, fog: false })))

  // ---------- 雨 ----------
  const r = rng(88)
  const at = { value: new THREE.Vector3() } // 鏡頭看著哪裡，雨就下在哪裡
  const drops = phone ? 170 : 340
  const rainGeo = new THREE.BufferGeometry()
  rainGeo.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: drops }, () => {
    const [a, b, c] = [r(), r(), r()]
    return [a, b, c, a, b, c]
  }).flat(), 3))
  rainGeo.setAttribute('tip', new THREE.Float32BufferAttribute(Array.from({ length: drops * 2 }, (_, i) => i % 2), 1))
  const rain = new THREE.LineSegments(rainGeo, new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: time, uAt: at },
    vertexShader: `uniform float uTime; uniform vec3 uAt; attribute float tip; varying float vA;
      void main() {
        float z = uAt.z + mix(-240.0, 340.0, position.z);
        float x = uAt.x + mod(position.x * 1900.0 - uAt.x - uTime * 60.0, 1900.0) - 950.0 + tip * 2.4;
        float y = uAt.y + mod(position.y * 540.0 - uTime * (560.0 + position.x * 190.0), 540.0) - 150.0 + tip * 24.0;
        vA = 0.16 + 0.3 * position.z;
        gl_Position = projectionMatrix * viewMatrix * vec4(x, y, z, 1.0);
      }`,
    fragmentShader: 'varying float vA; void main() { gl_FragColor = vec4(0.72, 0.8, 1.0, vA); }',
  }))
  // 雨滴打在地上的水花
  const splashes = phone ? 26 : 52
  const splashGeo = new THREE.BufferGeometry()
  const corner = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]
  const seeds = Array.from({ length: splashes }, () => [r(), r()])
  splashGeo.setAttribute('position', new THREE.Float32BufferAttribute(seeds.flatMap(([a, b]) => corner.flatMap(([x, z]) => [x, 0, z, a, b].slice(0, 3))), 3))
  splashGeo.setAttribute('seed', new THREE.Float32BufferAttribute(seeds.flatMap(([a, b]) => corner.flatMap(() => [a, b])), 2))
  const splash = new THREE.Mesh(splashGeo, new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: time, uAt: at },
    vertexShader: `uniform float uTime; uniform vec3 uAt; attribute vec2 seed; varying vec2 vP; varying float vT;
      float hash(float n) { return fract(sin(n) * 43758.5453); }
      void main() {
        float beat = uTime * 1.5 + seed.x * 17.0;
        float turn = mod(floor(beat), 97.0) + seed.y * 13.0;
        vT = fract(beat);
        vP = position.xz;
        float x = floor(uAt.x / 1500.0) * 1500.0 + hash(turn) * 1500.0;
        x += x < uAt.x - 750.0 ? 1500.0 : x > uAt.x + 750.0 ? -1500.0 : 0.0;
        // 有些打在前排，有些打在中排
        float high = step(0.68, fract(seed.y * 9.7));
        float z = mix(mix(-110.0, 185.0, hash(turn + 3.7)), mix(-630.0, -430.0, hash(turn + 3.7)), high);
        gl_Position = projectionMatrix * viewMatrix * vec4(x + position.x * (3.0 + vT * 11.0), 1.0 + high * ${MID.y}.0, z + position.z * (3.0 + vT * 11.0), 1.0);
      }`,
    fragmentShader: `varying vec2 vP; varying float vT;
      void main() {
        float d = length(floor(vP * 6.0) / 6.0);
        if (d < 0.62 || d > 0.98) discard;
        gl_FragColor = vec4(0.72, 0.82, 1.0, 0.5 * (1.0 - vT));
      }`,
  }))
  rain.frustumCulled = splash.frustumCulled = false
  rain.renderOrder = splash.renderOrder = 6
  group.add(rain, splash)

  return {
    makeDecor: createDecors(list),
    room: (view) => buildRoom(scene, list, view),
    move(now, _dt, me, eye) {
      // 進大樓之後整條街都不用畫
      group.visible = inNeon(me.x)
      at.value.copy(eye)
      // 列車一趟 15 秒，開過去之後才從右邊再進來
      const lap = (now / 15000 + 0.42) % 1
      train.position.x = art.FAR.x1 + 1200 - lap * (art.FAR.x1 - art.FAR.x0 + 2600)
      if (!drawn && artReady()) {
        drawn = true
        passers.material.uniforms.map.value.dispose()
        passers.material.uniforms.map.value = crowd()
      }
      marker.position.y = 126 + Math.sin(now / 520) * 4
      // 有人往大門裡走時，圖釘變淡，不擋住自己
      const behind = me.z < marker.position.z && Math.abs(me.x - PLAZA.x) < 90
      marker.material.opacity += ((behind ? 0.18 : 1) - marker.material.opacity) * 0.12
    },
    setSky: (s) => setNight(s.night),
    setBoards: () => {},
    setNotices,
  }
}
