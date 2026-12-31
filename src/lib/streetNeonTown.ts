import * as THREE from 'three'
import { buildRoom } from './streetRoom'
import { Kit, rng, type createMaterials, type P } from './streetKit'
import { createDecors } from './streetDecor'
import { lantern, neonText, redLantern, stall, type Sign, type Town } from './streetTown'
import {
  ARCH, BACK, BAZAAR, bikes, cats, CHAT, FRONT, inNeon, neonCrates, neonGrills, NEWS, PINNED, PLAZA, planters, QUAY, seats, stands, TOWER, tubs,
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
  for (const [x, turn] of [[ARCH.x - ARCH.alley, 1], [ARCH.x + ARCH.alley, -1], [BAZAAR.x - BAZAAR.half, 1], [BAZAAR.x + BAZAAR.half, -1]]) {
    const m = paper(side, x, 0, turn > 0 ? FRONT : BACK, FRONT - BACK, 260, true)
    m.rotation.y = (turn * Math.PI) / 2
  }
  const ground = paper(art.floor(), art.FAR.x0, 0, art.FLOOR.z1, wide, art.FLOOR.z1 - art.FLOOR.z0)
  ground.rotation.x = -Math.PI / 2
  paper(art.quay(), art.FAR.x0, -44, QUAY + 10, wide, 44)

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
    ...Array.from({ length: 22 }, (_, i) => ['lantern', 7540 + i * 30, FRONT + 8, 86 - Math.sin(((i / 7) % 1) * Math.PI) * 10, 0.62] as [art.Prop, number, number, number, number]),
  ]
  const pos: number[] = []
  const uv: number[] = []
  for (const [key, x, z, y = 0, size = 1] of [...spots].sort((a, b) => a[2] - b[2])) {
    const p = art.propAt(key)
    const [l, r, t] = [x - (p.w * size) / 2, x + (p.w * size) / 2, y + p.h * size]
    pos.push(l, y, z, r, y, z, r, t, z, l, y, z, r, t, z, l, t, z)
    uv.push(p.u0, p.v0, p.u1, p.v0, p.u1, p.v1, p.u0, p.v0, p.u1, p.v1, p.u0, p.v1)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: art.atlas(), alphaTest: 0.5, fog: false })))

  // ---------- 雨 ----------
  const r = rng(88)
  const at = { value: 0 } // 鏡頭跟到哪裡，雨就下在哪裡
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
    vertexShader: `uniform float uTime, uAt; attribute float tip; varying float vA;
      void main() {
        float z = mix(-320.0, 330.0, position.z);
        float x = uAt + mod(position.x * 1900.0 - uAt - uTime * 60.0, 1900.0) - 950.0 + tip * 2.4;
        float y = mod(position.y * 470.0 - uTime * (560.0 + position.x * 190.0), 470.0) - 40.0 + tip * 24.0;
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
    vertexShader: `uniform float uTime, uAt; attribute vec2 seed; varying vec2 vP; varying float vT;
      float hash(float n) { return fract(sin(n) * 43758.5453); }
      void main() {
        float beat = uTime * 1.5 + seed.x * 17.0;
        float turn = mod(floor(beat), 97.0) + seed.y * 13.0;
        vT = fract(beat);
        vP = position.xz;
        float x = floor(uAt / 1500.0) * 1500.0 + hash(turn) * 1500.0;
        x += x < uAt - 750.0 ? 1500.0 : x > uAt + 750.0 ? -1500.0 : 0.0;
        float z = mix(-110.0, 185.0, hash(turn + 3.7));
        gl_Position = projectionMatrix * viewMatrix * vec4(x + position.x * (3.0 + vT * 11.0), 1.0, z + position.z * (3.0 + vT * 11.0), 1.0);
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
      at.value = eye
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
