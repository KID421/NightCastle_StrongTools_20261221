import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

/** 夜幣商店賣的外觀：香腸人造型與街道裝飾的繪圖，以及誰裝備了什麼（0039） */

type Ctx = CanvasRenderingContext2D

export interface MemberLook {
  user_id: string
  name: string
  skin: string | null
  title: string | null
  decor: string | null
  decor_x: number | null
}

// ---------- 香腸人造型 ----------
interface Skin {
  base: string
  dark: string
  shine: string
  /** 畫在香腸後面 */
  back?: (ctx: Ctx, now: number) => void
  /** 畫在香腸上面（臉還沒畫） */
  front?: (ctx: Ctx, now: number) => void
  /** 不畫下面的結 */
  noKnot?: boolean
}

const classic: Skin = { base: '#d9603f', dark: '#a93a26', shine: 'rgba(242, 160, 124, 0.8)' }

const dots = (ctx: Ctx, color: string, size: number, list: number[][]) => {
  ctx.fillStyle = color
  for (const [x, y] of list) ctx.fillRect(x, y, size, size)
}

const sparkle = (ctx: Ctx, x: number, y: number, r: number) => {
  ctx.beginPath()
  ctx.moveTo(x, y - r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.quadraticCurveTo(x, y, x, y + r)
  ctx.quadraticCurveTo(x, y, x - r, y)
  ctx.quadraticCurveTo(x, y, x, y - r)
  ctx.fill()
}

const skins: Record<string, Skin> = {
  pepper: {
    base: '#96503a',
    dark: '#4a251b',
    shine: 'rgba(220, 160, 130, 0.6)',
    front: (ctx) => {
      dots(ctx, '#17100d', 2.2, [[-13, -50], [9, -53], [-14, -33], [12, -36], [-8, -24], [4, -25], [11, -20], [-13, -13], [-3, -14], [7, -10], [-7, -5], [1, -5]])
      dots(ctx, '#e9dccb', 1.4, [[-10, -54], [13, -28], [-3, -21], [10, -14], [-10, -9], [4, -18]])
    },
  },
  cheese: {
    base: '#d9603f',
    dark: '#a93a26',
    shine: 'rgba(242, 160, 124, 0.8)',
    front: (ctx, now) => {
      const drip = Math.sin(now / 600) * 2
      ctx.fillStyle = '#ffc93c'
      ctx.beginPath()
      ctx.moveTo(-18, -40)
      ctx.quadraticCurveTo(-20, -61, 0, -62)
      ctx.quadraticCurveTo(20, -61, 18, -40)
      ctx.lineTo(18, -18 + drip)
      ctx.quadraticCurveTo(14.5, -11 + drip, 11, -18 + drip)
      ctx.lineTo(10, -25)
      ctx.quadraticCurveTo(6, -20, 3, -25)
      ctx.lineTo(1, -14 - drip)
      ctx.quadraticCurveTo(-3, -7 - drip, -6, -14 - drip)
      ctx.lineTo(-8, -26)
      ctx.quadraticCurveTo(-12, -20, -13, -27)
      ctx.quadraticCurveTo(-16, -22, -18, -29)
      ctx.fill()
      ctx.fillStyle = '#fff0b8'
      ctx.beginPath()
      ctx.ellipse(-9, -56, 5, 1.8, -0.5, 0, 7)
      ctx.fill()
    },
  },
  octopus: {
    base: '#ee6f5f',
    dark: '#c23f3c',
    shine: 'rgba(255, 200, 185, 0.85)',
    noKnot: true,
    back: (ctx, now) => {
      ctx.strokeStyle = '#d9544a'
      ctx.lineWidth = 6.5
      ctx.lineCap = 'round'
      ctx.beginPath()
      for (let i = 0; i < 5; i++) {
        const x = -14 + i * 7
        const out = (i - 2) * 5
        ctx.moveTo(x, -8)
        ctx.quadraticCurveTo(x + out * 0.4, 6, x + out + Math.sin(now / 260 + i) * 2, 4 + (i % 2) * 3)
      }
      ctx.stroke()
    },
    front: (ctx) => {
      // 頭上綁毛巾
      ctx.fillStyle = '#fff'
      ctx.beginPath()
      ctx.roundRect(-17, -56, 34, 6, 3)
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(14, -54)
      ctx.lineTo(25, -60)
      ctx.lineTo(23, -52)
      ctx.lineTo(26, -47)
      ctx.fill()
      dots(ctx, '#4b7be0', 3, [[-11, -54.5], [-2, -54.5], [7, -54.5]])
    },
  },
  wrap: {
    base: '#d9603f',
    dark: '#a93a26',
    shine: 'rgba(242, 160, 124, 0.8)',
    noKnot: true,
    back: (ctx) => {
      ctx.fillStyle = '#d8cdb4'
      ctx.beginPath()
      ctx.roundRect(-25, -50, 50, 54, 22)
      ctx.fill()
      ctx.fillStyle = '#6fbf5c' // 酸菜與小黃瓜
      ctx.beginPath()
      for (const [x, y] of [[-19, -46], [19, -46], [-21, -37], [21, -37]]) {
        ctx.moveTo(x + 5, y)
        ctx.arc(x, y, 5, 0, 7)
      }
      ctx.fill()
    },
    front: (ctx) => {
      ctx.fillStyle = '#f3ead6'
      ctx.beginPath()
      ctx.moveTo(-25, -34)
      ctx.quadraticCurveTo(-8, -10, 25, -26)
      ctx.lineTo(25, -14)
      ctx.quadraticCurveTo(24, 4, 6, 4)
      ctx.lineTo(-6, 4)
      ctx.quadraticCurveTo(-25, 4, -25, -16)
      ctx.fill()
      ctx.strokeStyle = 'rgba(120, 95, 60, 0.4)'
      ctx.lineWidth = 1.2
      ctx.stroke()
      dots(ctx, '#b98a5a', 2, [[-18, -20], [-10, -10], [0, -13], [9, -5], [16, -16], [-15, -6], [3, -3]])
    },
  },
  neon: {
    base: '#b14cff',
    dark: '#5a1fb0',
    shine: 'rgba(255, 255, 255, 0.9)',
    back: (ctx, now) => {
      const hue = (now / 12) % 360
      for (const [w, a] of [[16, 0.12], [10, 0.22], [5, 0.5]]) {
        ctx.strokeStyle = `hsla(${hue}, 100%, 65%, ${a})`
        ctx.lineWidth = w
        ctx.beginPath()
        ctx.roundRect(-18, -59, 36, 60, 18)
        ctx.stroke()
      }
    },
    front: (ctx, now) => {
      const hue = (now / 12) % 360
      ctx.strokeStyle = `hsl(${hue}, 100%, 75%)`
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.roundRect(-17, -58, 34, 58, 17)
      ctx.moveTo(-9, -19)
      ctx.lineTo(-2, -12)
      ctx.lineTo(3, -20)
      ctx.lineTo(10, -11)
      ctx.stroke()
    },
  },
  gold: {
    base: '#ffd65a',
    dark: '#b57a12',
    shine: 'rgba(255, 255, 240, 0.95)',
    front: (ctx, now) => {
      ctx.fillStyle = '#fff'
      ;[[-14, -54], [15, -30], [-10, -14], [9, -6]].forEach(([x, y], i) =>
        sparkle(ctx, x, y, Math.max(0, Math.sin(now / 300 + i * 1.7)) * 6),
      )
      // 皇冠
      ctx.fillStyle = '#ffe48a'
      ctx.strokeStyle = '#9a6408'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.moveTo(-10, -56)
      ctx.lineTo(-12, -67)
      ctx.lineTo(-5, -61)
      ctx.lineTo(0, -70)
      ctx.lineTo(5, -61)
      ctx.lineTo(12, -67)
      ctx.lineTo(10, -56)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    },
  },
}

/** 臉的位置（相對於香腸底部） */
export const SAUSAGE_FACE = { y: -40, r: 12.5 }

/** 畫一隻香腸人（不含臉與腳），原點在香腸底部中央。arms＝手舉高多少 */
export function drawSausage(ctx: Ctx, code: string | null | undefined, now: number, arms: number) {
  const skin = (code && Object.hasOwn(skins, code) && skins[code]) || classic
  // 兩端打結
  ctx.fillStyle = skin.dark
  ctx.beginPath()
  for (const [ky, d] of skin.noKnot ? [[-59, -1]] : [[-59, -1], [0, 1]]) {
    ctx.moveTo(0, ky - d * 3)
    ctx.lineTo(-6, ky + d * 7)
    ctx.lineTo(0, ky + d * 4)
    ctx.lineTo(6, ky + d * 7)
  }
  ctx.fill()
  skin.back?.(ctx, now)
  // 手
  ctx.strokeStyle = skin.dark
  ctx.lineWidth = 5
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-14, -24)
  ctx.quadraticCurveTo(-22, -22, -23, -20 + arms)
  ctx.moveTo(14, -24)
  ctx.quadraticCurveTo(22, -22, 23, -20 + arms)
  ctx.stroke()
  // 香腸
  const fill = ctx.createLinearGradient(-17, 0, 17, 0)
  fill.addColorStop(0.35, skin.base)
  fill.addColorStop(1, skin.dark)
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.roundRect(-17, -58, 34, 58, 17)
  ctx.fill()
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)'
  ctx.lineWidth = 1.5
  ctx.stroke()
  // 烤痕與油亮反光
  ctx.strokeStyle = 'rgba(60, 15, 5, 0.45)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(-9, -17)
  ctx.lineTo(9, -23)
  ctx.moveTo(-9, -9)
  ctx.lineTo(9, -15)
  ctx.stroke()
  ctx.strokeStyle = skin.shine
  ctx.beginPath()
  ctx.moveTo(-12, -44)
  ctx.quadraticCurveTo(-13, -30, -12, -18)
  ctx.stroke()
  skin.front?.(ctx, now)
}

// ---------- 街道裝飾 ----------
const decors: Record<string, (ctx: Ctx, now: number) => void> = {
  lantern: (ctx, now) => {
    ctx.strokeStyle = '#5b4632'
    ctx.lineWidth = 4
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(-14, 0)
    ctx.lineTo(-14, -78)
    ctx.lineTo(8, -78)
    ctx.stroke()
    ctx.save()
    ctx.translate(6, -76)
    ctx.rotate(Math.sin(now / 900) * 0.08)
    ctx.fillStyle = 'rgba(255, 90, 60, 0.16)'
    ctx.beginPath()
    ctx.arc(0, 22, 30, 0, 7)
    ctx.fill()
    ctx.fillStyle = '#e23b2e'
    ctx.beginPath()
    ctx.ellipse(0, 22, 16, 14, 0, 0, 7)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255, 180, 120, 0.7)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.ellipse(0, 22, 8, 14, 0, 0, 7)
    ctx.stroke()
    ctx.fillStyle = '#f2c14e'
    ctx.fillRect(-7, 6, 14, 4)
    ctx.fillRect(-7, 34, 14, 4)
    ctx.fillRect(-1, 38, 2, 10)
    ctx.restore()
  },
  plant: (ctx, now) => {
    const sway = Math.sin(now / 1200) * 0.04
    ctx.strokeStyle = '#7a5a3a'
    ctx.lineWidth = 6
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(0, -20)
    ctx.lineTo(0, -48)
    ctx.stroke()
    for (let i = 0; i < 7; i++) {
      ctx.save()
      ctx.translate(0, -48)
      ctx.rotate(-1.5 + i * 0.5 + sway)
      ctx.fillStyle = i % 2 ? '#3fae6a' : '#2f8f55'
      ctx.beginPath()
      ctx.ellipse(0, -17, 5.5, 18, 0, 0, 7)
      ctx.fill()
      ctx.restore()
    }
    ctx.fillStyle = '#c8553d'
    ctx.beginPath()
    ctx.moveTo(-16, -22)
    ctx.lineTo(16, -22)
    ctx.lineTo(12, 0)
    ctx.lineTo(-12, 0)
    ctx.fill()
    ctx.fillStyle = '#f2c14e'
    ctx.fillRect(-14, -16, 28, 4)
  },
  cat: (ctx, now) => {
    ctx.fillStyle = '#f7f3ea'
    ctx.beginPath()
    ctx.ellipse(0, -20, 20, 20, 0, 0, 7)
    ctx.ellipse(0, -46, 18, 15, 0, 0, 7)
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(-17, -50)
    ctx.lineTo(-14, -67)
    ctx.lineTo(-4, -58)
    ctx.moveTo(17, -50)
    ctx.lineTo(14, -67)
    ctx.lineTo(4, -58)
    ctx.fill()
    // 招手
    ctx.save()
    ctx.translate(17, -34)
    ctx.rotate(0.25 + Math.sin(now / 280) * 0.3)
    ctx.beginPath()
    ctx.roundRect(-5, -28, 11, 32, 5.5)
    ctx.fill()
    ctx.restore()
    ctx.fillStyle = '#d8402f'
    ctx.fillRect(-14, -35, 28, 5)
    ctx.fillStyle = '#f2c14e'
    ctx.beginPath()
    ctx.arc(0, -30, 4, 0, 7)
    ctx.ellipse(-3, -15, 9, 12, 0, 0, 7)
    ctx.fill()
    ctx.strokeStyle = '#3a2a22'
    ctx.lineWidth = 1.8
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(-7, -47, 3, Math.PI, 0)
    ctx.moveTo(10, -47)
    ctx.arc(7, -47, 3, Math.PI, 0, false)
    ctx.moveTo(-3, -42)
    ctx.quadraticCurveTo(-1.5, -39, 0, -42)
    ctx.quadraticCurveTo(1.5, -39, 3, -42)
    ctx.stroke()
  },
  arcade: (ctx, now) => {
    ctx.fillStyle = '#4a3bc4'
    ctx.beginPath()
    ctx.roundRect(-22, -84, 44, 84, [7, 7, 2, 2])
    ctx.fill()
    ctx.fillStyle = '#ffd84d'
    ctx.fillRect(-18, -80, 36, 11)
    ctx.fillStyle = '#4a3bc4'
    for (let i = 0; i < 4; i++) ctx.fillRect(-13 + i * 7.5, -77, 4, 5)
    ctx.fillStyle = '#0b1020'
    ctx.fillRect(-17, -65, 34, 26)
    // 畫面：飛碟左右移動、子彈往上
    const t = Math.floor(now / 220)
    ctx.fillStyle = '#4fe0a0'
    ctx.fillRect(-12 + (t % 6) * 3, -61, 7, 4)
    ctx.fillStyle = '#ff6f91'
    ctx.fillRect(-1, -46 - (t % 4) * 3, 2, 4)
    ctx.fillStyle = '#fff'
    ctx.fillRect(-4, -43, 8, 2.5)
    ctx.fillStyle = '#30268c'
    ctx.fillRect(-24, -37, 48, 10)
    ctx.fillStyle = '#ff5c5c'
    ctx.beginPath()
    ctx.arc(-13, -38, 3.5, 0, 7)
    ctx.arc(8, -33, 2.6, 0, 7)
    ctx.arc(15, -33, 2.6, 0, 7)
    ctx.fill()
    ctx.fillStyle = '#221b66'
    ctx.fillRect(-9, -18, 18, 12)
  },
  statue: (ctx, now) => {
    ctx.fillStyle = '#5d6075'
    ctx.fillRect(-26, -8, 52, 8)
    ctx.fillStyle = '#74788f'
    ctx.fillRect(-20, -26, 40, 18)
    ctx.fillStyle = '#d8a64a'
    ctx.fillRect(-11, -21, 22, 8)
    ctx.save()
    ctx.translate(0, -28)
    ctx.rotate(-0.12)
    const g = ctx.createLinearGradient(-13, 0, 13, 0)
    g.addColorStop(0, '#c98d45')
    g.addColorStop(0.45, '#f0c583')
    g.addColorStop(1, '#7d4d1d')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.roundRect(-13, -50, 26, 50, 13)
    ctx.moveTo(0, -48)
    ctx.lineTo(-6, -57)
    ctx.lineTo(6, -57)
    ctx.fill()
    ctx.strokeStyle = '#8a5a25'
    ctx.lineWidth = 5
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(12, -26)
    ctx.lineTo(24, -42)
    ctx.moveTo(-12, -24)
    ctx.lineTo(-21, -14)
    ctx.stroke()
    ctx.fillStyle = '#4a2c10'
    ctx.fillRect(-7, -36, 3, 4)
    ctx.fillRect(4, -36, 3, 4)
    ctx.fillRect(-4, -28, 8, 2)
    ctx.restore()
    ctx.fillStyle = '#fff'
    sparkle(ctx, 9, -70, Math.max(0, Math.sin(now / 500)) * 6)
  },
}

/** 畫街道裝飾，原點在底部中央，大約 50 × 85 */
export function drawDecor(ctx: Ctx, code: string, now: number) {
  if (Object.hasOwn(decors, code)) decors[code](ctx, now)
}

// ---------- 資料 ----------
/** 所有人目前的外觀；尚未執行 0039 時是空的。沒登入的人不能讀，傳 false 就不查 */
export function useStreetLooks(enabled = true) {
  const [looks, setLooks] = useState<MemberLook[]>([])
  const reload = useCallback(async () => {
    const { data, error } = await supabase.rpc('street_looks')
    if (!error) setLooks((data as MemberLook[] | null) ?? [])
  }, [])
  useEffect(() => {
    if (enabled) void reload()
  }, [reload, enabled])
  return { looks, reload }
}
