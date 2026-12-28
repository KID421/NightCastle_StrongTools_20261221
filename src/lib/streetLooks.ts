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
