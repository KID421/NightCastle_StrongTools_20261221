import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { useUI } from '../lib/ui'

interface Row {
  rank: number
  name: string
  sausages: number
  me: boolean
}
interface Board {
  top: Row[]
  /** 自己不在前十名時的名次 */
  mine: Row | null
  hidden: boolean
}

const REFRESH = 60_000
const medals = ['🥇', '🥈', '🥉']

function BoardRow({ row }: { row: Row }) {
  return (
    <li className={row.me ? 'me' : undefined}>
      <span className="sausage-rank" aria-label={`第 ${row.rank} 名`}>
        {medals[row.rank - 1] ?? row.rank}
      </span>
      <span className="sausage-name">
        {row.name}
        {row.me && '（你）'}
      </span>
      <strong>{row.sausages.toLocaleString('zh-TW')} 根</strong>
    </li>
  )
}

/** 香腸排行榜（0034）。site＝公開官網版：還沒有人上榜時整塊不顯示，也沒有個人設定 */
export default function SausageBoard({ site = false, title = '🌭 香腸排行榜' }: { site?: boolean; title?: ReactNode }) {
  const { toast } = useUI()
  const [board, setBoard] = useState<Board | null>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('sausage_board')
    if (!error && data) setBoard(data as Board)
  }, [])

  useEffect(() => {
    // 尚未執行 0034 時讀不到資料，整塊不顯示
    const first = setTimeout(() => void load())
    const timer = setInterval(() => document.visibilityState === 'visible' && void load(), REFRESH)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [load])

  if (!board || (site && !board.top.length)) return null

  const setHidden = async (hidden: boolean) => {
    setSaving(true)
    const { error } = await supabase.rpc('set_sausage_board_hidden', { p_hidden: hidden })
    if (error) toast(`沒有存成功：${error.message}`)
    else await load()
    setSaving(false)
  }

  const list = (
    <ol className="sausage-board">
      {board.top.map((r, i) => (
        <BoardRow key={i} row={r} />
      ))}
      {board.mine && <BoardRow row={board.mine} />}
    </ol>
  )

  if (site)
    return (
      <section className="site-section">
        <h2>{title}</h2>
        <p className="muted sausage-note">在夜城街道的烤香腸攤，誰吃掉最多香腸？</p>
        {list}
      </section>
    )

  return (
    <div className="panel sausage-panel">
      <div className="panel-head sausage-head">
        <h3>🌭 香腸排行榜</h3>
        <label className="check small-text">
          <input
            type="checkbox"
            checked={!board.hidden}
            disabled={saving}
            onChange={(e) => void setHidden(!e.target.checked)}
          />
          讓我上榜（公開官網也看得到名字）
        </label>
      </div>
      {board.top.length ? list : <p className="muted">還沒有人上榜，去烤香腸攤吃第一根吧！</p>}
    </div>
  )
}
