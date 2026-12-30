import { useEffect, useRef, useState } from 'react'
import { Dices, Pipette, RotateCw, Undo2 } from 'lucide-react'
import { HUES, PARTS, palettes, parts, shuffled, starter, type Doll, type Hue, type Part } from '../lib/streetDoll'
import { drawSprite, frameOf, HEAD, PX, SHEET, type Action, type Facing } from '../lib/streetSprites'

const tabs: { name: string; items: (Hue | Part)[] }[] = [
  { name: '臉', items: ['skin', 'eyes', 'eye', 'mouth'] },
  { name: '頭髮', items: ['cut', 'hair'] },
  { name: '衣服', items: ['wear', 'coat', 'bottom', 'pants'] },
  { name: '配件', items: ['neon', 'head', 'face', 'neck', 'back'] },
]
const titles: Record<Hue | Part, string> = {
  skin: '膚色', eyes: '眼睛', eye: '眼睛顏色', mouth: '嘴巴', cut: '髮型', hair: '髮色', wear: '上衣', coat: '上衣顏色',
  bottom: '下半身', pants: '下半身顏色', neon: '發光與配件顏色', head: '頭上', face: '臉上', neck: '脖子', back: '背後',
}
const actions: [Action, string][] = [['idle', '待機'], ['walk', '走路'], ['run', '跑步'], ['jump', '跳躍']]
const turns: [Facing, boolean][] = [['down', false], ['side', false], ['up', false], ['side', true]]
const isPart = (k: Hue | Part): k is Part => k in parts

/** 圖片放大後對齊格子，像素才不會糊掉 */
function paint(canvas: HTMLCanvasElement, doll: Doll, facing: Facing, action: Action, n: number, flip = false) {
  const c = canvas.getContext('2d')!
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.clearRect(0, 0, canvas.width, canvas.height)
  c.setTransform(1, 0, 0, 1, (SHEET.w / 2) * PX, SHEET.foot * PX)
  drawSprite(c, doll, facing, action, n, flip)
}
const size = { width: SHEET.w * PX, height: SHEET.h * PX }

const CLOSE = 96 // 頭部特寫的邊長
/** 選項的縮圖：頭上的東西畫特寫，其他畫全身；背後的東西看背面 */
function Thumb({ doll, part }: { doll: Doll; part: Part }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const whole = part === 'wear' || part === 'bottom' || part === 'back'
  useEffect(() => {
    if (whole) return paint(ref.current!, doll, part === 'back' ? 'up' : 'down', 'idle', 0)
    const c = ref.current!.getContext('2d')!
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, CLOSE, CLOSE)
    c.setTransform(2, 0, 0, 2, CLOSE / 2, CLOSE / 2 - (HEAD.y - (part === 'neck' ? -6 : part === 'head' ? 7 : 2)) * 2)
    drawSprite(c, doll, 'down', 'idle', 0, false)
  }, [doll, part, whole])
  return whole ? <canvas ref={ref} {...size} aria-hidden="true" /> : <canvas ref={ref} className="close" width={CLOSE} height={CLOSE} aria-hidden="true" />
}

/** 紙娃娃：換自己像素角色的部件與顏色 */
export default function StreetDollDialog({ me, mine, covered, onSave, onClose }: {
  me: string
  /** 沒編輯過時沒有 */
  mine?: Doll
  /** 街上正在顯示上傳的角色，看不到像素角色 */
  covered: boolean
  /** null＝換回原本的長相 */
  onSave: (doll: Doll | null) => Promise<void>
  onClose: () => void
}) {
  const origin = starter(me)
  const [doll, setDoll] = useState<Doll>(mine ?? origin)
  const [tab, setTab] = useState(0)
  const [action, setAction] = useState<Action>('idle')
  const [turn, setTurn] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const view = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const [facing, flip] = turns[turn]
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    const show = () => {
      const now = performance.now()
      paint(view.current!, doll, facing, action, calm ? 0 : frameOf(action, (now / 1000) * (action === 'run' ? 200 : 110), now), flip)
    }
    show()
    const timer = calm ? undefined : setInterval(show, 60)
    return () => clearInterval(timer)
  }, [doll, action, turn])

  const same = (a: Doll, b: Doll) => [...HUES, ...PARTS].every((k) => a[k] === b[k])
  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      await onSave(same(doll, origin) ? null : doll)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  const put = (k: Hue | Part, v: string) => setDoll((d) => ({ ...d, [k]: v }))

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal doll-form" role="dialog" aria-label="編輯像素角色" onMouseDown={(e) => e.stopPropagation()}>
        <h2>編輯像素角色</h2>
        <div className="doll-body">
          <div className="doll-view">
            <div className="doll-stage">
              <canvas ref={view} {...size} role="img" aria-label="角色預覽" />
              <button type="button" className="ghost small" aria-label="轉身" title="轉身" onClick={() => setTurn((t) => (t + 1) % turns.length)}>
                <RotateCw size={15} />
              </button>
            </div>
            <div className="doll-acts">
              {actions.map(([a, name]) => (
                <button key={a} type="button" className={`small ${a === action ? '' : 'ghost'}`} aria-pressed={a === action} onClick={() => setAction(a)}>
                  {name}
                </button>
              ))}
            </div>
          </div>
          <div className="doll-tools">
            <div className="doll-acts">
              {tabs.map((t, i) => (
                <button key={t.name} type="button" className={`small ${i === tab ? '' : 'ghost'}`} aria-pressed={i === tab} onClick={() => setTab(i)}>
                  {t.name}
                </button>
              ))}
            </div>
            <div className="doll-list" key={tab}>
              {tabs[tab].items.map((k) => (
                <section key={k} aria-label={titles[k]}>
                  <h3>{titles[k]}</h3>
                  {isPart(k) ? (
                    <div className="doll-grid">
                      {Object.entries(parts[k]).map(([code, name]) => (
                        <button key={code} type="button" aria-pressed={doll[k] === code} onClick={() => put(k, code)}>
                          <Thumb doll={{ ...doll, [k]: code }} part={k} />
                          {name}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="doll-colors">
                      {palettes[k].map((c, i) => (
                        <button key={c} type="button" style={{ background: c }} aria-label={`${titles[k]} ${i + 1}`} aria-pressed={doll[k] === c} onClick={() => put(k, c)} />
                      ))}
                      <label className={palettes[k].includes(doll[k]) ? '' : 'on'} title="自己選顏色">
                        <Pipette size={15} />
                        <input type="color" aria-label={`自己選${titles[k]}`} value={doll[k]} onChange={(e) => put(k, e.target.value.toLowerCase())} />
                      </label>
                    </div>
                  )}
                </section>
              ))}
            </div>
          </div>
        </div>
        {covered && <p className="muted small-text">你現在顯示的是上傳的角色。要在街上看到像素角色，請到街道選單關掉「顯示自訂角色」。</p>}
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="ghost" disabled={busy} onClick={() => setDoll(shuffled())}>
            <Dices size={15} /> 隨機
          </button>
          <button type="button" className="ghost" disabled={busy || same(doll, origin)} title="換回系統一開始給你的長相" onClick={() => setDoll(origin)}>
            <Undo2 size={15} /> 還原
          </button>
          <span style={{ flex: 1 }} />
          <button type="button" className="ghost" onClick={onClose}>
            取消
          </button>
          <button type="button" disabled={busy || same(doll, mine ?? origin)} onClick={() => void save()}>
            {busy ? '儲存中…' : '儲存'}
          </button>
        </div>
      </div>
    </div>
  )
}
