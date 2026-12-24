import { drawSausage, SAUSAGE_FACE } from '../../lib/streetLooks'

/** 寵物的動作與繪圖：沿著畫面底部散步、睡覺、被抓起來、掉下來。和 React 無關，只透過 callback 通知 */

export const PET_W = 96
export const PET_H = 104
/** 香腸底部離畫布底部多遠（留給腳） */
const FOOT = 14
const SPEED = 42 // 每秒幾 px
const GRAVITY = 2200
const SLEEP_AFTER = 90_000
const FRAME = 1000 / 30

export type PetAct = 'pat' | 'feed' | 'dance'
const ACT_MS: Record<PetAct, number> = { pat: 1600, feed: 2200, dance: 3200 }

export interface PetEvents {
  onTap: () => void
  onGrab: () => void
  onLand: () => void
  onWake: () => void
}

export interface PetEngine {
  act: (a: PetAct) => void
  /** 停在原地（聊天視窗開著時） */
  setStill: (still: boolean) => void
  setThinking: (thinking: boolean) => void
  setTalking: (ms: number) => void
  setSkin: (code: string | null) => void
  asleep: () => boolean
  destroy: () => void
}

const clamp = (n: number, a: number, b: number) => Math.min(Math.max(n, a), Math.max(a, b))

export function startPet(root: HTMLElement, button: HTMLElement, canvas: HTMLCanvasElement, events: PetEvents): PetEngine {
  const ctx = canvas.getContext('2d')!
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = PET_W * dpr
  canvas.height = PET_H * dpr
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)')

  /** 能走的範圍：電腦版從側邊欄右邊開始，手機是整個寬度 */
  const range = () => {
    const bar = document.querySelector('.sidebar')?.getBoundingClientRect()
    const left = window.innerWidth > 860 && bar ? bar.right : 0
    return [left, document.documentElement.clientWidth - PET_W] as const
  }

  let x = range()[1] - 12
  let y = 0 // 離地高度
  let vx = 0
  let vy = 0
  let dir = 0 // -1、0、1
  let face = -1
  let nextMove = performance.now() + 4000
  let act: PetAct | null = null
  let actFrom = 0
  let still = false
  let thinking = false
  let talkUntil = 0
  let skin: string | null = null
  let sleeping = false
  let lastActive = performance.now()
  let drag: { id: number; sx: number; sy: number; ox: number; oy: number; moved: boolean; lx: number; ly: number; lt: number } | null = null
  let dropped = false

  const place = () => {
    const [l, r] = range()
    x = clamp(x, l, r)
    y = clamp(y, 0, window.innerHeight - PET_H)
    root.style.transform = `translate3d(${x.toFixed(1)}px, ${(-y).toFixed(1)}px, 0)`
    // 靠邊時對話泡泡往內移，才不會超出畫面
    const half = 110
    const mid = x + PET_W / 2
    root.style.setProperty('--shift', `${Math.round(clamp(mid, l + half, r + PET_W - half) - mid)}px`)
  }

  const wake = () => {
    lastActive = performance.now()
    if (!sleeping) return
    sleeping = false
    events.onWake()
  }

  // ---------- 拖曳與點擊 ----------
  const down = (e: PointerEvent) => {
    if (e.button !== 0 || drag) return
    button.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: x, oy: y, moved: false, lx: e.clientX, ly: e.clientY, lt: e.timeStamp }
  }
  const move = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return
    const dx = e.clientX - drag.sx
    const dy = e.clientY - drag.sy
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 6) return
      drag.moved = true
      dir = 0
      lastActive = performance.now()
      sleeping = false
      root.classList.add('held')
      events.onGrab()
    }
    const dt = Math.max(8, e.timeStamp - drag.lt) / 1000
    vx = vx * 0.6 + ((e.clientX - drag.lx) / dt) * 0.4
    vy = vy * 0.6 - ((e.clientY - drag.ly) / dt) * 0.4
    drag.lx = e.clientX
    drag.ly = e.clientY
    drag.lt = e.timeStamp
    x = drag.ox + dx
    y = drag.oy - dy
    place()
  }
  const up = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return
    const { moved, lt } = drag
    drag = null
    if (!moved) return // 沒有移動就是點擊，交給 click
    root.classList.remove('held')
    // 停住一下才放手就直接掉下來，不會飛出去
    if (e.timeStamp - lt > 80) vx = vy = 0
    vx = clamp(vx, -1200, 1200)
    vy = clamp(vy, -1200, 1200)
    dropped = true
    droppedAt = performance.now()
  }
  // 拖曳結束後瀏覽器還會送一次 click，要略過；鍵盤的 Enter 也會走到 click
  let droppedAt = -1000
  const click = () => {
    if (performance.now() - droppedAt < 60) return
    lastActive = performance.now()
    sleeping = false
    events.onTap()
  }

  // ---------- 更新 ----------
  const step = (now: number, dt: number) => {
    if (drag?.moved) return
    if (y > 0 || vy > 0) {
      vy -= GRAVITY * dt
      y += vy * dt
      x += vx * dt
      const [l, r] = range()
      if (x < l || x > r) vx *= -0.5
      if (y <= 0) {
        y = 0
        if (vy < -500) {
          vy *= -0.3
          vx *= 0.5
        } else {
          vy = vx = 0
        }
      }
      if (y === 0 && vy === 0 && dropped) {
        dropped = false
        nextMove = now + 3000
        events.onLand()
      }
      return
    }
    vx = vy = 0
    if (dropped) {
      dropped = false
      events.onLand()
    }
    if (act && now - actFrom > ACT_MS[act]) act = null
    if (still || act || calm.matches || sleeping) {
      dir = 0
      nextMove = Math.max(nextMove, now + 1500)
    } else if (now > nextMove) {
      dir = dir || Math.random() < 0.4 ? 0 : Math.random() < 0.5 ? -1 : 1
      if (dir) face = dir
      nextMove = now + (dir ? 1500 + Math.random() * 3500 : 4000 + Math.random() * 9000)
    }
    if (dir) {
      const [l, r] = range()
      x += dir * SPEED * dt
      if (x <= l || x >= r) face = dir = x <= l ? 1 : -1
    }
    if (!sleeping && !still && !act && now - lastActive > SLEEP_AFTER) sleeping = true
  }

  const drawFace = (now: number) => {
    const fx = face * 1.5
    const fy = SAUSAGE_FACE.y
    const blink = now % 4200 < 130
    const happy = act === 'pat' || act === 'dance'
    ctx.fillStyle = 'rgba(255, 130, 130, 0.55)'
    ctx.beginPath()
    ctx.ellipse(fx - 10, fy + 4, 3.2, 2, 0, 0, 7)
    ctx.ellipse(fx + 10, fy + 4, 3.2, 2, 0, 0, 7)
    ctx.fill()
    ctx.strokeStyle = ctx.fillStyle = '#2a120c'
    ctx.lineWidth = 2
    ctx.lineCap = 'round'
    for (const ex of [fx - 6, fx + 6]) {
      ctx.beginPath()
      if (sleeping || (blink && !happy && !drag?.moved)) {
        ctx.moveTo(ex - 2.8, fy)
        ctx.quadraticCurveTo(ex, fy + 2, ex + 2.8, fy)
        ctx.stroke()
      } else if (happy) {
        ctx.moveTo(ex - 3, fy + 1)
        ctx.quadraticCurveTo(ex, fy - 4, ex + 3, fy + 1)
        ctx.stroke()
      } else {
        const r = drag?.moved ? 3.6 : 3
        const look = thinking ? -1 : 0
        ctx.arc(ex, fy, r, 0, 7)
        ctx.fill()
        ctx.fillStyle = '#fff'
        ctx.beginPath()
        ctx.arc(ex + face, fy - 1 + look, 1.1, 0, 7)
        ctx.fill()
        ctx.fillStyle = '#2a120c'
      }
    }
    // 嘴巴：說話、吃東西、被抓起來時張開
    const chew = act === 'feed' && now - actFrom > 700
    const open = drag?.moved || y > 4 ? 3.4 : now < talkUntil || chew ? 1 + Math.abs(Math.sin(now / 90)) * 2.6 : 0
    ctx.beginPath()
    if (open) {
      ctx.ellipse(fx, fy + 7, 3, open, 0, 0, 7)
      ctx.fill()
    } else {
      ctx.lineWidth = 1.8
      ctx.moveTo(fx - 3.5, fy + 5.5)
      ctx.quadraticCurveTo(fx, fy + (sleeping ? 6 : 9), fx + 3.5, fy + 5.5)
      ctx.stroke()
    }
  }

  const draw = (now: number) => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, PET_W, PET_H)
    ctx.translate(PET_W / 2, PET_H - FOOT)
    const t = calm.matches ? 0 : now
    const air = y > 0 || !!drag?.moved
    if (!air) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
      ctx.beginPath()
      ctx.ellipse(0, 11, 20, 3, 0, 0, 7)
      ctx.fill()
    }
    const dance = act === 'dance' ? Math.sin((t - actFrom) / 110) : 0
    const hop = act === 'dance' ? Math.abs(Math.sin((t - actFrom) / 110)) * 7 : act === 'pat' ? Math.abs(Math.sin((t - actFrom) / 160)) * 3 : 0
    // 腳
    const swing = air ? Math.sin(t / 90) * 4 : dir ? Math.sin(x / 7) * 6 : 0
    ctx.strokeStyle = '#d9d6ee'
    ctx.lineWidth = 5
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(-6, -3 - hop)
    ctx.lineTo(-6 + swing, 8 - hop / 2)
    ctx.moveTo(6, -3 - hop)
    ctx.lineTo(6 - swing, 8 - hop / 2)
    ctx.stroke()

    ctx.save()
    ctx.translate(0, -hop)
    ctx.rotate(drag?.moved ? clamp(vx / 4000, -0.35, 0.35) : dir ? Math.sin(x / 7) * 0.06 + dir * 0.06 : dance * 0.22)
    const breath = Math.sin(t / (sleeping ? 900 : 500)) * (sleeping ? 0.025 : 0.012)
    ctx.scale(1 - breath, 1 + breath)
    const arms = air ? -16 : dance ? -8 + dance * 10 : dir ? -8 : thinking ? -14 : 5
    drawSausage(ctx, skin, t, arms)
    drawFace(now)
    ctx.restore()
    drawExtras(now)
  }

  const emoji = (text: string, ex: number, ey: number, size: number, alpha = 1) => {
    ctx.globalAlpha = clamp(alpha, 0, 1)
    ctx.font = `${size}px sans-serif`
    ctx.textAlign = 'center'
    ctx.fillStyle = '#eceaf6'
    ctx.fillText(text, ex, ey)
    ctx.globalAlpha = 1
  }

  const drawExtras = (now: number) => {
    const age = now - actFrom
    if (act === 'pat')
      for (let i = 0; i < 3; i++) {
        const p = (age / 1100 + i / 3) % 1
        emoji('❤️', -26 + i * 26, -44 - p * 34, 11 + i, (1 - p) * 1.4)
      }
    if (act === 'feed' && age < 1500) {
      // 飯糰從旁邊送到嘴邊，再一口一口變小
      const go = Math.min(1, age / 600)
      const eaten = clamp((age - 700) / 800, 0, 1)
      emoji('🍙', 36 - go * 24, -26 - go * 4, 20 * (1 - eaten * 0.8), eaten < 1 ? 1 : 0)
    }
    if (act === 'dance') {
      emoji('🎵', -34, -52 + Math.sin(age / 200) * 5, 13)
      emoji('🎶', 34, -60 + Math.cos(age / 200) * 5, 13)
    }
    if (sleeping)
      for (let i = 0; i < 3; i++) {
        const p = calm.matches ? i / 3 : (now / 2600 + i / 3) % 1
        emoji('z', 20 + p * 16, -56 - p * 26, 9 + p * 7, Math.sin(p * Math.PI))
      }
  }

  let raf = 0
  let last = 0
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    // 靜止時 30fps 就夠；掉落要順一點
    if (now - last < (y > 0 ? 0 : FRAME - 2)) return
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    const px = x
    const py = y
    step(now, dt)
    if (x !== px || y !== py) place()
    draw(now)
  }
  const visible = () => {
    cancelAnimationFrame(raf)
    if (document.visibilityState === 'visible') raf = requestAnimationFrame(loop)
  }

  button.addEventListener('pointerdown', down)
  button.addEventListener('pointermove', move)
  button.addEventListener('pointerup', up)
  button.addEventListener('pointercancel', up)
  button.addEventListener('click', click)
  window.addEventListener('resize', place)
  window.addEventListener('pointerdown', wake)
  window.addEventListener('keydown', wake)
  document.addEventListener('visibilitychange', visible)
  place()
  visible()

  return {
    act: (a) => {
      act = a
      actFrom = performance.now()
      lastActive = actFrom
      sleeping = false
    },
    setStill: (s) => {
      still = s
      lastActive = performance.now()
    },
    setThinking: (v) => {
      thinking = v
    },
    setTalking: (ms) => {
      talkUntil = performance.now() + ms
    },
    setSkin: (code) => {
      skin = code
    },
    asleep: () => sleeping,
    destroy: () => {
      cancelAnimationFrame(raf)
      button.removeEventListener('pointerdown', down)
      button.removeEventListener('pointermove', move)
      button.removeEventListener('pointerup', up)
      button.removeEventListener('pointercancel', up)
      button.removeEventListener('click', click)
      window.removeEventListener('resize', place)
      window.removeEventListener('pointerdown', wake)
      window.removeEventListener('keydown', wake)
      document.removeEventListener('visibilitychange', visible)
    },
  }
}
