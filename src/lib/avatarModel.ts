import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { AVATAR_H } from './streetAvatars'

/** 成員上傳的 GLB 模型：讀取、縮放到角色大小、播放動作。用到時才載入這個檔案 */

export interface Template {
  scene: THREE.Object3D
  clips: THREE.AnimationClip[]
  triangles: number
  dispose: () => void
}

export async function loadModel(data: ArrayBuffer): Promise<Template> {
  const manager = new THREE.LoadingManager()
  // 模型裡的圖片要包在檔案內；不准連到外面的網站，免得看到角色的人被追蹤
  manager.setURLModifier((url) => (/^(blob|data):/.test(url) ? url : 'data:,'))
  const gltf = await new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).parseAsync(data, '')
  const root = gltf.scene
  let triangles = 0
  const extra: THREE.Object3D[] = []
  root.traverse((o) => {
    // 模型帶來的燈光與鏡頭會影響整條街
    if (o instanceof THREE.Light || o instanceof THREE.Camera) extra.push(o)
    if (!(o instanceof THREE.Mesh)) return
    const g = o.geometry as THREE.BufferGeometry
    triangles += (g.index?.count ?? g.getAttribute('position').count) / 3
    o.castShadow = true
    o.receiveShadow = false
    // 有動作的模型會離開原本的範圍，不要被誤判成在畫面外
    o.frustumCulled = false
    for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) {
      // 街上沒有環境反射，金屬會變成全黑
      if ('metalness' in m) m.metalness = 0
    }
  })
  extra.forEach((o) => o.removeFromParent())
  root.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(root, true)
  const size = box.getSize(new THREE.Vector3())
  if (!triangles || !(size.y > 0) || !Number.isFinite(size.length())) throw new Error('這個檔案裡沒有看得到的模型')
  // 腳底放在原點，高度變成 1；太寬的以寬度為準
  const s = 1 / Math.max(size.y, size.x / 1.5, size.z / 1.5)
  const holder = new THREE.Group()
  root.position.sub(new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2))
  holder.add(root)
  holder.scale.setScalar(s)
  const scene = new THREE.Group()
  scene.add(holder)
  return {
    scene,
    clips: gltf.animations,
    triangles: Math.round(triangles),
    dispose() {
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return
        o.geometry.dispose()
        for (const m of [o.material].flat() as THREE.Material[]) {
          for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose()
          m.dispose()
        }
      })
    },
  }
}

/** 站在街上的一個模型 */
export function createFigure(t: Template, size: number, turn: number) {
  const group = new THREE.Group()
  const body = clone(t.scene)
  body.scale.multiplyScalar(AVATAR_H * size)
  body.rotation.y = (turn * Math.PI) / 180
  const lean = new THREE.Group()
  lean.add(body)
  group.add(lean)

  const mixer = t.clips.length ? new THREE.AnimationMixer(body) : null
  const find = (re: RegExp) => t.clips.find((c) => re.test(c.name))
  const walk = find(/walk|run|jog|move/i)
  const idle = find(/idle|stand|breath/i) ?? t.clips.find((c) => c !== walk)
  const acts = { walk: mixer && walk && mixer.clipAction(walk), idle: mixer && idle && mixer.clipAction(idle) }
  let playing: THREE.AnimationAction | null | undefined = null
  let horns: THREE.Group | null = null
  let heading = 0
  let step = 0

  return {
    group,
    /** to＝面向哪裡（弧度，0 是朝鏡頭）；busy＝正在走 */
    update(dt: number, busy: boolean, to: number) {
      const gap = Math.atan2(Math.sin(to - heading), Math.cos(to - heading))
      heading += gap * Math.min(1, dt * 12)
      group.rotation.y = heading
      const next = (busy && acts.walk) || acts.idle
      if (next !== playing) {
        playing?.fadeOut(0.2)
        next?.reset().fadeIn(0.2).play()
        playing = next
      }
      mixer?.update(dt)
      // 沒有走路動作的模型，自己蹦蹦跳跳
      const hop = busy && !acts.walk
      step = hop ? step + dt * 11 : 0
      lean.position.y = Math.abs(Math.sin(step)) * 5
      lean.rotation.z = Math.sin(step) * 0.09
    },
    /** 鬼抓人的鬼：頭上長角 */
    oni(on: boolean) {
      if (on && !horns) {
        horns = new THREE.Group()
        const mat = new THREE.MeshBasicMaterial({ color: '#ff4a3a' })
        for (const s of [-1, 1]) {
          const h = new THREE.Mesh(new THREE.ConeGeometry(5, 18, 8), mat)
          h.position.set(s * 9, AVATAR_H * size + 6, 0)
          h.rotation.z = -s * 0.35
          horns.add(h)
        }
        group.add(horns)
      }
      if (horns) horns.visible = on
    },
    remove() {
      mixer?.stopAllAction()
      group.removeFromParent()
    },
  }
}

/** 上傳視窗裡的預覽 */
export function createPreview(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight('#ffeccb', '#7d8272', 1.8))
  const sun = new THREE.DirectionalLight('#ffe2b8', 3.4)
  sun.position.set(-3, 5, 4)
  scene.add(sun)
  const camera = new THREE.PerspectiveCamera(30, canvas.clientWidth / canvas.clientHeight, 1, 2000)
  camera.position.set(0, 115, 255)
  camera.lookAt(0, 48, 0)
  let figure: ReturnType<typeof createFigure> | null = null
  let raf = 0
  let last = performance.now()
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    figure?.update(Math.min((now - last) / 1000, 0.1), now % 5000 > 2500, 0)
    last = now
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(frame)
  return {
    show(t: Template | null, size: number, turn: number) {
      figure?.remove()
      figure = t && createFigure(t, size, turn)
      if (figure) scene.add(figure.group)
    },
    destroy() {
      cancelAnimationFrame(raf)
      figure?.remove()
      renderer.dispose()
    },
  }
}
