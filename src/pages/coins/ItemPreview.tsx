import { useEffect, useRef } from 'react'
import { Gift } from 'lucide-react'
import StoredImg from '../../components/StoredImg'
import { hasDecorModel } from '../../lib/streetDecorInfo'
import { drawSausage, SAUSAGE_FACE } from '../../lib/streetLooks'
import type { ShopItem } from '../../lib/shop'

const W = 120
const H = 110

/** 商品預覽：造型用街道上同一套繪圖，裝飾是街道 3D 模型的截圖（改模型時要重拍 public/decor/），稱號直接顯示文字，周邊顯示照片 */
export default function ItemPreview({ item, name }: { item: Pick<ShopItem, 'kind' | 'code' | 'name' | 'photo'>; name: string }) {
  if (item.kind === 'goods')
    return (
      <div className="shop-preview photo">
        {item.photo ? <StoredImg thumb path={item.photo} alt={item.name} /> : <Gift size={34} aria-hidden />}
      </div>
    )
  if (item.kind === 'title')
    return (
      <div className="shop-preview">
        <div className="shop-title-tag">
          <strong>{item.name}</strong>
          <span>{name}</span>
        </div>
      </div>
    )
  if (item.kind === 'decor')
    return (
      <div className="shop-preview">
        {item.code && hasDecorModel(item.code) ? <img src={`./decor/${item.code}.webp`} width={W} height={H} alt="" loading="lazy" /> : <Gift size={34} aria-hidden />}
      </div>
    )
  return (
    <div className="shop-preview">
      <LookCanvas code={item.code ?? ''} initial={[...name][0] ?? '?'} />
    </div>
  )
}

function LookCanvas({ code, initial }: { code: string; initial: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    canvas.width = W * dpr
    canvas.height = H * dpr
    const draw = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, W, H)
      ctx.translate(W / 2, H - 10)
      ctx.fillStyle = 'rgba(0, 0, 0, 0.35)'
      ctx.beginPath()
      ctx.ellipse(0, 1, 20, 4, 0, 0, 7)
      ctx.fill()
      ctx.scale(1.2, 1.2)
      ctx.strokeStyle = '#d9d6ee'
      ctx.lineWidth = 5
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(-4, -13)
      ctx.lineTo(-4, -3)
      ctx.moveTo(4, -13)
      ctx.lineTo(4, -3)
      ctx.stroke()
      ctx.translate(0, -11)
      drawSausage(ctx, code, now, 5)
      ctx.fillStyle = '#30334a'
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(1, SAUSAGE_FACE.y, SAUSAGE_FACE.r, 0, 7)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#eceaf6'
      ctx.font = '700 11.5px "Noto Sans TC", sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(initial, 1, SAUSAGE_FACE.y + 1)
    }
    draw(0)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = setInterval(() => document.hidden || draw(performance.now()), 66)
    return () => clearInterval(timer)
  }, [code, initial])
  return <canvas ref={ref} style={{ width: W, height: H }} aria-hidden />
}
