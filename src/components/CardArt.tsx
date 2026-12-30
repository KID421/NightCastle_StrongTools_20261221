/** 夜城名片的線條：外框、標題列、會員列底板。跟著尺寸畫，直式和橫式共用 */

const Glow = ({ id }: { id: string }) => (
  <filter id={id} x="-5%" y="-5%" width="110%" height="110%">
    <feGaussianBlur stdDeviation="7" result="b" />
    <feMerge>
      <feMergeNode in="b" />
      <feMergeNode in="SourceGraphic" />
    </feMerge>
  </filter>
)
/** 桃紅斜紋 */
const Accent = ({ x, y, s = 1 }: { x: number; y: number; s?: number }) => (
  <path
    transform={`translate(${x} ${y}) scale(${s})`}
    d="M0 22L22 0H37L15 22ZM25 22L47 0H62L40 22ZM50 22L72 0H87L65 22Z"
    fill="#ff1f9c"
  />
)
/** 背景裡很淡的斜線，兩端淡出 */
const Rays = ({ id, x, y, c, o }: { id: string; x: number; y: number; c: string; o: number }) => (
  <g transform={`translate(${x} ${y})`} opacity={o}>
    <Fade id={id} c={c} x={65} y={90} r={95} />
    <path d="M0 130L130 0M0 150L130 20M0 170L130 40" stroke={`url(#${id})`} strokeWidth={5} />
  </g>
)
const Fade = ({ id, c, x, y, r }: { id: string; c: string; x: number; y: number; r: number }) => (
  <radialGradient id={id} gradientUnits="userSpaceOnUse" cx={x} cy={y} r={r}>
    <stop offset="0.25" stopColor={c} />
    <stop offset="1" stopColor={c} stopOpacity={0} />
  </radialGradient>
)
/** 外框上比較亮的一段，往兩端淡出。at＝[中心 x, 中心 y, 半徑] */
const Beam = ({ id, d, at: [x, y, r] }: { id: string; d: string; at: [number, number, number] }) => (
  <>
    <Fade id={id} c="#6bfdff" x={x} y={y} r={r} />
    <path d={d} stroke={`url(#${id})`} strokeWidth={6} />
  </>
)

export function CardFrame({ w, h, className }: { w: number; h: number; className: string }) {
  const r = w - 8
  const b = h - 28
  const id = `nc-glow-${w}`
  const outer = `M9 68L55 25H236L245 19H${w - 43}L${w - 12} 50V76H${r}V${b - 41}L${r - 45} ${b}H55L12 ${b - 41}V68Z`
  return (
    <svg className={className} viewBox={`0 0 ${w} ${h}`} fill="none" aria-hidden>
      <defs>
        <Glow id={id} />
      </defs>
      <Rays id={`${id}-r1`} x={r - 106} y={h * 0.435} c="#ff1f9c" o={0.55} />
      <Rays id={`${id}-r2`} x={r - 128} y={h * 0.785} c="#19faff" o={0.35} />
      <Rays id={`${id}-r3`} x={14} y={h * 0.69} c="#ff1f9c" o={0.55} />
      <g stroke="#1fa9b8" strokeWidth={2.5} strokeLinejoin="round">
        <path d={`M14 150L58 106L${w - 293} 102L${w - 239} 22`} />
        <path d={`M${w - 293} 102L${w - 253} 106H${w - 56}L${w - 13} 150`} />
        <path d={`M14 ${b - 71}L52 ${b - 29}H200L228 ${b - 4}`} />
        <path d={`M${w - 288} ${b - 4}L${w - 275} ${b - 14}H${w - 160}L${w - 128} ${b - 41}`} />
      </g>
      <g filter={`url(#${id})`} strokeLinejoin="round">
        <path d={outer} stroke="#19d8e2" strokeWidth={4} />
        <Beam id={`${id}-1`} d={outer} at={[w / 2, 19, w * 0.28]} />
        <Beam id={`${id}-2`} d={outer} at={[w / 2, b, w * 0.28]} />
        <Beam id={`${id}-3`} d={outer} at={[12, h * 0.64, h * 0.09]} />
        <Beam id={`${id}-4`} d={outer} at={[r, h * 0.62, h * 0.07]} />
        <Beam id={`${id}-5`} d={outer} at={[30, 45, 90]} />
        <Beam id={`${id}-6`} d={outer} at={[w - 28, 35, 90]} />
        <Beam id={`${id}-7`} d={outer} at={[30, b - 20, 100]} />
        <Beam id={`${id}-8`} d={outer} at={[r - 22, b - 20, 100]} />
      </g>
      <Accent x={56} y={52} s={0.76} />
      <Accent x={w - 146} y={b - 39} s={0.95} />
      <path d={`M68 ${b - 16}H132L138 ${b - 11}H74Z`} fill="#ff1f9c" />
    </svg>
  )
}

export function MemberPlate({ w, className }: { w: number; className: string }) {
  const id = `nc-plate-${w}`
  return (
    <svg className={className} viewBox={`0 0 ${w} 184`} fill="none" aria-hidden>
      <defs>
        <Glow id={id} />
        <linearGradient id={`${id}-f`} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="#0a2230" />
          <stop offset="0.5" stopColor="#04101c" />
          <stop offset="1" stopColor="#0a1d2e" />
        </linearGradient>
      </defs>
      <path d={`M36 2H${w - 32}L${w - 2} 32V152L${w - 32} 182H32L2 152V36Z`} fill={`url(#${id}-f)`} stroke="#22909c" strokeWidth={3} />
      <path d={`M${w - 170} 118L${w - 62} 10H${w - 40}L${w - 148} 118ZM${w - 122} 118L${w - 20} 16L${w - 8} 30L${w - 96} 118Z`} fill="#7fa6c4" opacity={0.09} />
      <g filter={`url(#${id})`}>
        <Beam id={`${id}-1`} d={`M36 2H${w - 32}`} at={[w / 2, 2, w * 0.28]} />
        <Beam id={`${id}-2`} d={`M32 182H${w - 32}`} at={[w / 2, 182, w * 0.28]} />
        <Beam id={`${id}-3`} d="M2 36L36 2H90" at={[30, 8, 55]} />
        <path d="M225 40L197 144" stroke="#3df4fb" strokeWidth={3} />
      </g>
      <Accent x={w - 138} y={132} />
    </svg>
  )
}

/** 平台圖示裡的巴哈姆特：方塊字形，不受裝置字型影響 */
export const BahaIcon = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path fillRule="evenodd" d="M4 2H19V13H8V18H18V15.5L22 16.5V19.5A2.5 2.5 0 0 1 19.5 22H4ZM7.5 5V9.5H10V5ZM13 5V9.5H15.5V5Z" />
  </svg>
)
