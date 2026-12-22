import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'

/** 夜城街道的限時活動（0040）：資料、回報，以及活動專用的繪圖 */
export type Costume = 'none' | 'party' | 'santa' | 'sausage'
export const costumes: Record<Costume, string> = {
  none: '不變裝',
  party: '🎉 派對帽',
  santa: '🎅 聖誕帽',
  sausage: '🌭 全街香腸人',
}

export interface LiveEvent {
  id: string
  name: string
  costume: Costume
  /** 巨大香腸要翻幾下，0＝這場沒有 */
  goal: number
  total: number
  mine: number
  /** 結束時間（performance.now() 的時間軸，不受電腦時鐘不準影響） */
  until: number
}
export interface NextEvent {
  name: string
  starts_at: string
}

export const GIANT_X = 3745
/** 每人每秒最多翻 2 下，和資料庫的上限一致 */
export const TURN_GAP = 500

const POLL = 30_000
const POLL_ROAST = 10_000 // 烤香腸時更新得快一點，才看得到大家的進度
const REPORT = 5_000

/** 進行中的活動。翻面次數每 5 秒回報一次，不用 Realtime 廣播，避免超過免費方案的訊息量 */
export function useStreetEvent() {
  const [live, setLive] = useState<LiveEvent | null>(null)
  const [next, setNext] = useState<NextEvent | null>(null)
  const turns = useRef(0)
  const report = useRef<() => void>(() => {})

  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout> | undefined
    let current: LiveEvent | null = null
    let busy = false

    const plan = (ms: number) => {
      clearTimeout(timer)
      if (alive) timer = setTimeout(() => void sync(), ms)
    }
    const sync = async () => {
      if (busy) return
      if (document.hidden && !turns.current) return plan(POLL)
      busy = true
      const sent = turns.current
      turns.current = 0
      const { data, error } = await supabase.rpc('street_event_sync', { p_event: current?.id ?? null, p_turns: sent })
      busy = false
      if (error) {
        turns.current += sent
        // 還沒執行 0040 就不用一直問
        if (error.code === 'PGRST202') return
        return plan(POLL)
      }
      if (!alive) return
      const r = data as {
        live: (Omit<LiveEvent, 'until'> & { left_ms: number }) | null
        next: (NextEvent & { wait_ms: number }) | null
      }
      if (r.live?.id !== current?.id) turns.current = 0
      current = r.live && { ...r.live, until: performance.now() + r.live.left_ms }
      setLive(current)
      setNext(r.next)
      const roasting = current && current.total < current.goal
      // 活動開始或結束的那一刻就更新，不等下一輪
      const edge = Math.min(r.live?.left_ms ?? Infinity, r.next?.wait_ms ?? Infinity) + 500
      plan(turns.current ? REPORT : Math.min(roasting ? POLL_ROAST : POLL, edge))
    }
    report.current = () => plan(REPORT)
    void sync()
    return () => {
      // 離開前把還沒回報的翻面送出去
      if (turns.current && current)
        void supabase.rpc('street_event_sync', { p_event: current.id, p_turns: turns.current }).then(() => {})
      turns.current = 0
      alive = false
      clearTimeout(timer)
    }
  }, [])

  const roast = useCallback(() => {
    turns.current += 1
    if (turns.current === 1) report.current()
    // 先加在畫面上，回報後以資料庫的數字為準
    setLive((e) => e && { ...e, total: Math.min(e.total + 1, e.goal), mine: e.mine + 1 })
  }, [])

  return { live, next, roast }
}

// ---------- 繪圖 ----------
const FONT = '"Noto Sans TC", "Microsoft JhengHei", sans-serif'

/** 活動帽子，戴在頭像上。(x, y) 是頭像中心，r 是半徑 */
export function drawHat(ctx: CanvasRenderingContext2D, costume: Costume, x: number, y: number, r: number, face: number) {
  if (costume !== 'party' && costume !== 'santa') return
  ctx.save()
  ctx.translate(x, y - r * 0.72)
  ctx.scale((face * r) / 16, r / 16)
  ctx.rotate(-0.12)
  if (costume === 'party') {
    ctx.fillStyle = '#ff5c8a'
    ctx.beginPath()
    ctx.moveTo(-10, 0)
    ctx.lineTo(0, -21)
    ctx.lineTo(10, 0)
    ctx.fill()
    ctx.strokeStyle = '#ffd84d'
    ctx.lineWidth = 2.5
    ctx.beginPath()
    ctx.moveTo(-7.5, -5)
    ctx.lineTo(5.5, -9)
    ctx.moveTo(-4, -12)
    ctx.lineTo(2.5, -15)
    ctx.stroke()
    ctx.fillStyle = '#ffd84d'
    ctx.beginPath()
    ctx.arc(0, -21, 3.5, 0, 7)
    ctx.fill()
  } else {
    ctx.fillStyle = '#e23b3b'
    ctx.beginPath()
    ctx.moveTo(-13, 0)
    ctx.quadraticCurveTo(-8, -21, 5, -19)
    ctx.quadraticCurveTo(-14 + 2, -19, -19, -6)
    ctx.lineTo(-13, 0)
    ctx.moveTo(-13, 0)
    ctx.quadraticCurveTo(-6, -22, 4, -18)
    ctx.quadraticCurveTo(12, -12, 13, 0)
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.beginPath()
    ctx.arc(-19, -4, 4, 0, 7)
    ctx.fill()
    ctx.beginPath()
    ctx.roundRect(-15, -3, 30, 6, 3)
    ctx.fill()
  }
  ctx.restore()
}

/** 活動氣氛：派對是彩帶、聖誕是下雪 */
export function drawMood(ctx: CanvasRenderingContext2D, costume: Costume, now: number, w: number, h: number) {
  if (costume !== 'party' && costume !== 'santa') return
  const snow = costume === 'santa'
  const colors = ['#ffd84d', '#ff5c8a', '#5fb8ff', '#4fe0a0', '#8b7bff']
  ctx.save()
  for (let i = 0; i < 36; i++) {
    const y = ((now / 1000) * (snow ? 18 + (i % 5) * 5 : 34 + (i % 5) * 9) + i * 53) % h
    const x = (((i * 0.618) % 1) * w + Math.sin(now / 900 + i) * 12 + w) % w
    ctx.globalAlpha = snow ? 0.7 : 0.85
    if (snow) {
      ctx.fillStyle = '#fff'
      ctx.beginPath()
      ctx.arc(x, y, 1.2 + (i % 3) * 0.7, 0, 7)
      ctx.fill()
    } else {
      ctx.fillStyle = colors[i % colors.length]
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(now / 400 + i)
      ctx.fillRect(-3, -1.5, 6, 3)
      ctx.restore()
    }
  }
  ctx.restore()
}

function outlined(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, width = 4) {
  ctx.lineJoin = 'round'
  ctx.lineWidth = width
  ctx.strokeStyle = 'rgba(11, 12, 19, 0.85)'
  ctx.fillStyle = color
  ctx.strokeText(text, x, y)
  ctx.fillText(text, x, y)
}

/** 生的粉紅色慢慢烤成焦褐色 */
function roastColor(p: number, from: number[], to: number[]) {
  return `rgb(${from.map((a, i) => Math.round(a + (to[i] - a) * p)).join(', ')})`
}

/** 巨大香腸烤架。x 是畫面座標，turnedAt 是自己最後一次翻面的時間 */
export function drawGiant(ctx: CanvasRenderingContext2D, e: LiveEvent, x: number, ground: number, now: number, turnedAt: number) {
  const p = Math.min(1, e.total / e.goal)
  const done = p >= 1
  const spin = Math.max(0, 1 - (now - turnedAt) / 260)
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  // 火
  if (!done)
    for (let i = 0; i < 7; i++) {
      const h = 15 + 7 * Math.sin(now / 110 + i * 1.7)
      const fx = x - 54 + i * 18
      ctx.fillStyle = i % 2 ? '#ff7a30' : '#ffb03c'
      ctx.beginPath()
      ctx.moveTo(fx - 8, ground)
      ctx.quadraticCurveTo(fx - 4, ground - h * 0.6, fx, ground - h)
      ctx.quadraticCurveTo(fx + 4, ground - h * 0.6, fx + 8, ground)
      ctx.fill()
    }
  // 支架與鐵叉
  ctx.strokeStyle = '#6a6785'
  ctx.lineWidth = 5
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (const d of [-1, 1]) {
    ctx.moveTo(x + d * 92, ground)
    ctx.lineTo(x + d * 88, ground - 58)
  }
  ctx.moveTo(x - 98, ground - 58)
  ctx.lineTo(x + 98, ground - 58)
  ctx.stroke()
  // 香腸本體，翻面時跳一下
  ctx.translate(x, ground - 58 - spin * 5)
  ctx.scale(1, 1 - spin * 0.25)
  ctx.fillStyle = roastColor(p, [214, 140, 130], [122, 40, 24])
  ctx.beginPath()
  for (const d of [-1, 1]) {
    ctx.moveTo(d * 70, 0)
    ctx.lineTo(d * 86, -11)
    ctx.lineTo(d * 86, 11)
  }
  ctx.fill()
  ctx.fillStyle = roastColor(p, [240, 170, 158], [178, 74, 44])
  ctx.beginPath()
  ctx.roundRect(-74, -25, 148, 50, 25)
  ctx.fill()
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)'
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.strokeStyle = `rgba(60, 15, 5, ${0.5 * p})`
  ctx.lineWidth = 6
  ctx.beginPath()
  for (let i = -2; i <= 2; i++) {
    ctx.moveTo(i * 25 - 6, 14)
    ctx.lineTo(i * 25 + 6, -10)
  }
  ctx.stroke()
  ctx.fillStyle = 'rgba(255, 235, 215, 0.55)'
  ctx.beginPath()
  ctx.roundRect(-52, -18, 80, 5, 2.5)
  ctx.fill()
  ctx.restore()

  // 進度
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const top = ground - 180 // 高過站在前面的人的名字與倒數
  ctx.font = `700 14px ${FONT}`
  outlined(ctx, done ? '🎉 巨大香腸烤好了！' : '合力烤巨大香腸', x, top, '#ffd84d')
  if (!done) {
    ctx.fillStyle = 'rgba(11, 12, 19, 0.8)'
    ctx.beginPath()
    ctx.roundRect(x - 70, top + 12, 140, 12, 6)
    ctx.fill()
    ctx.fillStyle = '#ff9d3c'
    ctx.beginPath()
    ctx.roundRect(x - 68, top + 14, Math.max(8, 136 * p), 8, 4)
    ctx.fill()
    ctx.font = `600 11px ${FONT}`
    outlined(ctx, `${e.total.toLocaleString('zh-TW')} / ${e.goal.toLocaleString('zh-TW')}`, x, top + 31, '#fff', 3)
  }
  ctx.restore()
}

const two = (n: number) => String(n).padStart(2, '0')
function countdown(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const h = Math.floor(s / 3600)
  if (h >= 24) return `${Math.floor(h / 24)} 天 ${h % 24} 小時`
  return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`
}

/** 小地圖下方的活動名稱與倒數 */
export function drawBanner(ctx: CanvasRenderingContext2D, e: LiveEvent, now: number, x: number) {
  ctx.save()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `700 13px ${FONT}`
  outlined(ctx, `🎪 ${e.name}　剩 ${countdown(e.until - now)}`, x, 38, '#fff')
  ctx.restore()
}
