import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight, ListOrdered, Maximize, Minus, Plus, Volume2, VolumeX, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import {
  answered,
  currentPrize,
  drawRaffle,
  MAX_DRAW,
  screenName,
  usePrizePhotos,
  useRaffle,
  wonCount,
  type Entrant,
  type NameStyle,
  type RafflePrize,
  type RaffleWinner,
} from '../lib/raffle'
import { fanfare, tick, unlockSound } from '../lib/raffleSound'
import './draw.css'

const ROLL_MS = 6000
const HOLD_MS = 1100 // 最後的燈亮著，停一下再公布
const MUTE_KEY = 'nc_draw_muted'

type Stage = 'idle' | 'asking' | 'rolling' | 'reveal'
interface Show {
  winners: RaffleWinner[]
  wall: Entrant[]
  /** 每扇窗熄燈的順序，數字越大越晚熄；中獎的人排在最後 */
  order: Map<string, number>
}

const entrantId = (w: RaffleWinner) => w.registration_id ?? w.guest_id ?? w.id

/** 文字大約佔幾個全形字寬 */
const textWidth = (s: string) => [...s].reduce((n, c) => n + (c > '\u00ff' ? 1 : 0.62), 0)

function shuffle<T>(list: T[]) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** 抽獎大螢幕：夜城的每扇窗是一位參加者，燈一盞盞熄掉，最後亮著的就是得獎人 */
export default function DrawScreen() {
  const { id = '' } = useParams()
  const { data, error, reload, saveSettings } = useRaffle(id, 8000)
  const [title, setTitle] = useState('')
  const [stage, setStage] = useState<Stage>('idle')
  const [show, setShow] = useState<Show | null>(null)
  const [lit, setLit] = useState(0)
  const [wall, setWall] = useState<Entrant[]>([])
  const [count, setCount] = useState(1)
  const [board, setBoard] = useState(false)
  const [muted, setMuted] = useState(() => localStorage.getItem(MUTE_KEY) === '1')
  const [problem, setProblem] = useState<string | null>(null)
  const photo = usePrizePhotos(data?.prizes ?? [])

  const seen = useRef<Set<string> | null>(null)
  const queue = useRef<RaffleWinner[][]>([])
  const mutedRef = useRef(muted)
  useEffect(() => {
    mutedRef.current = muted
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0')
  }, [muted])

  useEffect(() => {
    void supabase
      .from('projects')
      .select('name')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => {
        const name = (data as { name: string } | null)?.name ?? ''
        setTitle(name)
        document.title = name ? `${name}｜抽獎` : '抽獎'
      })
  }, [id])

  const play = useCallback((winners: RaffleWinner[], current: Entrant[]) => {
    const ids = new Set(winners.map(entrantId))
    // 剛報到、畫面上還沒有的得獎人：插進隨機位置，不要露餡
    const people = [...current]
    for (const w of winners) {
      if (people.some((p) => p.id === entrantId(w))) continue
      people.splice(Math.floor(Math.random() * (people.length + 1)), 0, {
        id: entrantId(w),
        kind: w.registration_id ? 'reg' : 'guest',
        name: w.name,
        discord: w.discord,
      })
    }
    const order = [...shuffle(people.filter((p) => !ids.has(p.id))), ...people.filter((p) => ids.has(p.id))]
    setBoard(false)
    setShow({ winners, wall: people, order: new Map(order.map((p, i) => [p.id, i])) })
    setLit(people.length)
    setStage('rolling')
  }, [])

  // 新的一批得獎人（這台抽的、或手機遙控抽的）→ 播放；沒有新的就更新窗戶
  useEffect(() => {
    if (!data) return
    if (!seen.current) seen.current = new Set(data.winners.map((w) => w.batch))
    for (const w of data.winners) {
      if (seen.current.has(w.batch)) continue
      seen.current.add(w.batch)
      answered(w.batch)
      queue.current.push(data.winners.filter((x) => x.batch === w.batch))
    }
    if (stage === 'rolling' || stage === 'reveal') return
    const next = queue.current.shift()
    if (next) play(next, wall)
    else if (stage === 'idle') setWall(data.pool)
  }, [data, stage, wall, play])

  // 熄燈
  useEffect(() => {
    if (stage !== 'rolling' || !show) return
    const n = show.wall.length
    const w = show.winners.length
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    const length = calm || n === w ? 600 : ROLL_MS
    const start = performance.now()
    let shown = n
    let frame = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / length)
      // 一開始熄得快，最後幾盞越來越慢
      const left = p >= 1 ? w : w + Math.ceil((n - w) * (1 - p) ** 3)
      if (left !== shown) {
        shown = left
        setLit(left)
        if (!mutedRef.current) tick(p)
      }
      if (p < 1) frame = requestAnimationFrame(step)
      else
        timer = setTimeout(() => {
          setStage('reveal')
          if (!mutedRef.current) fanfare()
        }, HOLD_MS)
    }
    frame = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
  }, [stage, show])

  const prize = data ? currentPrize(data) : null
  const remaining = prize && data ? Math.max(0, prize.quantity - wonCount(data.winners, prize.id)) : 0
  const most = Math.min(remaining, data?.pool.length ?? 0, MAX_DRAW)
  const amount = Math.max(1, Math.min(count, most))
  const style = data?.settings.name_style ?? 'discord'
  const canDraw = stage === 'idle' && Boolean(prize) && most > 0

  const draw = async () => {
    if (!canDraw || !prize) return
    setProblem(null)
    setBoard(false)
    setStage('asking')
    try {
      const rows = await drawRaffle(prize.id, amount)
      if (rows.length && !seen.current?.has(rows[0].batch)) {
        seen.current?.add(rows[0].batch)
        play(rows, wall)
      } else setStage((s) => (s === 'asking' ? 'idle' : s))
    } catch (e) {
      setProblem((e as Error).message)
      setStage((s) => (s === 'asking' ? 'idle' : s))
    }
    void reload()
  }

  const next = () => {
    setShow(null)
    setStage('idle')
  }
  const primary = () => {
    if (board) setBoard(false)
    else if (stage === 'reveal') next()
    else void draw()
  }

  const go = (by: number) => {
    if (!data || !prize || stage === 'rolling' || stage === 'asking') return
    const to = data.prizes[data.prizes.indexOf(prize) + by]
    if (!to) return
    setProblem(null)
    if (stage === 'reveal') next()
    void saveSettings({ current_prize: to.id }).then((e) => e && setProblem(e))
  }

  const forfeit = async (w: RaffleWinner) => {
    const { error } = await supabase.rpc('raffle_forfeit', { p_winner: w.id })
    if (error) setProblem(error.message)
    void reload()
  }

  const fullscreen = () =>
    void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())

  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  useEffect(() => {
    keys.current = (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      const onButton = (e.target as Element).closest?.('button, a')
      if ((e.key === ' ' || e.key === 'Enter') && onButton) return
      // PageDown／PageUp 是簡報筆的按鍵
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'PageDown') primary()
      else if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === 'ArrowUp') setCount(Math.min(amount + 1, Math.max(1, most)))
      else if (e.key === 'ArrowDown') setCount(Math.max(1, amount - 1))
      else if (e.key === 'l' || e.key === 'L') setBoard((b) => stage === 'idle' && !b)
      else if (e.key === 'm' || e.key === 'M') setMuted((m) => !m)
      else if (e.key === 'f' || e.key === 'F') fullscreen()
      else if (e.key === 'Escape') setBoard(false)
      else return
      e.preventDefault()
    }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keys.current(e)
    window.addEventListener('keydown', onKey)
    window.addEventListener('pointerdown', unlockSound)
    window.addEventListener('keydown', unlockSound)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', unlockSound)
      window.removeEventListener('keydown', unlockSound)
    }
  }, [])

  // 滑鼠停一陣子就把控制列收起來
  const [awake, setAwake] = useState(true)
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>
    const wake = () => {
      setAwake(true)
      clearTimeout(t)
      t = setTimeout(() => setAwake(false), 4000)
    }
    wake()
    window.addEventListener('pointermove', wake)
    window.addEventListener('pointerdown', wake)
    return () => {
      clearTimeout(t)
      window.removeEventListener('pointermove', wake)
      window.removeEventListener('pointerdown', wake)
    }
  }, [])

  if (!data)
    return (
      <div className="draw-screen">
        {error && (
          <div className="draw-empty">
            <strong>抽獎還沒辦法使用</strong>
            <p>請確認已在 Supabase 執行 0037_raffle，並檢查網路。</p>
          </div>
        )}
      </div>
    )

  const rolling = stage === 'rolling'
  const people = show?.wall ?? wall
  const playing = show ? data.prizes.find((p) => p.id === show.winners[0].prize_id) : null
  const shownPrize = playing ?? prize
  const index = prize ? data.prizes.indexOf(prize) : -1
  const drawn = prize ? data.winners.filter((w) => w.prize_id === prize.id && w.status === 'won') : []

  return (
    <div
      className={`draw-screen ${stage} ${awake ? '' : 'asleep'}`}
      // 用滑鼠點過按鈕後放掉焦點，空白鍵才會是「抽獎」而不是再按一次那顆按鈕
      onClickCapture={(e) => e.detail > 0 && (document.activeElement as HTMLElement | null)?.blur()}
    >
      <div className="draw-moon" aria-hidden="true" />
      <header className="draw-top">
        <div className="draw-brand">
          <img src="./icons/logo-64.png" alt="" /> {title}
        </div>
        <div className="draw-tools">
          <button className="icon-btn" aria-label={muted ? '開啟音效' : '關閉音效'} onClick={() => setMuted((m) => !m)}>
            {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
          </button>
          <button className="icon-btn" aria-label="全螢幕" onClick={fullscreen}>
            <Maximize size={20} />
          </button>
          <Link className="icon-btn" aria-label="離開" to={`/projects/${id}?tab=draw`}>
            <X size={20} />
          </Link>
        </div>
      </header>

      {shownPrize ? (
        <section className="draw-prize" key={shownPrize.id}>
          {photo(shownPrize.photo) && <img src={photo(shownPrize.photo)!} alt="" />}
          <div>
            <h1 style={{ ['--len' as string]: Math.max(6, textWidth(shownPrize.name)) }}>{shownPrize.name}</h1>
            <p>
              {shownPrize.sponsor && <span>{shownPrize.sponsor}</span>}
              {stage === 'idle' && (
                <span>{remaining ? `還有 ${remaining} 份` : `${shownPrize.quantity} 份全部抽出`}</span>
              )}
              {rolling && <span>最後亮著的窗，就是得獎人</span>}
            </p>
            {stage === 'idle' && drawn.length > 0 && drawn.length <= 8 && (
              <p className="draw-drawn">{drawn.map((w) => screenName(w, style).main).join('、')}</p>
            )}
          </div>
        </section>
      ) : (
        <section className="draw-prize">
          <div>
            <h1 style={{ ['--len' as string]: 9 }}>還沒有設定獎項</h1>
            <p>請到活動專案的「抽獎」分頁新增</p>
          </div>
        </section>
      )}

      <Castle people={people} order={show?.order ?? null} lit={show ? lit : people.length} style={style} />

      {stage === 'reveal' && show && shownPrize && (
        <Reveal
          key={show.winners[0].batch}
          prize={shownPrize}
          winners={show.winners.map((w) => data.winners.find((x) => x.id === w.id) ?? w)}
          style={style}
          onForfeit={forfeit}
        />
      )}

      {board && <Board prizes={data.prizes} winners={data.winners} style={style} />}

      <footer className="draw-controls">
        <div className="draw-group">
          <button aria-label="上一個獎項" disabled={index <= 0 || rolling} onClick={() => go(-1)}>
            <ChevronLeft size={22} />
          </button>
          <span>
            獎項 {index + 1} / {data.prizes.length}
          </span>
          <button aria-label="下一個獎項" disabled={index >= data.prizes.length - 1 || rolling} onClick={() => go(1)}>
            <ChevronRight size={22} />
          </button>
        </div>
        <button className="draw-go" onClick={primary} disabled={!board && stage !== 'reveal' && !canDraw}>
          {board
            ? '回到抽獎'
            : stage === 'reveal'
              ? '繼續'
              : stage === 'idle'
                ? most
                  ? `抽出 ${amount} 位`
                  : !prize
                    ? '還沒有獎項'
                    : remaining
                      ? '沒有可以抽的人'
                      : '這個獎項抽完了'
                : '抽獎中…'}
        </button>
        <div className="draw-group">
          <button aria-label="少抽一位" disabled={amount <= 1} onClick={() => setCount(amount - 1)}>
            <Minus size={20} />
          </button>
          <span>一次 {amount} 位</span>
          <button aria-label="多抽一位" disabled={amount >= most} onClick={() => setCount(amount + 1)}>
            <Plus size={20} />
          </button>
        </div>
        <button className="draw-list-btn" disabled={stage !== 'idle'} onClick={() => setBoard((b) => !b)}>
          <ListOrdered size={20} /> 得獎名單
        </button>
      </footer>
      {(problem || error) && <div className="draw-problem">{problem ?? '連線不穩，正在重試'}</div>}
    </div>
  )
}

/** 依人數算出最大的窗戶尺寸，讓所有人剛好排進城牆 */
function useWindowGrid(count: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return useMemo(() => {
    const ratio = 0.8
    let cell = 0
    let cols = 1
    for (let c = 1; c <= Math.max(1, count); c++) {
      const rows = Math.ceil(count / c)
      const w = Math.min(size.w / c, size.h / rows / ratio, 210)
      if (w > cell) {
        cell = w
        cols = c
      }
    }
    return { ref, cell, cols, ratio }
  }, [count, size])
}

function Castle({
  people,
  order,
  lit,
  style,
}: {
  people: Entrant[]
  order: Map<string, number> | null
  lit: number
  style: NameStyle
}) {
  const { ref, cell, cols, ratio } = useWindowGrid(people.length)
  const off = people.length - lit
  return (
    <div className="castle">
      <div className="castle-tower left" aria-hidden="true" />
      <div className="castle-wall">
        <div className="castle-grid-box" ref={ref}>
          {people.length === 0 && (
            <div className="draw-empty">
              <strong>城裡還沒有人</strong>
              <p>報到之後，窗戶會一盞一盞亮起來</p>
            </div>
          )}
          <div
            className="castle-grid"
            style={{
              gridTemplateColumns: `repeat(${cols}, ${cell}px)`,
              gridAutoRows: `${cell * ratio}px`,
              ['--cell' as string]: `${cell}px`,
            }}
          >
            {people.map((p) => (
              <Window
                key={p.id}
                name={cell >= 58 ? screenName(p, style).main : ''}
                on={!order || order.get(p.id)! >= off}
                last={Boolean(order) && order!.get(p.id)! >= off && lit <= Math.max(6, people.length * 0.04)}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="castle-tower right" aria-hidden="true" />
    </div>
  )
}

const Window = memo(function Window({ name, on, last }: { name: string; on: boolean; last: boolean }) {
  return (
    <div className={`castle-window ${on ? 'on' : ''} ${last ? 'last' : ''}`}>
      <span style={{ ['--len' as string]: Math.max(5.2, textWidth(name)) }}>{name}</span>
    </div>
  )
})

const embers = Array.from({ length: 36 }, (_, i) => ({
  left: `${(i * 37 + 11) % 100}%`,
  animationDelay: `${((i * 53) % 40) / 10}s`,
  animationDuration: `${5 + ((i * 29) % 50) / 10}s`,
  ['--drift' as string]: `${((i * 71) % 120) - 60}px`,
  ['--s' as string]: `${4 + ((i * 13) % 7)}px`,
})) as CSSProperties[]

function Reveal({
  prize,
  winners,
  style,
  onForfeit,
}: {
  prize: RafflePrize
  winners: RaffleWinner[]
  style: NameStyle
  onForfeit: (w: RaffleWinner) => void
}) {
  const n = winners.length
  const cols = n <= 3 ? n : n === 4 ? 2 : n <= 9 ? 3 : n <= 20 ? 4 : n <= 35 ? 5 : 6
  const names = winners.map((w) => screenName(w, style))
  const longest = Math.max(3, ...names.map((x) => textWidth(x.main)))
  return (
    <div className="draw-reveal" role="status">
      <div className="draw-embers" aria-hidden="true">
        {embers.map((s, i) => (
          <i key={i} style={s} />
        ))}
      </div>
      <p className="draw-reveal-prize">恭喜獲得「{prize.name}」</p>
      <div
        className="draw-names"
        style={{ ['--cols' as string]: cols, ['--rows' as string]: Math.ceil(n / cols), ['--len' as string]: longest }}
      >
        {winners.map((w, i) => (
          <div
            key={w.id}
            className={`draw-name ${w.status === 'forfeited' ? 'gone' : ''}`}
            style={{ animationDelay: `${Math.min(i * 0.09, 1.6)}s` }}
          >
            <strong>{names[i].main}</strong>
            {names[i].sub && n <= 20 && <small>{names[i].sub}</small>}
            {w.status === 'forfeited' ? (
              <em>不在場，名額釋出</em>
            ) : (
              // 一次抽很多人時放不下，改在「抽獎」分頁登記
              n <= 12 && <button onClick={() => onForfeit(w)}>不在場</button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function Board({ prizes, winners, style }: { prizes: RafflePrize[]; winners: RaffleWinner[]; style: NameStyle }) {
  return (
    <div className="draw-board">
      <h2>得獎名單</h2>
      <div className="draw-board-list">
        {prizes.map((p) => {
          const won = winners.filter((w) => w.prize_id === p.id && w.status === 'won')
          return (
            <section key={p.id}>
              <h3>{p.name}</h3>
              <p className={won.length ? '' : 'none'}>{won.length ? won.map((w) => screenName(w, style).main).join('、') : '尚未抽出'}</p>
            </section>
          )
        })}
      </div>
    </div>
  )
}
