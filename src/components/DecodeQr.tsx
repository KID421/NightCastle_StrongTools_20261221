import { useEffect, useRef, useState } from 'react'

interface Modules {
  size: number
  data: ArrayLike<number>
}
/** 每一格的像素大小；四周留 4 格白邊，手機才掃得到 */
const CELL = 12
const QUIET = 4
const DURATION = 480

/** QR Code：換網址時先閃一陣亂碼再「解碼」成正確的圖案 */
export default function DecodeQr({ url, label }: { url: string; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    let frame = 0
    const paint = (m: Modules, settled: (i: number) => boolean) => {
      const canvas = ref.current
      const g = canvas?.getContext('2d')
      if (!canvas || !g) return
      const side = (m.size + QUIET * 2) * CELL
      if (canvas.width !== side) canvas.width = canvas.height = side
      g.fillStyle = '#fff'
      g.fillRect(0, 0, side, side)
      g.fillStyle = '#0d0a24'
      for (let i = 0; i < m.size * m.size; i++)
        if (settled(i) ? m.data[i] : Math.random() < 0.45)
          g.fillRect(((i % m.size) + QUIET) * CELL, (Math.floor(i / m.size) + QUIET) * CELL, CELL, CELL)
    }
    void import('qrcode')
      .then((q) => {
        if (!alive) return
        const m: Modules = q.default.create(url, { errorCorrectionLevel: 'M' }).modules
        setFailed(false)
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return paint(m, () => true)
        const when = Array.from({ length: m.size * m.size }, () => Math.random() * DURATION)
        const start = performance.now()
        const step = (now: number) => {
          if (!alive) return
          const t = now - start
          paint(m, (i) => t >= when[i])
          if (t < DURATION) frame = requestAnimationFrame(step)
        }
        frame = requestAnimationFrame(step)
      })
      .catch(() => alive && setFailed(true))
    return () => {
      alive = false
      cancelAnimationFrame(frame)
    }
  }, [url])

  if (failed) return <p className="nc-qr-fail">QR Code 產生失敗，請重新整理頁面。</p>
  return <canvas ref={ref} className="nc-qr" role="img" aria-label={label} />
}
