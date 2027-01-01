import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import type { TagGame } from '../lib/streetTag'

const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** 鬼抓人：等人加入、倒數、結果，都在畫面上方的這一條 */
export default function StreetTagBar({
  game,
  me,
  admin,
  onJoin,
  onStart,
  onStop,
  onClose,
}: {
  game: TagGame
  me: string
  admin: boolean
  onJoin: (join: boolean) => Promise<void>
  /** null＝隨機 */
  onStart: (oni: string | null) => Promise<void>
  onStop: () => Promise<void>
  onClose: () => void
}) {
  const { phase, players } = game
  const mine = players.find((p) => p.id === me)
  const [oni, setOni] = useState('')
  const [busy, setBusy] = useState(false)
  const [, tick] = useState(0)
  useEffect(() => {
    if (phase !== 'hide' && phase !== 'run') return
    const t = setInterval(() => tick((n) => n + 1), 250)
    return () => clearInterval(t)
  }, [phase])
  const run = async (f: () => Promise<void>) => {
    setBusy(true)
    await f()
    setBusy(false)
  }
  const people = players.filter((p) => !p.oni)
  const names = (list: typeof players) => list.map((p) => p.name).join('、')

  if (phase === 'lobby') {
    const picked = players.some((p) => p.id === oni) ? oni : ''
    return (
      <div className="street-tag-bar" role="status">
        <strong>👹 鬼抓人報名中</strong>
        <span>
          一局 {game.minutes} 分鐘，被抓到也會變成鬼。已加入 {players.length} 人{players.length > 0 && `：${names(players)}`}
        </span>
        <div className="tag-acts">
          <button className={mine ? 'ghost small' : 'small'} disabled={busy} onClick={() => void run(() => onJoin(!mine))}>
            {mine ? '不玩了' : '加入'}
          </button>
          {admin && (
            <>
              <select value={picked} aria-label="誰當鬼" onChange={(e) => setOni(e.target.value)}>
                <option value="">隨機選鬼</option>
                {players.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} 當鬼
                  </option>
                ))}
              </select>
              <button className="small" disabled={busy || players.length < 2} title={players.length < 2 ? '至少要 2 個人' : undefined} onClick={() => void run(() => onStart(picked || null))}>
                開始
              </button>
              <button className="ghost small" disabled={busy} onClick={() => void run(onStop)}>
                取消
              </button>
            </>
          )}
        </div>
      </div>
    )
  }

  if (phase === 'over')
    return (
      <div className="street-tag-bar" role="status">
        <strong>{game.result === 'human' ? '🎉 時間到，人類獲勝！' : game.result === 'oni' ? '👹 全部抓到了，鬼獲勝！' : '這一局取消了'}</strong>
        {game.result === 'human' && <span>沒被抓到：{names(people)}</span>}
        {game.result === 'oni' && <span>一開始的鬼：{names(players.filter((p) => p.first)) || '已經離開了'}</span>}
        <button className="icon-btn tag-close" aria-label="關閉" onClick={onClose}>
          <X size={15} />
        </button>
      </div>
    )

  // eslint-disable-next-line react-hooks/purity -- 倒數每 0.25 秒重畫一次
  const now = performance.now()
  const hiding = phase === 'hide'
  return (
    <div className={`street-tag-bar small ${mine?.oni ? 'oni' : ''}`} role="status">
      <strong className="tag-clock">{clock((hiding ? game.hideAt : game.endAt) - now)}</strong>
      <span>
        {!mine
          ? `鬼抓人進行中，還有 ${people.length} 人沒被抓到`
          : mine.oni
            ? hiding
              ? '👹 你是鬼！大家正在躲，等一下再出發'
              : `👹 你是鬼！碰到人就抓到，還有 ${people.length} 人`
            : hiding
              ? '🏃 快躲起來！鬼還不能動'
              : `🤫 別被鬼碰到，還有 ${people.length} 人沒被抓到`}
      </span>
      {(mine || admin) && (
        <button className="ghost small" disabled={busy} onClick={() => void run(admin ? onStop : () => onJoin(false))}>
          {admin ? '結束' : '退出'}
        </button>
      )}
    </div>
  )
}
