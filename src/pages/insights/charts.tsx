import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { ChartColumn, Table2 } from 'lucide-react'

export interface Table {
  head: string[]
  rows: (string | number)[][]
}

/** 圖表外框：標題、說明，右上角可切換成表格 */
export function ChartPanel({ title, sub, table, legend, className = '', children }: {
  title: string
  sub?: string
  table?: Table
  legend?: ReactNode
  className?: string
  children: ReactNode
}) {
  const [asTable, setAsTable] = useState(false)
  return (
    <section className={`panel ins-panel ${className}`}>
      <div className="ins-panel-head">
        <div>
          <h3>{title}</h3>
          {sub && <p className="muted">{sub}</p>}
        </div>
        {table && (
          <button
            className="icon-btn"
            onClick={() => setAsTable((v) => !v)}
            title={asTable ? '看圖表' : '看表格'}
            aria-label={`${title}：${asTable ? '看圖表' : '看表格'}`}
          >
            {asTable ? <ChartColumn size={16} /> : <Table2 size={16} />}
          </button>
        )}
      </div>
      {asTable && table ? (
        <div className="ins-table-wrap">
          <table>
            <thead>
              <tr>{table.head.map((h, i) => <th key={h} className={i ? 'num' : ''}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i}>{r.map((c, j) => <td key={j} className={j ? 'num' : ''}>{c}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          {legend}
          {children}
        </>
      )}
    </section>
  )
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

/** 取整齊的刻度；時間以秒、分、小時為單位 */
function ticks(max: number, time: boolean) {
  const unit = !time ? 1 : max >= 7200 ? 3600 : max >= 120 ? 60 : 1
  const raw = Math.max(max / unit, time ? 1 : 4) / 4
  const pow = 10 ** Math.floor(Math.log10(raw))
  const step = Math.max(1, ([1, 2, 5, 10].find((k) => k * pow >= raw) ?? 10) * pow) * unit
  const count = Math.max(1, Math.ceil(max / step))
  return Array.from({ length: count + 1 }, (_, i) => i * step)
}

export interface Series {
  key: string
  label: string
  color: string
  values: (number | null)[]
  /** 前一期：灰色虛線，不填色 */
  ghost?: boolean
}

const PAD = { left: 58, right: 14, top: 12, bottom: 26 }

/** 趨勢圖：line 折線、stack 堆疊長條。滑鼠、觸控或左右鍵可看每個時間點的數字 */
export function TrendChart({ kind, labels, longLabels, series, format, time = false, height = 260, name }: {
  kind: 'line' | 'stack'
  labels: string[]
  longLabels: string[]
  series: Series[]
  format: (n: number) => string
  time?: boolean
  height?: number
  name: string
}) {
  const [ref, width] = useWidth()
  const [hover, setHover] = useState<number | null>(null)
  const n = labels.length
  const w = Math.max(0, width - PAD.left - PAD.right)
  const h = height - PAD.top - PAD.bottom
  const sum = (i: number) => series.reduce((s, x) => s + (x.values[i] ?? 0), 0)
  const max = kind === 'stack' ? Math.max(0, ...labels.map((_, i) => sum(i))) : Math.max(0, ...series.flatMap((s) => s.values.map((v) => v ?? 0)))
  const ys = ticks(max, time)
  const top = ys[ys.length - 1]
  const band = n ? w / n : 0
  const x = (i: number) => PAD.left + band * (i + 0.5)
  const y = (v: number) => PAD.top + h - (v / top) * h
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(w / 52))))
  const at = hover !== null && hover < n ? hover : null

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left - PAD.left
    setHover(Math.min(n - 1, Math.max(0, Math.floor(px / band))))
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    setHover((v) => Math.min(n - 1, Math.max(0, (v ?? n) + (e.key === 'ArrowLeft' ? -1 : 1))))
  }

  /** 中間缺資料時斷開折線 */
  const segments = (values: (number | null)[]) => {
    const out: [number, number][][] = []
    values.forEach((v, i) => {
      if (v === null) return
      if (i === 0 || values[i - 1] === null) out.push([])
      out[out.length - 1].push([x(i), y(v)])
    })
    return out
  }
  const line = (pts: [number, number][]) => pts.map(([a, b], i) => `${i ? 'L' : 'M'}${a.toFixed(1)},${b.toFixed(1)}`).join('')
  const barW = Math.max(2, Math.min(24, band - 2))

  return (
    <div className="ins-chart" ref={ref} style={{ height }}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`${name}。用左右鍵查看每個時間點`}
          tabIndex={0}
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setHover(null)}
          onKeyDown={onKey}
          onBlur={() => setHover(null)}
        >
          {ys.map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)} className={v ? 'ins-grid' : 'ins-base'} />
              <text x={PAD.left - 8} y={y(v)} dy="0.32em" textAnchor="end">{format(v)}</text>
            </g>
          ))}
          {labels.map((l, i) =>
            (n - 1 - i) % every === 0 ? <text key={i} x={x(i)} y={height - 8} textAnchor="middle">{l}</text> : null,
          )}
          {at !== null && <line x1={x(at)} x2={x(at)} y1={PAD.top} y2={PAD.top + h} className="ins-cross" />}

          {kind === 'line' &&
            series.map((s) =>
              segments(s.values).map((pts, i) => (
                <g key={`${s.key}${i}`}>
                  {!s.ghost && pts.length > 1 && (
                    <path d={`${line(pts)}L${pts[pts.length - 1][0]},${y(0)}L${pts[0][0]},${y(0)}Z`} fill={s.color} opacity={0.1} />
                  )}
                  <path d={line(pts)} fill="none" stroke={s.color} strokeWidth={s.ghost ? 1.5 : 2} strokeDasharray={s.ghost ? '5 4' : undefined} strokeLinejoin="round" strokeLinecap="round" />
                  {pts.length === 1 && <circle cx={pts[0][0]} cy={pts[0][1]} r={4} fill={s.color} />}
                </g>
              )),
            )}
          {kind === 'line' && at !== null &&
            series.map((s) =>
              s.values[at] === null ? null : <circle key={s.key} cx={x(at)} cy={y(s.values[at]!)} r={4.5} fill={s.color} stroke="var(--panel)" strokeWidth={2} />,
            )}

          {kind === 'stack' &&
            labels.map((_, i) => {
              let acc = 0
              const parts = series.filter((s) => (s.values[i] ?? 0) > 0)
              return parts.map((s, k) => {
                const y0 = y(acc)
                acc += s.values[i]!
                const last = k === parts.length - 1
                const y1 = y(acc)
                const bh = Math.max(1, y0 - y1 - (k ? 2 : 0))
                const r = last ? Math.min(4, bh, barW / 2) : 0
                const l = x(i) - barW / 2
                return (
                  <path
                    key={`${i}${s.key}`}
                    d={`M${l},${y1 + bh}V${y1 + r}Q${l},${y1} ${l + r},${y1}H${l + barW - r}Q${l + barW},${y1} ${l + barW},${y1 + r}V${y1 + bh}Z`}
                    fill={s.color}
                    opacity={at === null || at === i ? 1 : 0.55}
                  />
                )
              })
            })}
        </svg>
      )}
      {at !== null && (
        <div
          className="ins-tip"
          role="status"
          style={x(at) > width / 2 ? { right: width - x(at) + 12 } : { left: x(at) + 12 }}
        >
          <small>{longLabels[at]}</small>
          {series.map((s) => (
            <div key={s.key}>
              <i style={{ background: s.color }} />
              <strong>{s.values[at] === null ? '—' : format(s.values[at]!)}</strong>
              <span>{s.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function Legend({ items }: { items: { label: string; color: string; line?: boolean }[] }) {
  return (
    <div className="legend ins-legend">
      {items.map((s) => (
        <span key={s.label}>
          <i style={{ background: s.color, ...(s.line ? { height: 3 } : {}) }} />
          {s.label}
        </span>
      ))}
    </div>
  )
}

/** 指標卡上的小折線 */
export function Spark({ values }: { values: (number | null)[] }) {
  const pts = values.filter((v): v is number => v !== null)
  if (pts.length < 2) return <svg className="ins-spark" aria-hidden />
  const max = Math.max(...pts, 1)
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${((i / (pts.length - 1)) * 100).toFixed(1)},${(26 - (v / max) * 24).toFixed(1)}`).join('')
  return (
    <svg className="ins-spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden>
      <path d={d} fill="none" vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** 排名長條 */
export function Bars({ rows, format, empty = '這段期間沒有資料' }: {
  rows: { key: string; label: string; value: number; title?: string; note?: string }[]
  format: (n: number) => string
  empty?: string
}) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  if (!rows.length) return <p className="muted">{empty}</p>
  return (
    <div className="ins-bars">
      {rows.map((r) => (
        <div key={r.key} title={r.title}>
          <span className="ins-bar-label">{r.label}</span>
          <span className="ins-bar-value">
            {format(r.value)}
            {r.note && <small>{r.note}</small>}
          </span>
          <span className="ins-bar-track">
            <i style={{ width: `${(r.value / max) * 100}%` }} />
          </span>
        </div>
      ))}
    </div>
  )
}

/** 星期 × 小時的熱力圖，越亮越多 */
export function Heatmap({ value, days, unit }: { value: (dow: number, hour: number) => number; days: string[]; unit: string }) {
  const [tip, setTip] = useState<{ d: number; h: number } | null>(null)
  const hours = Array.from({ length: 24 }, (_, i) => i)
  const max = Math.max(1, ...days.flatMap((_, d) => hours.map((h) => value(d + 1, h))))
  const fill = (v: number) => (v ? `color-mix(in oklab, var(--accent) ${Math.round(18 + (v / max) * 82)}%, var(--panel-2))` : 'var(--panel-2)')
  const pad = (h: number) => String(h).padStart(2, '0')
  return (
    <div className="ins-heat" onPointerLeave={() => setTip(null)}>
      <div className="ins-heat-grid">
        {days.map((label, d) => (
          <div key={label} className="ins-heat-row">
            <span>{label}</span>
            {hours.map((h) => (
              <i
                key={h}
                className={tip?.d === d && tip.h === h ? 'on' : ''}
                style={{ background: fill(value(d + 1, h)) }}
                onPointerEnter={() => setTip({ d, h })}
                onPointerDown={() => setTip({ d, h })}
              />
            ))}
          </div>
        ))}
        <div className="ins-heat-row hours">
          <span />
          {hours.map((h) => <small key={h}>{h % 6 === 0 ? pad(h) : ''}</small>)}
        </div>
      </div>
      <div className="ins-heat-foot">
        <span>{tip ? `${days[tip.d]} ${pad(tip.h)}:00–${pad(tip.h)}:59，${value(tip.d + 1, tip.h).toLocaleString('zh-TW')} ${unit}` : '點或指向格子看數字'}</span>
        <span className="ins-scale">
          少 {[0, 0.25, 0.5, 0.75, 1].map((v) => <i key={v} style={{ background: fill(v * max) }} />)} 多
        </span>
      </div>
    </div>
  )
}
