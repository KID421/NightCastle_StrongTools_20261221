import * as THREE from 'three'
import { createMaterials, PITCH, paint } from './streetKit'
import type { DecorModel } from './streetDecor'
import type { createFigure, Template } from './avatarModel'
import type { AvatarSpec } from './streetAvatars'
import { buildTown, type Town } from './streetTown'
import { buildNeon } from './streetNeonTown'
import { maps, type MapKey } from './streetMaps'
import { BACK, MID, NEON } from './streetNeon'
import type { Board } from './streetYards'
import { HOME_KEYS, homes } from './streetZones'
import { INDOOR, skyAt, type Sky } from './streetClock'
import type { RoomView } from './streetRoom'
import { EDGE, floorAt, ground, GIANT_BAR, roomX, WALL, WORLD_W } from './streetWorld'

/** 夜城街道的 3D 畫面：鏡頭、光線、霧，以及立在街上的紙片人。不知道連線與遊戲規則 */

const FOV = 34
const SEEN = 520 // 鏡頭中心大約看得到這麼高的範圍
const DIST = SEEN / 2 / Math.tan((FOV / 2) * (Math.PI / 180))
/** 立牌是直的，斜著看會變矮，先拉高補回來 */
const STRETCH = 1 / Math.cos(PITCH)
/** 霓虹街區的鏡頭比較平、比較遠，像在看一幅街景，看得到屋頂、天空和河 */
const NEON_VIEW = { pitch: 0.33, zoom: 1.5, lift: 124, high: 16 }
const SKY_GAP = 5000 // 天色多久更新一次

/** 立牌：內容用 2D 畫布畫，像素感放大 */
export interface Card {
  ctx: CanvasRenderingContext2D
  mesh: THREE.Mesh
  /** 重畫內容；原點在腳底中央 */
  paint: (draw: (ctx: CanvasRenderingContext2D) => void, outline?: boolean) => void
  /** floor＝腳下地面的高度；跳起來時影子留在地上 */
  place: (x: number, y: number, z: number, floor?: number) => void
  show: (visible: boolean) => void
  remove: () => void
}

/** 成員上傳的 3D 角色；還在下載或讀不到時 ready 是 false */
export interface Figure {
  ready: () => boolean
  place: (x: number, y: number, z: number) => void
  show: (visible: boolean) => void
  update: (dt: number, busy: boolean, heading: number, oni: boolean) => void
  remove: () => void
}

export interface Scene3D {
  figure: (spec: AvatarSpec) => Figure
  /** 鏡頭看向哪裡；ease＝這一格靠近多少，1 是直接到 */
  look: (x: number, y: number, z: number, ease: number) => void
  /** 世界座標換成畫面比例（0–1），以及那個距離每單位佔畫面高度的比例 */
  project: (x: number, y: number, z: number) => { x: number; y: number; unit: number; front: boolean }
  eye: () => THREE.Vector3
  /** 立牌拉高幾倍 */
  stretch: () => number
  /** 換一張地圖：拆掉原本的街道，蓋新的 */
  setMap: (key: MapKey) => void
  setNotices: Town['setNotices']
  /** 鏡頭橫向看得到的範圍（畫面中央） */
  center: () => { x: number; z: number; w: number }
  card: (w: number, h: number, foot: number, density: number, kind?: { ghost?: boolean; shadow?: boolean }) => Card
  star: (i: number, visible: boolean) => void
  snack: (i: number, visible: boolean) => void
  /** 巨大香腸：progress 0–1，spin 1→0 是剛翻面；null＝沒有活動 */
  giant: (g: { progress: number; spin: number } | null) => void
  setBoards: (list: Board[]) => void
  /** 蓋出目前所在的房間；null＝在街上 */
  setRoom: (view: RoomView | null) => void
  /** 成員的裝飾；不認得的種類回傳 null */
  decor: (code: string, x: number, y: number, z: number) => DecorModel | null
  resize: (w: number, h: number) => void
  /** me＝自己站的位置，走到大樓後面時大樓會收起樓上。回傳這一格有沒有大煙火炸開 */
  render: (now: number, dt: number, me: { x: number; z: number }) => boolean
  /** 現在的天色，疊在上層的光線用 */
  sky: () => Sky
  destroy: () => void
}

export function createScene(canvas: HTMLCanvasElement, calm: boolean, first: MapKey): Scene3D {
  const phone = window.matchMedia('(pointer: coarse)').matches
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  const scene = new THREE.Scene()
  scene.background = new THREE.Color()
  const fog = new THREE.Fog('#000', DIST * 0.95, DIST * 1.85)
  scene.fog = fog
  const camera = new THREE.PerspectiveCamera(FOV, 1, 60, 4600)
  camera.rotation.x = -PITCH

  const dome = new THREE.HemisphereLight()
  scene.add(dome)
  const sun = new THREE.DirectionalLight()
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(phone ? 1024 : 2048)
  Object.assign(sun.shadow.camera, { left: -950, right: 950, top: 800, bottom: -800, near: 100, far: 2600 })
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 1.6
  scene.add(sun, sun.target)

  const cards = new Set<THREE.Mesh>()
  const blob = paint(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 4, 32, 32, 31)
    g.addColorStop(0, 'rgba(0, 0, 0, 0.85)')
    g.addColorStop(0.55, 'rgba(0, 0, 0, 0.5)')
    g.addColorStop(1, 'rgba(0, 0, 0, 0)')
    c.fillStyle = g
    c.fillRect(0, 0, 64, 64)
  })
  const time = { value: 0 }
  // 兩張地圖共用的材質；一次只蓋一張地圖
  const mats = createMaterials(time)
  const shared = new Set<unknown>([...Object.values(mats.list), ...Object.values(mats.map)])
  let key = first
  let world = new THREE.Group()
  const build = () => {
    world = new THREE.Group()
    scene.add(world)
    return key === 'neon' ? buildNeon(world, mats, time, { up: 34 + Math.sin(NEON_VIEW.pitch) * DIST * NEON_VIEW.zoom, back: Math.cos(NEON_VIEW.pitch) * DIST * NEON_VIEW.zoom }) : buildTown(world, mats, time, fog)
  }
  // 著色器先在背景編譯好再畫第一格，剛進來和換地圖時瀏覽器才不會卡住；最多等 5 秒
  let waiting: Set<THREE.Material> | null = null
  let since = 0
  const warm = (now: number) => {
    if (!waiting) {
      waiting = renderer.compile(scene, camera)
      since = now
      return false
    }
    if (!waiting.size) return true
    for (const m of waiting) {
      const { currentProgram: program } = renderer.properties.get(m) as { currentProgram?: { isReady: () => boolean } }
      if (!program || program.isReady()) waiting.delete(m)
    }
    if (now - since > 5000) waiting.clear()
    return !waiting.size
  }

  const tearDown = (top: THREE.Object3D) => {
    const drop = (x: { dispose: () => void } | null | undefined) => x && !shared.has(x) && x.dispose()
    top.traverse((o) => {
      if (o instanceof THREE.Sprite) drop(o.material)
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.LineSegments)) return
      o.geometry.dispose()
      const m = o.material as THREE.MeshBasicMaterial & Partial<THREE.ShaderMaterial>
      drop(m.map)
      drop(m.uniforms?.map?.value)
      ;(m.userData.also as THREE.Texture[] | undefined)?.forEach(drop)
      drop(m)
    })
    top.removeFromParent()
  }
  let town = build()

  // 天色：每隔幾秒看一次時間；進大樓時換成室內的燈
  let air: Sky = INDOOR
  let skyFrom = -Infinity
  let indoor = false
  const paintSky = (s: Sky) => {
    air = s
    ;(scene.background as THREE.Color).set(s.haze)
    fog.color.set(s.haze)
    dome.color.set(s.skyLight)
    dome.groundColor.set(s.groundLight)
    dome.intensity = s.ambient
    sun.color.set(s.sun)
    sun.intensity = s.power
    for (const m of cards) (m.material as THREE.MeshBasicMaterial).color.set(s.tint)
    town.setSky(s)
  }

  // 星星
  const shape = new THREE.Shape()
  for (let i = 0; i < 10; i++) {
    const [a, r] = [(i / 10) * Math.PI * 2 + Math.PI / 2, i % 2 ? 6 : 13]
    shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r)
  }
  const starGeo = new THREE.ExtrudeGeometry(shape, { depth: 4, bevelSize: 1.5, bevelThickness: 1.5, bevelSegments: 1 }).translate(0, 0, -2)
  const starMat = new THREE.MeshLambertMaterial({ color: '#ffd23c', emissive: '#c07a10' })
  const putStars = () =>
    maps[key].stars.map(([x, y, z]) => {
      const m = new THREE.Mesh(starGeo, starMat)
      m.position.set(x, y, z)
      m.castShadow = key === 'classic' // 霓虹街區的影子不會每格重算，會動的東西就不投影
      scene.add(m)
      return m
    })
  let starMeshes = putStars()

  // 攤位上的香腸
  const link = new THREE.CapsuleGeometry(6, 21, 4, 10).rotateZ(Math.PI / 2)
  const meat = new THREE.MeshLambertMaterial({ color: '#d9603f', emissive: '#4a1408' })
  const putSnacks = () =>
    maps[key].snacks.map((s) => {
      const m = new THREE.Mesh(link, meat)
      m.position.set(s.x, s.y, s.z)
      scene.add(m)
      return m
    })
  let snackMeshes = putSnacks()

  // 巨大香腸與烤架
  const roast = new THREE.Group()
  roast.position.set(maps[key].giant.x, 0, maps[key].giant.z)
  const raw = [new THREE.Color('#f0aa9e'), new THREE.Color('#a8431f')]
  const skin = new THREE.MeshLambertMaterial({ color: raw[0] })
  const spit = new THREE.Group()
  spit.position.y = GIANT_BAR
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(25, 102, 8, 18).rotateZ(Math.PI / 2), skin)
  const iron = new THREE.MeshLambertMaterial({ color: '#77728c' })
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 206, 8).rotateZ(Math.PI / 2), iron)
  spit.add(body, bar)
  const char = new THREE.MeshLambertMaterial({ color: '#5a1c0c', transparent: true })
  for (let i = -2; i <= 2; i++)
    for (const side of [0, Math.PI]) {
      const mark = new THREE.Mesh(new THREE.TorusGeometry(25.3, 2, 5, 12, 1.5), char)
      mark.rotation.set(side - 0.4, Math.PI / 2 + 0.35, 0, 'XYZ')
      mark.position.x = i * 25
      spit.add(mark)
    }
  roast.add(spit)
  for (const s of [-1, 1])
    for (const t of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.6, 66, 6), iron)
      leg.position.set(s * 93, 30, t * 9)
      leg.rotation.x = -t * 0.3
      roast.add(leg)
    }
  const flames = Array.from({ length: 9 }, (_, i) => {
    const f = new THREE.Mesh(new THREE.ConeGeometry(9, 30, 6).translate(0, 15, 0), new THREE.MeshBasicMaterial({ color: i % 2 ? '#ff7a30' : '#ffc04a' }))
    f.position.set(-64 + i * 16, 0, (i % 3) * 7 - 7)
    roast.add(f)
    return f
  })
  const pit = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 5, 20).scale(88, 1, 24), new THREE.MeshLambertMaterial({ color: '#4c4448' }))
  roast.add(pit)
  roast.traverse((o) => (o.castShadow = o instanceof THREE.Mesh && !flames.includes(o as (typeof flames)[number])))
  roast.visible = false
  scene.add(roast)

  // 手機或顯示卡比較慢時，自動降低解析度，最後才關影子
  const ratios = [Math.min(window.devicePixelRatio || 1, phone ? 1.6 : 2), 1.25, 1, 0.75]
  let level = 0
  let slow = 0
  let size = { w: 1, h: 1 }
  let shadows = true // 跑得動影子
  const castShadows = () => {
    sun.castShadow = shadows
    const wide = key === 'neon' && !indoor ? 1250 : 950
    Object.assign(sun.shadow.camera, { left: -wide, right: wide })
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.needsUpdate = true
  }
  castShadows()
  const apply = () => {
    // 整頁大小時像素很多，總量也要有上限
    const most = Math.sqrt((phone ? 1.6e6 : 3.2e6) / (size.w * size.h))
    renderer.setPixelRatio(Math.min(ratios[0], ratios[level], Math.max(0.75, most)))
    renderer.setSize(size.w, size.h, false)
  }
  const watch = (dt: number) => {
    if (dt > 0.2 || level >= ratios.length - 1) return
    slow = slow * 0.97 + (dt > 0.027 ? 0.03 : 0)
    if (slow < 0.6) return
    slow = 0
    level++
    apply()
    if (level === ratios.length - 1) {
      shadows = false
      castShadows()
    }
  }

  const from = new THREE.Vector3()
  const at = new THREE.Vector3(400, 0, 0)
  let pitch = PITCH
  let zoom = 1 // 鏡頭拉遠幾倍；走到高塔前面才看得到塔頂
  const v = new THREE.Vector3()
  const place = () => {
    camera.position.set(at.x, at.y + 34 + Math.sin(pitch) * DIST * zoom, at.z + Math.cos(pitch) * DIST * zoom)
    camera.updateMatrixWorld()
    // 影子的範圍跟著走，對齊格子才不會閃；霓虹街區的房子不會動，走遠了才重算一次
    const still = key === 'neon' && !indoor
    const snap = still ? 240 : 8
    const was = sun.target.position.x + sun.target.position.z * 1e5
    sun.target.position.set(Math.round(at.x / snap) * snap, still ? 100 : at.y, Math.round((at.z - 170) / snap) * snap)
    sun.shadow.autoUpdate = !still
    if (was !== sun.target.position.x + sun.target.position.z * 1e5) sun.shadow.needsUpdate = true
    sun.position.copy(sun.target.position).addScaledVector(from.set(...air.from), 1.5)
  }

  const sky = () => air
  /** 下載過的角色模型；同一個人換房間不用重抓 */
  const templates = new Map<string, Promise<{ make: typeof import('./avatarModel'); t: Template }>>()
  let clearRoom = () => {}

  return {
    look(x, y, z, ease) {
      const floor = floorAt(x)
      // 搭電梯換地方時直接跳過去
      if (Math.abs(x - at.x) > 900) ease = 1
      const half = 330
      const flat = floor === null && key === 'neon'
      pitch = flat ? NEON_VIEW.pitch : PITCH
      camera.rotation.x = -pitch
      // 走到大樓前面時鏡頭往上抬，看得到屋頂
      let lift = 0
      let far = flat ? NEON_VIEW.zoom : 1
      for (const k of flat ? [] : HOME_KEYS) {
        const h = homes[k]
        if (z <= h.z) continue
        const near = Math.min(1, Math.max(0, (h.w / 2 + 190 - Math.abs(x - h.x)) / 150)) * Math.min(1, Math.max(0, (h.z + 330 - z) / 130))
        lift = Math.max(lift, h.view.lift * near)
        far = Math.max(far, 1 + (h.view.zoom - 1) * near)
      }
      // 城牆前面也抬高一點，看得到整個 LOGO
      if (floor === null && !flat && x < WALL.x1) {
        const near = Math.min(1, Math.max(0, (WALL.logo + 420 - x) / 200)) * Math.min(1, Math.max(0, (300 - z) / 130))
        lift = Math.max(lift, 34 * near)
        far = Math.max(far, 1 + 0.1 * near)
      }
      if ((floor !== null) !== indoor) {
        indoor = floor !== null
        skyFrom = -Infinity
        castShadows()
      }
      if (floor !== null) v.set(roomX(floor) + Math.min(80, Math.max(-80, x - roomX(floor))), y * 0.4 + 26, Math.min(50, Math.max(-60, z)) - 66)
      else if (flat) {
        // 走上石階時鏡頭跟著升高；前排看得到河，中排看得到軌道與天際線
        const base = ground(x, z)
        const wide = Math.min(430, SEEN * zoom * camera.aspect * 0.42)
        v.set(Math.min(NEON.x1 - wide, Math.max(NEON.x0 + wide, x)), base + (y - base) * 0.5 + NEON_VIEW.lift + (NEON_VIEW.high - NEON_VIEW.lift) * (base / MID.y), Math.min(110, Math.max(BACK - 240, z)) - 85)
      }
      else v.set(Math.min(WORLD_W - half, Math.max(half, x)), y + lift, Math.min(EDGE.z1 - 90, Math.max(-520, z)) - 85)
      at.lerp(v, ease)
      zoom += (far - zoom) * ease
      // 霓虹街區只有遠方的城市罩著一層雨霧
      fog.near = flat ? 1700 : DIST * zoom * 0.95
      fog.far = flat ? 5200 : DIST * zoom * 1.85
      place()
    },
    project(x, y, z) {
      v.set(x, y, z).applyMatrix4(camera.matrixWorldInverse)
      const depth = -v.z
      v.applyMatrix4(camera.projectionMatrix)
      return { x: (v.x + 1) / 2, y: (1 - v.y) / 2, unit: 1 / (2 * depth * Math.tan((FOV / 2) * (Math.PI / 180))), front: depth > 60 }
    },
    eye: () => camera.position,
    center: () => ({ x: at.x, z: at.z, w: SEEN * zoom * camera.aspect }),
    card(w, h, foot, density, { ghost = false, shadow = true } = {}) {
      const c = document.createElement('canvas')
      c.width = w * density
      c.height = h * density
      const ctx = c.getContext('2d')!
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const map = new THREE.CanvasTexture(c)
      map.colorSpace = THREE.SRGBColorSpace
      map.magFilter = THREE.NearestFilter
      map.generateMipmaps = false
      map.minFilter = THREE.LinearFilter
      const geo = new THREE.PlaneGeometry(w, h).translate(0, foot - h / 2, 0).scale(1, STRETCH, 1)
      const mat = new THREE.MeshBasicMaterial({ map, alphaTest: 0.4, color: air.tint })
      const mesh = new THREE.Mesh(geo, mat)
      scene.add(mesh)
      cards.add(mesh)
      // 影子：腳邊一圈深色，加上往光的反方向拉長的剪影
      const flat = geo.clone()
      const pos = flat.getAttribute('position')
      for (let i = 0; i < pos.count; i++) {
        pos.setXYZ(i, pos.getX(i), 0, pos.getY(i) / STRETCH)
      }
      const dark = { transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }
      const cast = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map, color: '#120a28', opacity: air.cast.alpha, ...dark }))
      cast.matrixAutoUpdate = false
      cast.frustumCulled = false
      const spot = new THREE.Mesh(
        new THREE.PlaneGeometry(w * 0.52, w * 0.27).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: blob, color: '#1d1030', opacity: 0.75, ...dark }),
      )
      cast.renderOrder = spot.renderOrder = 2
      if (shadow) scene.add(cast, spot)
      // 走到房子或樹後面時，留一個淡淡的影子，看得到自己在哪
      let behind: THREE.Mesh | null = null
      if (ghost) {
        behind = new THREE.Mesh(
          geo,
          new THREE.MeshBasicMaterial({ map, alphaTest: 0.4, color: '#8f7cff', transparent: true, opacity: 0.62, depthFunc: THREE.GreaterDepth, depthWrite: false, fog: false }),
        )
        behind.renderOrder = 4
        mesh.add(behind)
      }
      const line = document.createElement('canvas')
      line.width = c.width
      line.height = c.height
      const pen = line.getContext('2d')!
      return {
        ctx,
        mesh,
        paint(draw, outline = true) {
          ctx.setTransform(density, 0, 0, density, 0, 0)
          ctx.clearRect(0, 0, w, h)
          ctx.translate(w / 2, foot)
          draw(ctx)
          map.needsUpdate = true
          if (!outline) return
          // 深色描邊，從背景裡跳出來
          pen.globalCompositeOperation = 'copy'
          pen.drawImage(c, 0, 0)
          pen.globalCompositeOperation = 'source-in'
          pen.fillStyle = '#2c1c33'
          pen.fillRect(0, 0, line.width, line.height)
          ctx.setTransform(1, 0, 0, 1, 0, 0)
          ctx.globalCompositeOperation = 'destination-over'
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) ctx.drawImage(line, dx * density, dy * density)
          ctx.globalCompositeOperation = 'source-over'
        },
        place(x, y, z, floor = y) {
          mesh.position.set(x, y, z)
          const high = Math.max(0, y - floor)
          // 照光的方向把剪影斜鋪在地上：每高 1 單位往東 q.x、往南 q.z
          const q = sky().cast
          cast.material.opacity = q.alpha
          cast.matrix.set(1, 0, q.x, x + high * q.x, 0, 1, 0, floor + 1.2, 0, 0, q.z, z + high * q.z, 0, 0, 0, 1)
          spot.position.set(x, floor + 1.5, z + 1)
          spot.scale.setScalar(1 / (1 + high / 90))
        },
        show(visible) {
          mesh.visible = cast.visible = spot.visible = visible
        },
        remove() {
          scene.remove(mesh, cast, spot)
          for (const m of [cast, spot]) {
            m.geometry.dispose()
            m.material.dispose()
          }
          cards.delete(mesh)
          geo.dispose()
          map.dispose()
          mat.dispose()
          ;(behind?.material as THREE.Material | undefined)?.dispose()
        },
      }
    },
    figure({ path, url, size, turn }) {
      let it: ReturnType<typeof createFigure> | null = null
      let gone = false
      let load = templates.get(path)
      if (!load) {
        load = Promise.all([import('./avatarModel'), fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))]).then(async ([make, data]) => ({ make, t: await make.loadModel(data) }))
        templates.set(path, load)
      }
      load.then(
        ({ make, t }) => {
          if (gone) return
          it = make.createFigure(t, size, turn)
          it.group.visible = false
          scene.add(it.group)
        },
        (e) => console.warn('角色模型讀不到', e),
      )
      return {
        ready: () => !!it,
        place: (x, y, z) => void it?.group.position.set(x, y, z),
        show: (visible) => {
          if (it) it.group.visible = visible
        },
        update(dt, busy, heading, oni) {
          it?.update(dt, busy, heading)
          it?.oni(oni)
        },
        remove() {
          gone = true
          it?.remove()
        },
      }
    },
    sky,
    star: (i, visible) => (starMeshes[i].visible = visible),
    snack: (i, visible) => (snackMeshes[i].visible = visible),
    giant(g) {
      if (roast.visible !== !!g) sun.shadow.needsUpdate = true
      roast.visible = !!g
      if (!g) return
      const now = time.value
      skin.color.copy(raw[0]).lerp(raw[1], g.progress)
      char.opacity = 0.15 + 0.75 * g.progress
      spit.position.y = GIANT_BAR + Math.sin(g.spin * Math.PI) * 9
      spit.rotation.x = (1 - g.spin) * Math.PI
      flames.forEach((f, i) => {
        f.visible = g.progress < 1
        f.scale.y = 0.8 + 0.4 * Math.sin(now * 9 + i * 1.7)
      })
    },
    stretch: () => 1 / Math.cos(pitch),
    setMap(next) {
      if (next === key) return
      key = next
      clearRoom()
      clearRoom = () => {}
      tearDown(world)
      scene.remove(...starMeshes, ...snackMeshes)
      town = build()
      starMeshes = putStars()
      snackMeshes = putSnacks()
      roast.position.set(maps[key].giant.x, 0, maps[key].giant.z)
      castShadows()
      skyFrom = -Infinity
      waiting = null
    },
    setBoards: (list) => town.setBoards(list),
    setNotices: (titles) => town.setNotices(titles),
    setRoom(view) {
      clearRoom()
      clearRoom = view ? town.room(view) : () => {}
    },
    decor(code, x, y, z) {
      const d = town.makeDecor(code)
      if (!d) return null
      d.group.position.set(x, y, z)
      // 稍微轉個角度，看得到側面
      d.group.rotation.y = code === 'arcade' ? -0.42 : code === 'cat' ? -0.22 : -0.12
      scene.add(d.group)
      sun.shadow.needsUpdate = true
      return d
    },
    resize(w, h) {
      size = { w, h }
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      apply()
    },
    render(now, dt, me) {
      watch(dt)
      if (now - skyFrom > SKY_GAP) {
        skyFrom = now
        paintSky(indoor ? INDOOR : (maps[key].sky ?? skyAt()))
      }
      const bang = town.move(calm ? 0 : now, calm ? 0 : Math.min(dt, 0.1), me, at)
      // 透視會讓畫面兩側的立牌往外倒，轉回來站直
      const tall = Math.cos(PITCH) / Math.cos(pitch)
      for (const m of cards) {
        m.rotation.z = Math.max(-0.5, Math.min(0.5, ((m.position.x - at.x) / (DIST * zoom)) * Math.sin(pitch)))
        m.scale.y = tall
      }
      time.value = calm ? 0 : now / 1000
      starMeshes.forEach((m, i) => {
        m.rotation.y = calm ? 0.3 : now / 700 + i
        m.position.y = maps[key].stars[i][1] + (calm ? 0 : Math.sin(now / 350 + i) * 4)
      })
      if (warm(now)) renderer.render(scene, camera)
      return bang === true
    },
    destroy() {
      for (const p of templates.values()) p.then(({ t }) => t.dispose(), () => {})
      tearDown(world)
      for (const t of Object.values(mats.map)) t.dispose()
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh || o instanceof THREE.Sprite || o instanceof THREE.Points)) return
        o.geometry.dispose()
        const m = o.material as THREE.MeshBasicMaterial
        m.map?.dispose()
        m.dispose()
      })
      sun.shadow.map?.dispose()
      renderer.dispose()
    },
  }
}
