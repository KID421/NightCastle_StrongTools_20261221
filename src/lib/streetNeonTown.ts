import * as THREE from 'three'
import { buildRoom } from './streetRoom'
import { Kit, rng, type createMaterials } from './streetKit'
import { createDecors } from './streetDecor'
import { lantern, neonText, redLantern, stall, type Sign, type Town } from './streetTown'
import { artReady } from './streetArt'
import { starter } from './streetDoll'
import { drawSprite } from './streetSprites'
import {
  ARCH, BACK, BANYAN, BAZAAR, bikes, cats, CHAT, FAR, FOUNTAIN, FRONT, houses, inNeon, MID, midBeds, midBikes, midCats, midSeats, midTrees, neonCrates, neonGrills, neonPads, NEWS, parkBeds, parkSeats,
  PAVILION, PINNED, PLAZA, planters, QUAY, rails, RIDGE, roofThings, sakuras, seats, STEP_HALF, steps, TOWER, TRACK, tubs, walkers,
} from './streetNeon'
import { fireworks, flock, goldYear, isNewYear } from './streetNewYear'
import * as art from './streetNeonPaint'
import * as model from './streetNeonModels'

/**
 * 霓虹街區的場景：立體模型（streetNeonModels.ts）擺到街上，加上畫好的路面、河與天空，還有列車、路人和雨。
 * 相同材質合併成很少的模型，影子只在鏡頭走遠時才重算一次，手機也跑得順
 */

const { CYAN, WARM, DARK, STEEL, STONE } = model
const phone = window.matchMedia('(pointer: coarse)').matches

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

export function buildNeon(scene: THREE.Object3D, { list, setNight }: ReturnType<typeof createMaterials>, time: { value: number }, camera: { up: number; back: number }): Town {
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

  /** 店家的招牌先記下來，最後畫成一張圖、一個模型 */
  const hung: { b: art.Board; at: THREE.Vector3; turn: number }[] = []
  const hang: model.Hang = (b, x, y, z, turn = 0) => void hung.push({ b, at: k.world(x, y, z), turn })

  // ---------- 地面、河與天空 ----------
  const wide = FAR.x1 - FAR.x0
  paper(art.sky(), art.SKY.x0, art.SKY.y0, art.SKY.z, art.SKY.x1 - art.SKY.x0, art.SKY.y1 - art.SKY.y0)
  paper(art.floor(), FAR.x0, 0, art.FLOOR.z1, wide, art.FLOOR.z1 - art.FLOOR.z0).rotation.x = -Math.PI / 2
  paper(art.midFloor(), FAR.x0, MID.y, BACK, wide, BACK - MID.shop).rotation.x = -Math.PI / 2
  paper(art.quay(), FAR.x0, -44, QUAY + 10, wide, 44)
  // 路面是畫好的圖，影子另外疊一層
  for (const [y, z0, z1] of [[0.4, BACK, QUAY + 10], [MID.y + 0.4, MID.shop, BACK]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(wide, z1 - z0).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: '#0a0428', opacity: 0.5, fog: false }))
    m.position.set((FAR.x0 + FAR.x1) / 2, y, (z0 + z1) / 2)
    m.receiveShadow = true
    m.renderOrder = 1
    group.add(m)
  }

  // ---------- 房子 ----------
  const r = rng(63)
  houses.forEach((h, i) => model.house(k, h, i, hang))
  for (const t of roofThings) model.roofThing(k, t)
  // 中排平臺的牆：從房子中間的空隙與屋頂上方看得到
  model.terraceWall(k, r, ARCH.x - ARCH.alley, ARCH.x + ARCH.alley)
  model.terraceWall(k, r, BAZAAR.x - BAZAAR.half, BAZAAR.x + BAZAAR.half)
  for (let x = FAR.x0; x < FAR.x1; x += 200) {
    k.shell('stone', x + 100, 60, BACK - 14, 200, MID.y - 62, 20, '#6a6394')
    k.box('stone', x + 100, MID.y - 9, BACK - 3, 200, 9, 12, STONE)
  }
  for (const x of steps) {
    model.flight(k, x)
    for (const s of [-1, 1]) {
      k.box('metal', x + s * (STEP_HALF + 4), 0, FRONT + 10, 9, 74, 9, '#3a4478')
      lantern(k, x + s * (STEP_HALF + 4), 74, FRONT + 10, WARM, 1)
      k.box('metal', x + s * (STEP_HALF + 2), MID.y, BACK - 2, 10, 48, 10, '#3a4478')
      lantern(k, x + s * (STEP_HALF + 2), MID.y + 48, BACK - 2, WARM, 1)
    }
  }
  for (const [x0, x1] of rails(FAR.x0, FAR.x1))
    for (let from = x0; from < x1; from += 220) {
      const to = Math.min(x1, from + 220)
      for (const y of [16, 31]) k.shell('flat', (from + to) / 2, MID.y + y, BACK - 4, to - from, 3, 4, y > 20 ? '#8f9ad8' : '#5a66a0')
      for (let x = from + 11; x < to; x += 22) k.shell('flat', x, MID.y, BACK - 4, 3, 32, 3, '#5a66a0')
    }

  // ---------- 最後排：高架軌道、列車與城市 ----------
  model.railway(k)
  model.skyline(k)
  const train = model.train(list)
  group.add(train.group)
  train.group.traverse((o) => (o.castShadow = false))
  train.group.position.set(0, TRACK.y + 2, TRACK.z)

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
  k.at(FOUNTAIN.x, 0, FOUNTAIN.z, () => model.fountain(k))
  k.at(PAVILION.x, 0, PAVILION.z, () => model.pavilion(k))
  model.banyan(k, r, BANYAN.x, BANYAN.z)
  sakuras.forEach((t, i) => model.sakura(k, r, t.x, t.z, i ? -1 : 1))
  const spray = flecks(phone ? 60 : 110, rng(51), time, new THREE.Vector3(FOUNTAIN.x, 50, FOUNTAIN.z), 90, `
    float t = fract(uTime * 0.8 + seed.x);
    float a = seed.y * 6.2832;
    p = vec3(cos(a) * t * 46.0 * (0.4 + seed.z * 0.6), 104.0 * t - 138.0 * t * t, sin(a) * t * 30.0 * (0.4 + seed.z * 0.6));
    size = 1.7; vA = 0.9 - t * 0.5;`, 'mix(vec3(0.35, 0.85, 1.0), vec3(0.95), vS)')
  const petals = flecks(phone ? 36 : 80, rng(52), time, new THREE.Vector3(PAVILION.x, 0, 0), 480, `
    float t = fract(uTime * (0.07 + seed.z * 0.05) + seed.x);
    p = vec3((seed.y - 0.5) * 800.0 + sin(uTime * 0.9 + seed.x * 40.0) * 14.0 - t * 70.0, 250.0 * (1.0 - t), mix(-170.0, 130.0, fract(seed.x * 7.31 + seed.z)));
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
  water.position.set((FAR.x0 + FAR.x1) / 2, -44, QUAY + 10 + 150)
  group.add(water)

  // ---------- 開發者大樓 ----------
  const { x: tx, z: tz } = TOWER
  model.tower(k, r)
  paper(art.towerFront(), tx - 110, 0, tz + 0.4, 220, TOWER.h)
  const glass = art.towerSide()
  /** 側面的玻璃：從貼圖的 u0 用到 u1 */
  const flank = (x: number, z: number, w: number, turn: number, u0: number, u1: number) => {
    const m = paper(glass, x, 0, z, w, TOWER.h)
    m.rotation.y = turn
    const uv = m.geometry.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * (u1 - u0))
  }
  const deep = TOWER.d - 46
  // 斜切的轉角與兩側
  flank(tx - 150, tz - 45.5, Math.hypot(40, 46), Math.atan2(-46, 40), 0, 1 / 3)
  flank(tx + 110, tz + 0.5, Math.hypot(40, 46), Math.atan2(46, 40), 0, 1 / 3)
  flank(tx - 150, tz - TOWER.d, deep, -Math.PI / 2, 1 / 3, 1)
  flank(tx + 150, tz - 46, deep, Math.PI / 2, 1 / 3, 1)
  label(art.towerSign(), tx, 270, tz + 7, 196, 40)
  label(art.liftSign(), tx + TOWER.lift.x, 126, tz - 18.6, 38, 160)

  // ---------- 大門 ----------
  k.at(ARCH.x, 0, ARCH.z, () => model.gate(k))
  // 上半部另外放，走進門後的小巷時收起來，才看得到自己
  const crown = new THREE.Group()
  const ck = new Kit()
  ck.at(ARCH.x, 0, ARCH.z, () => model.gateTop(ck))
  ck.box('flat', ARCH.x, ARCH.top + 8, ARCH.z + 30, 200, 62, 6, '#3d0d18')
  // 屋脊後面的「2027」
  if (isNewYear()) ck.at(ARCH.x, ARCH.top + 150, ARCH.z + RIDGE.z - 12, () => goldYear(ck, 8))
  ck.build(list, crown)
  crown.add(label(art.gateSign(), ARCH.x, ARCH.top + 39, ARCH.z + 34, 196, 58))
  group.add(crown)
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
  model.bazaarGate(k)
  const banner = label(art.bazaarSign(), BAZAAR.x, 212, BAZAAR.arch + 12, 372, 116)
  neonPads.forEach(([x, z], i) => model.booth(k, x, z, i, hang))
  for (const g of neonGrills) stall(k, g.x, g.z, sign, [])

  // ---------- 河岸 ----------
  for (let from = FAR.x0; from < FAR.x1; from += 200) {
    const mid = from + 100
    k.box('stone', mid, 0, QUAY + 4, 200, 6, 12, STONE)
    for (const y of [16, 30]) k.shell('flat', mid, y, QUAY, 200, 3, 3, '#5a66a0')
    k.shell('flat', mid, 34, QUAY, 200, 3, 5, '#8f9ad8')
    for (let x = from + 10; x < from + 200; x += 22) k.shell('flat', x, 6, QUAY, 3, 28, 3, '#5a66a0')
  }
  for (let x = FAR.x0 + 165; x < FAR.x1; x += 250) {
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
      k.at(c.x, (c.y ?? 0) + i * 38, c.z, () => {
        k.box('plank', 0, 0, 0, 38, 38, 38, '#a8785a')
        for (const y of [0, 33]) k.box('flat', 0, y, 0, 39.5, 5, 39.5, '#4a2c38')
        k.box('glow', 0, 17.5, 19.6, 22, 3, 1, '#ffe45c')
      })

  // ---------- 街上的小東西 ----------
  for (const p of planters) model.flowerBox(k, r, p.x, 0, p.z, 46, 26, 24)
  for (const t of tubs) model.tub(k, r, t.x, t.z)
  for (const b of [...seats, ...parkSeats]) model.bench(k, b.x, 0, b.z)
  for (const b of parkBeds) model.flowerBox(k, r, b.x, 0, b.z, 96, 24, 20)
  for (const [x, z, color] of bikes) model.scooter(k, x, 0, z, color)
  cats.forEach(([x, z], i) => model.cat(k, x, 0, z, i % 2 ? Math.PI - 0.4 : 0.3))
  midTrees.forEach((t, i) => model.tree(k, r, t.x, MID.y, t.z, 0.92 + (i % 3) * 0.08))
  for (const b of midSeats) model.bench(k, b.x, MID.y, b.z)
  for (const b of midBeds) model.flowerBox(k, r, b.x, MID.y, b.z, 96, 24, 20)
  midBikes.forEach(([x, z], i) => model.scooter(k, x, MID.y, z, ['#ff7fae', '#e9e4f4', '#59e8ff'][i % 3]))
  midCats.forEach(([x, z], i) => model.cat(k, x, MID.y, z, i % 2 ? 0.3 : Math.PI - 0.5))
  // 橫跨大門前面的燈籠
  for (const [a, b] of [[7940, 8130], [8390, 8580]])
    for (let i = 0; i < 7; i++) redLantern(k, a + ((b - a) * i) / 6, 74 - Math.sin((i / 6) * Math.PI) * 9, FRONT + 50, 0.7)
  k.build(list, group)

  const sheet = art.signSheet(hung.map((s) => s.b))
  const pos: number[] = []
  const uv: number[] = []
  hung.forEach(({ b, at, turn }, i) => {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
    const [u0, v0, u1, v1] = sheet.uv[i]
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      pos.push(at.x + (x * b.w * cos) / 2, at.y + (y * b.h) / 2, at.z - (x * b.w * sin) / 2)
      uv.push(x < 0 ? u0 : u1, y < 0 ? v0 : v1)
    }
  })
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: sheet.map, fog: false })))

  // ---------- 雨 ----------
  const drip = rng(88)
  const at = { value: new THREE.Vector3() } // 鏡頭看著哪裡，雨就下在哪裡
  const drops = phone ? 170 : 340
  const rainGeo = new THREE.BufferGeometry()
  rainGeo.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: drops }, () => {
    const [a, b, c] = [drip(), drip(), drip()]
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
  const seeds = Array.from({ length: splashes }, () => [drip(), drip()])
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
        float z = mix(mix(-200.0, 185.0, hash(turn + 3.7)), mix(${MID.shop + 40}.0, ${BACK - 20}.0, hash(turn + 3.7)), high);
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

  // ---------- 新年：天上的煙火、排隊散步的小羊 ----------
  const makeDecor = createDecors(list)
  const show = isNewYear() ? fireworks(group, camera, MID.shop + 46, MID.y + 8, phone) : null
  const strollers = show
    ? flock.codes.map((code, i) => {
        const it = makeDecor(`${code}-stroll`)!
        it.group.scale.setScalar(i ? 0.72 : 0.95) // 羊媽媽帶著小羊
        it.group.traverse((o) => (o.castShadow = false))
        group.add(it.group)
        return it
      })
    : []
  const herd = (now: number) => {
    const long = flock.to - flock.from
    strollers.forEach((it, i) => {
      const gone = (now / 1000) * flock.speed + 620 - i * flock.gap
      const lap = ((gone % (long * 2)) + long * 2) % (long * 2)
      const right = lap < long
      it.group.position.set(flock.from + (right ? lap : long * 2 - lap), 0, flock.z)
      // 走到底時慢慢轉身
      const turn = Math.min(1, (right ? lap : lap - long) / 40)
      it.group.rotation.y = (right ? 1 : -1) * (turn * 2 - 1) * 1.15
      it.update(now, 1e6)
    })
  }

  return {
    makeDecor,
    room: (view) => buildRoom(scene, list, view),
    move(now, _dt, me, eye) {
      // 進大樓之後整條街都不用畫
      group.visible = inNeon(me.x)
      at.value.copy(eye)
      // 列車一趟 18 秒，開過去之後才從右邊再進來
      const lap = (now / 18000 + 0.42) % 1
      train.group.position.x = FAR.x1 + 900 - lap * (wide + 1800 + train.length)
      if (!drawn && artReady()) {
        drawn = true
        passers.material.uniforms.map.value.dispose()
        passers.material.uniforms.map.value = crowd()
      }
      if (inNeon(me.x)) herd(now)
      marker.position.y = 126 + Math.sin(now / 520) * 4
      crown.visible = !(me.z < ARCH.z - 58 && me.z > BACK && Math.abs(me.x - ARCH.x) < ARCH.alley)
      const inside = me.z < BAZAAR.arch - 20 && me.z > BACK && Math.abs(me.x - BAZAAR.x) < BAZAAR.half
      banner.material.opacity += ((inside ? 0.25 : 1) - banner.material.opacity) * 0.12
      // 有人往大門裡走時，圖釘變淡，不擋住自己
      const behind = me.z < marker.position.z && Math.abs(me.x - PLAZA.x) < 90
      marker.material.opacity += ((behind ? 0.18 : 1) - marker.material.opacity) * 0.12
      return inNeon(me.x) && !!show?.move(now, eye)
    },
    setSky: (s) => setNight(s.night),
    setBoards: () => {},
    setNotices,
  }
}
