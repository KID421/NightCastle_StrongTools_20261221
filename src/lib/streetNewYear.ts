/**
 * 街道的新年佈置：2027 煙火、立體的「2027」、小羊與金桔盆栽。過了元宵節自動收起來。
 * 煙火的動作全部在顯示卡上算，整片天空只畫兩次，手機也跑得順
 */
import * as THREE from 'three'
import { rng, type Kit } from './streetKit'

/** 2027 年的元宵節是 2/20，隔天零點（臺灣時間）收起來 */
const UNTIL = Date.UTC(2027, 1, 20, 16)
export const isNewYear = (now = Date.now()) => now < UNTIL

export interface Pet {
  id: string
  code: string
  label: string
  x: number
  z: number
}
const sheep = (id: string, label: string, x: number, z: number, code = 'sheep'): Pet => ({ id: `ny-${id}`, code, label, x, z })
const tree = (id: string, x: number, z: number): Pet => ({ id: `ny-${id}`, code: 'kumquat', label: '', x, z })
/** 站在街上、可以摸的小羊，以及大門旁的金桔 */
export const newYearPets: Record<'neon' | 'classic', Pet[]> = {
  neon: [
    tree('tree-a', 8160, -118), tree('tree-b', 8360, -118),
    sheep('mie', '咩咩', 8396, -46), sheep('mochi', '麻糬', 7984, -44), sheep('sesame', '芝麻', 8700, 0, 'sheep-dark'),
    sheep('tangyuan', '湯圓', 7560, 0), sheep('cotton', '棉花糖', 6160, 16), sheep('cake', '年糕', 10240, 20, 'sheep-dark'),
    sheep('cloud', '雲朵', 8090, -640), sheep('bean', '豆花', 9180, -720),
  ],
  classic: [
    sheep('mie', '咩咩', 456, -56), sheep('mochi', '麻糬', 790, 60), sheep('sesame', '芝麻', 1560, 40, 'sheep-dark'),
    sheep('tangyuan', '湯圓', 2360, 30), sheep('cake', '年糕', 3200, 40, 'sheep-dark'), sheep('cotton', '棉花糖', 4240, 50),
    tree('tree-a', 262, -92), tree('tree-b', 640, 70),
  ],
}

/** 霓虹街區裡排隊散步的羊：在哪一排來回、每隻差多遠 */
export const flock = { from: 7480, to: 9140, z: 74, speed: 46, gap: 58, codes: ['sheep', 'sheep', 'sheep-dark', 'sheep'] }

// ---------- 立體的 2027 ----------
const GLYPHS: Record<string, string[]> = {
  2: ['01110', '11011', '00011', '00110', '01100', '11000', '11111'],
  0: ['01110', '11011', '11011', '11011', '11011', '11011', '01110'],
  7: ['11111', '11011', '00011', '00110', '00110', '01100', '01100'],
}
/** 金色的像素字，原點在底部中央；s＝一格多大 */
export function goldYear(k: Kit, s: number) {
  const step = s * 6
  ;[...'2027'].forEach((d, n) => {
    const left = (n - 1.5) * step - s * 2.5
    GLYPHS[d].forEach((row, j) => {
      const y = (6 - j) * s
      for (const m of row.matchAll(/1+/g)) {
        const w = m[0].length * s
        const x = left + m.index * s + w / 2
        k.box('flat', x, y, -s * 0.35, w + 3, s + 3, s, '#b3202c')
        k.box('glow', x, y + 1.5, s * 0.3, w, s, s * 0.7, j < 3 ? '#ffe9a0' : '#ffc23e')
      }
    })
  })
  k.card('aura', 0, s * 3.5, s * 2, s * 30, '#ffae3a', 0, undefined, 0.3)
}

// ---------- 煙火 ----------
const BURSTS = 7
const TAIL = 4 // 每顆火花拖著幾個點
const RISE = 0.95 // 升空幾秒後炸開
const LIFE = 3.2
const SHAPE_LIFE = 7.4
const SHAPE_GAP = 10.5
const PALETTE = ['#ff5c9e', '#59e8ff', '#ffd45e', '#a98bff', '#7dffb0', '#ff8a4a']

/** 把圖案變成一群點：中心是 (0, 0)，寬是 1 */
function dots(count: number, r: () => number, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const c = canvas.getContext('2d', { willReadFrequently: true })!
  c.fillStyle = c.strokeStyle = '#fff'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.lineCap = c.lineJoin = 'round'
  draw(c)
  const { data } = c.getImageData(0, 0, w, h)
  const on: number[] = []
  for (let i = 0; i < w * h; i++) if (data[i * 4 + 3] > 128) on.push(i)
  // 平均分布在圖案上，再稍微晃開，看起來像火花
  return Array.from({ length: count }, (_, i) => {
    const p = on[Math.floor(((i * 0.618034) % 1) * on.length)]
    return [((p % w) + r() - w / 2) / w, (h / 2 - Math.floor(p / w) - r()) / w]
  }).flat()
}
const shapes: { wide: number; draw: [number, number, (c: CanvasRenderingContext2D) => void] }[] = [
  {
    wide: 600,
    draw: [300, 116, (c) => {
      c.font = '900 126px "Arial Black", Arial, sans-serif'
      c.fillText('2027', 150, 64, 290)
    }],
  },
  {
    // 羊：捲捲的毛、臉、耳朵與四隻腳
    wide: 340,
    draw: [200, 160, (c) => {
      c.lineWidth = 7
      c.beginPath()
      const bumps = 11
      for (let i = 0; i < bumps; i++) {
        const a = (i / bumps) * Math.PI * 2
        const [x, y] = [88 + Math.cos(a) * 52, 78 + Math.sin(a) * 34]
        c.moveTo(x + Math.cos(a - 1.5) * 19, y + Math.sin(a - 1.5) * 19)
        c.arc(x, y, 19, a - 1.5, a + 1.5)
      }
      c.stroke()
      for (const x of [56, 76, 104, 124]) {
        c.moveTo(x, 130)
        c.lineTo(x, 150)
      }
      c.stroke()
      c.globalCompositeOperation = 'destination-out'
      c.beginPath()
      c.ellipse(152, 66, 32, 30, 0, 0, 7)
      c.fill()
      c.globalCompositeOperation = 'source-over'
      c.beginPath()
      c.ellipse(152, 66, 25, 24, 0, 0, 7)
      c.stroke()
      c.beginPath()
      c.ellipse(185, 54, 11, 5, 0.5, 0, 7)
      c.ellipse(119, 54, 11, 5, -0.5, 0, 7)
      c.fill()
      for (const x of [144, 162]) {
        c.beginPath()
        c.arc(x, 64, 4, 0, 7)
        c.fill()
      }
    }],
  },
  {
    wide: 660,
    draw: [400, 104, (c) => {
      c.font = '900 92px "Noto Sans TC", "Microsoft JhengHei", sans-serif'
      c.fillText('新年快樂', 200, 54, 390)
    }],
  },
]

export interface Fireworks {
  /** eye＝鏡頭看著的位置；回傳這一格有沒有大煙火炸開 */
  move: (now: number, eye: THREE.Vector3) => boolean
}

/**
 * 煙火放在街道後方的半空中，跟著鏡頭走到哪裡放到哪裡。
 * camera 是鏡頭在注視點上方、後方多遠，用來算出畫面上緣在哪裡；far 是最遠放到哪裡，圖案的底部不低於 floor
 */
export function fireworks(scene: THREE.Object3D, camera: { up: number; back: number }, far: number, floor: number, phone: boolean): Fireworks {
  const r = rng(2027)
  const points = (count: number, more: Record<string, [number, number[]]>, uniforms: Record<string, THREE.IUniform>, vertexShader: string) => {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3))
    for (const [name, [size, list]] of Object.entries(more)) geo.setAttribute(name, new THREE.Float32BufferAttribute(list, size))
    const m = new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...uniforms, uScale: { value: 1 } },
      vertexShader: `uniform float uScale; varying vec4 vColor;
        void put(vec3 p, float size) { vec4 q = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * q; gl_PointSize = max(1.5, size * uScale / -q.z); }
        ${vertexShader}`,
      fragmentShader: `varying vec4 vColor;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          if (d > 1.0) discard;
          gl_FragColor = vec4(mix(vColor.rgb, vec3(1.0), 0.55 * smoothstep(0.55, 0.0, d)), vColor.a * smoothstep(1.0, 0.45, d));
        }`,
    }))
    m.frustumCulled = false
    m.renderOrder = 7
    // 點的大小跟著畫面解析度
    const size = new THREE.Vector2()
    m.onBeforeRender = (renderer, _s, cam) => {
      m.material.uniforms.uScale.value = (renderer.getDrawingBufferSize(size).y / 2) * cam.projectionMatrix.elements[5]
    }
    scene.add(m)
    return m
  }

  // 一般的煙火：圓球、圓環與垂柳
  const sparks = phone ? 56 : 96
  const dir: number[] = []
  const info: number[] = []
  for (let b = 0; b < BURSTS; b++)
    for (let i = 0; i < sparks; i++) {
      const up = 1 - ((i + 0.5) / sparks) * 2
      const a = i * 2.39996
      const ring = Math.sqrt(1 - up * up)
      // 每三發有一發是圓環
      const d = b % 3 === 1 && i % 3 ? [Math.cos(a) * 1.05, Math.sin(a) * 0.5, Math.sin(a) * 0.5] : [Math.cos(a) * ring, up, Math.sin(a) * ring]
      const reach = 0.86 + r() * 0.2
      const seed = r()
      for (let t = 0; t < TAIL; t++) {
        dir.push(d[0] * reach, d[1] * reach, d[2] * reach)
        info.push(b, t, seed)
      }
    }
  const at = Array.from({ length: BURSTS }, () => new THREE.Vector4(0, 0, 0, -1)) // w＝放了幾秒
  const tone = Array.from({ length: BURSTS }, () => new THREE.Vector4(1, 1, 1, 80)) // w＝半徑
  points(BURSTS * sparks * TAIL, { dir: [3, dir], info: [3, info] }, { uAt: { value: at }, uTone: { value: tone } }, `
    uniform vec4 uAt[${BURSTS}]; uniform vec4 uTone[${BURSTS}]; attribute vec3 dir; attribute vec3 info;
    void main() {
      int b = int(info.x + 0.5);
      vec4 a = uAt[b]; vec4 c = uTone[b];
      float lag = info.y / ${TAIL}.0;
      float willow = step(1.5, mod(info.x, 3.0));
      vec3 p = a.xyz; float alpha = 0.0; float size = 5.0;
      if (a.w < 0.0 || a.w > ${LIFE.toFixed(1)}) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); gl_PointSize = 0.0; vColor = vec4(0.0); return; }
      if (a.w < ${RISE}) {
        // 升空：一條往上竄的光
        float t = max(0.0, a.w - lag * 0.07 - info.z * 0.14) / ${RISE};
        p += vec3(sin(t * 9.0 + info.z * 6.0) * 2.0, -230.0 * (1.0 - t) * (1.0 - t), 0.0);
        alpha = info.z < 0.25 ? 0.8 * smoothstep(0.0, 0.15, t) : 0.0;
        size = 5.0;
      } else {
        float e = max(0.0, a.w - ${RISE} - lag * (0.16 + 0.14 * willow));
        p += dir * c.w * (1.0 - exp(-3.0 * e));
        p.y -= (16.0 + 14.0 * willow) * e * e;
        float end = smoothstep(${(LIFE - RISE).toFixed(2)}, 0.9, a.w - ${RISE});
        float blink = mix(1.0, step(0.35, fract(a.w * 7.0 + info.z * 9.0)), smoothstep(1.1, 1.7, e));
        alpha = end * blink * (1.0 - lag * 0.75);
        size = (11.0 - lag * 6.0) * (0.75 + 0.5 * info.z);
      }
      vColor = vec4(mix(c.rgb, vec3(1.0, 0.82, 0.4), max(willow, step(0.8, info.z)) * 0.8), alpha);
      put(p, size);
    }`)

  // 排成圖案的煙火：2027、小羊、新年快樂
  const grains = phone ? 900 : 1500
  const r2 = rng(88)
  const shown = points(
    grains,
    {
      ...Object.fromEntries(shapes.map((s, i) => [`to${i}`, [2, dots(grains, r2, ...s.draw)] as [number, number[]]])),
      seed: [2, Array.from({ length: grains * 2 }, () => r2())],
    },
    { uAt: { value: new THREE.Vector4(0, 0, 0, -1) }, uWide: { value: 1 }, uPick: { value: new THREE.Vector3(1, 0, 0) } },
    `uniform vec4 uAt; uniform float uWide; uniform vec3 uPick; attribute vec2 to0; attribute vec2 to1; attribute vec2 to2; attribute vec2 seed;
    void main() {
      if (uAt.w < 0.0 || uAt.w > ${SHAPE_LIFE}) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); gl_PointSize = 0.0; vColor = vec4(0.0); return; }
      vec2 to = (to0 * uPick.x + to1 * uPick.y + to2 * uPick.z) * uWide;
      vec3 p = uAt.xyz; float alpha; float size = 6.5;
      if (uAt.w < ${RISE}) {
        float t = max(0.0, uAt.w - seed.x * 0.16) / ${RISE};
        p += vec3((seed.y - 0.5) * 4.0, -250.0 * (1.0 - t) * (1.0 - t), 0.0);
        alpha = seed.y < 0.12 ? 0.9 : 0.0;
      } else {
        float e = uAt.w - ${RISE};
        float open = 1.0 - exp(-4.5 * e);
        float fall = max(0.0, e - 4.2 - seed.x * 0.8);
        p += vec3(to * open, 0.0);
        p.xy += vec2((seed.y - 0.5) * 16.0 * fall, -30.0 * fall * fall);
        alpha = (1.0 - smoothstep(0.0, 1.3, fall)) * (0.72 + 0.28 * sin(uAt.w * 9.0 + seed.x * 40.0));
        size = 7.5 + 3.5 * seed.y + 7.0 * exp(-5.0 * e);
      }
      // 由左到右的漸層：金、粉紅、青
      float u = to.x / uWide + 0.5;
      vec3 color = mix(mix(vec3(1.0, 0.74, 0.22), vec3(1.0, 0.36, 0.62), smoothstep(0.1, 0.55, u)), vec3(0.3, 0.88, 1.0), smoothstep(0.5, 0.95, u));
      vColor = vec4(color, alpha);
      put(p, size);
    }`,
  ).material.uniforms as Record<'uAt' | 'uWide' | 'uPick', THREE.IUniform>

  // 圖案後面先暗下來，才不會和店面的燈混在一起
  const dim = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uDark: { value: 0 } },
    vertexShader: 'varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float uDark; varying vec2 vAt;
      void main() { gl_FragColor = vec4(0.028, 0.02, 0.1, uDark * smoothstep(1.0, 0.45, length(vAt * vAt))); }`,
  }))
  dim.renderOrder = 6
  dim.visible = false
  scene.add(dim)
  /** 圖案放了幾秒 */
  const stage = (age: number) => {
    const { uAt, uWide, uPick } = shown
    uAt.value.w = age
    dim.position.set(uAt.value.x, uAt.value.y, uAt.value.z - 30)
    dim.scale.set(uWide.value * 1.42, uWide.value * (uPick.value.y ? 1.25 : 0.78), 1)
    const e = age - RISE
    dim.material.uniforms.uDark.value = 0.8 * THREE.MathUtils.smoothstep(e, -0.2, 0.5) * (1 - THREE.MathUtils.smoothstep(e, 4.6, 6))
    dim.visible = dim.material.uniforms.uDark.value > 0
  }

  /** 煙火離鏡頭多遠，以在前排時為 1；站在中排時比較近，跟著縮小才不會超出畫面 */
  const near = (eye: THREE.Vector3) => (eye.z + camera.back - Math.max(far, eye.z - 550)) / (camera.back + 550)
  /** 畫面上緣往下 down（弧度）的地方，離中心 x 多遠 */
  const put = (v: THREE.Vector4, eye: THREE.Vector3, x: number, down: number, low = -Infinity) => {
    const z = Math.max(far, eye.z - 550)
    const gap = eye.z + camera.back - z
    v.set(eye.x + x * near(eye), Math.max(low, eye.y + camera.up - Math.tan(down) * gap), z, v.w)
  }
  const color = new THREE.Color()
  const begun = at.map((_, i) => -i * 0.9 - 9) // 每一發什麼時候放的（秒）
  let shape = -1
  let shapeAt = -Infinity
  let loud = false
  let side = 1 // 圖案在鏡頭的右邊或左邊
  return {
    move(now, eye) {
      const t = now / 1000
      if (!now) {
        // 減少動態效果：停在炸開的樣子
        put(shown.uAt.value, eye, 440, 0.168)
        shown.uWide.value = shapes[0].wide
        stage(RISE + 2)
        return false
      }
      at.forEach((v, i) => {
        if (t - begun[i] > LIFE + 0.6 + ((i * 0.37) % 1) * 2.2) {
          begun[i] = t
          // 大多放在圖案的另一邊，不要疊在字上
          put(v, eye, side * (Math.random() * 1150 - 950), 0.07 + Math.random() * 0.11)
          color.set(PALETTE[(Math.random() * PALETTE.length) | 0])
          tone[i].set(color.r, color.g, color.b, (100 + Math.random() * 80) * near(eye))
        }
        v.w = t - begun[i]
      })
      if (t - shapeAt > SHAPE_GAP) {
        shapeAt = t
        shape = (shape + 1) % 4
        // 2027 出現得最多：2027、羊、2027、新年快樂
        const pick = [0, 1, 0, 2][shape]
        shown.uPick.value.set(+(pick === 0), +(pick === 1), +(pick === 2))
        const wide = (shown.uWide.value = shapes[pick].wide * near(eye))
        side = shape % 2 ? -1 : 1
        // 左右輪流，不要擋在大門正上方
        put(shown.uAt.value, eye, side * 440, 0.168, floor + wide * shapes[pick].draw[1] / shapes[pick].draw[0] / 2)
        loud = true
      }
      stage(t - shapeAt)
      if (!loud || t - shapeAt < RISE) return false
      loud = false
      return true
    },
  }
}
