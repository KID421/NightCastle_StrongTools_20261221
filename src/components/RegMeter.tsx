import type { RegCount } from '../lib/regCount'

/** 報名進度條：實心是已報名，淡色是待付款確認；不限名額時不顯示 */
export default function RegMeter({ count: c }: { count: RegCount }) {
  if (!c.capacity) return null
  const pct = (n: number) => `${Math.min(n / c.capacity!, 1) * 100}%`
  return (
    <div
      className="meter-track reg-meter"
      role="progressbar"
      aria-label="報名人數"
      aria-valuemin={0}
      aria-valuemax={c.capacity}
      aria-valuenow={Math.min(c.joined, c.capacity)}
      aria-valuetext={`${c.joined} / ${c.capacity} 人`}
    >
      <div className="meter-fill held" style={{ width: pct(c.joined + c.pending) }} />
      <div className={`meter-fill ${c.left ? '' : 'done'}`} style={{ width: pct(c.joined) }} />
    </div>
  )
}
