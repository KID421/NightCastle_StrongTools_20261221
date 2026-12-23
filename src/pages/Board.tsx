import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Check, CloudAlert, LoaderCircle, Search, StickyNote } from 'lucide-react'
import { CaptureUpdateAction, convertToExcalidrawElements, Excalidraw, MainMenu } from '@excalidraw/excalidraw'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import type { OrderedExcalidrawElement } from '@excalidraw/excalidraw/element/types'
import '@excalidraw/excalidraw/index.css'
import './board/board.css'
import { supabase } from '../lib/supabase'
import { boardsMissing, type BoardTemplate, type Whiteboard } from '../lib/boards'
import { useMembers } from '../lib/members'
import { useUI } from '../lib/ui'
import { useAuth } from '../auth/AuthProvider'
import Avatar from '../components/Avatar'
import { BoardSync, peerColor, type SaveState } from './board/sync'
import { FONT, INK, sticky, STICKY, stickyColors, templateElements } from './board/templates'

const THEME_KEY = 'nc_board_theme'
type Loaded = { board: Pick<Whiteboard, 'id' | 'title' | 'project_id'>; elements: readonly OrderedExcalidrawElement[]; sync: BoardSync }

/** 單一白板，整個畫面都是畫布 */
export default function Board() {
  const { id = '' } = useParams()
  const { profile } = useAuth()
  const { toast } = useUI()
  const members = useMembers()
  const navigate = useNavigate()
  const location = useLocation()
  const from = location.state as { template?: BoardTemplate; back?: string } | null
  const template = useRef(from?.template)
  const [back] = useState(from?.back ?? '/boards')

  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [save, setSave] = useState<SaveState>('saved')
  const [realtime, setRealtime] = useState(true)
  const [peers, setPeers] = useState<{ id: string; userId: string }[]>([])
  const api = useRef<ExcalidrawImperativeAPI | null>(null)
  const meId = profile?.id ?? ''

  useEffect(() => {
    if (!meId) return
    let alive = true
    const sync = new BoardSync(id, meId, {
      onSave: (s) => alive && setSave(s),
      onPeers: (p) => alive && setPeers(p),
      onRealtime: (ok) => alive && setRealtime(ok),
      onError: (text) => alive && toast(text, 'error'),
    })
    setLoaded(null)
    setError(null)
    setSave('saved')
    void (async () => {
      const { data, error } = await supabase.from('whiteboards').select('id, title, project_id').eq('id', id).maybeSingle()
      if (error || !data) {
        if (alive) setError(boardsMissing(error) ? '白板還沒啟用，請管理員先在 Supabase 執行 0051_whiteboards' : (error?.message ?? '找不到這個白板，可能已經被刪除'))
        return
      }
      try {
        const elements = await sync.load()
        if (alive) setLoaded({ board: data as Loaded['board'], elements, sync })
      } catch (e) {
        if (alive) setError((e as { message?: string }).message ?? '讀取失敗')
      }
    })()
    return () => {
      alive = false
      api.current = null
      sync.dispose()
    }
  }, [id, meId, toast])

  const names = useMemo(
    () => new Map(members.map((m) => [m.id, m.display_name ?? '夥伴'])),
    [members],
  )
  useEffect(() => loaded?.sync.setNames(names), [loaded, names])

  useEffect(() => {
    if (!loaded) return
    const before = document.title
    document.title = `${loaded.board.title}｜白板`
    return () => {
      document.title = before
    }
  }, [loaded])

  const ready = useCallback(
    (x: ExcalidrawImperativeAPI) => {
      api.current = x
      if (!loaded) return
      // 這時畫布剛掛上，等它讀完初始內容再開始同步
      setTimeout(() => {
        if (api.current !== x) return
        const wanted = template.current
        template.current = undefined
        if (wanted && wanted !== 'blank' && !loaded.elements.length) {
          x.updateScene({ elements: templateElements(wanted), captureUpdate: CaptureUpdateAction.NEVER })
          x.scrollToContent(undefined, { fitToViewport: true, viewportZoomFactor: 0.75 })
        } else if (loaded.elements.length) {
          // 打開時看得到全部內容，手機上也是
          x.scrollToContent(undefined, { fitToContent: true, animate: false })
        }
        loaded.sync.start(x)
      }, 0)
      // 範本只用一次，重新整理不要再放
      if (template.current) navigate(location.pathname, { replace: true, state: { back } })
    },
    [loaded, navigate, location.pathname, back],
  )

  const rename = async (title: string) => {
    if (!loaded) return
    const next = title.trim()
    if (!next || next === loaded.board.title) return
    const { data, error } = await supabase.from('whiteboards').update({ title: next }).eq('id', id).select('id')
    if (error || !data?.length) return toast(error?.message ?? '這個白板已經被刪除', 'error')
    setLoaded({ ...loaded, board: { ...loaded.board, title: next } })
  }

  const addSticky = (color: string) => {
    const x = api.current
    if (!x) return
    const s = x.getAppState()
    let left = s.width / 2 / s.zoom.value - s.scrollX - STICKY / 2
    let top = s.height / 2 / s.zoom.value - s.scrollY - STICKY / 2
    const all = x.getSceneElements()
    // 同一個位置已經有便利貼就往旁邊錯開
    while (all.some((e) => Math.abs(e.x - left) < 12 && Math.abs(e.y - top) < 12)) {
      left += 28
      top += 28
    }
    const [note] = convertToExcalidrawElements([sticky(left, top, color)])
    x.updateScene({
      elements: [...x.getSceneElementsIncludingDeleted(), note],
      appState: { selectedElementIds: { [note.id]: true }, currentItemFontFamily: FONT, currentItemStrokeColor: INK },
      captureUpdate: CaptureUpdateAction.IMMEDIATELY,
    })
    x.setActiveTool({ type: 'selection' })
    // 選取後按 Enter 就是開始打字
    ;(document.activeElement as HTMLElement | null)?.blur()
    setTimeout(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })), 60)
  }

  if (error || save === 'gone') {
    return (
      <div className="center-card">
        <h1>打不開白板</h1>
        <p className="muted">{save === 'gone' ? '這個白板剛剛被刪除了' : error}</p>
        <Link to={back} className="link">
          回到白板列表
        </Link>
      </div>
    )
  }

  return (
    <div className="board-page">
      <header className="board-bar">
        <Link to={back} className="icon-btn" aria-label="離開白板" title="離開白板">
          <ArrowLeft size={18} />
        </Link>
        {loaded && (
          <input
            key={loaded.board.title}
            className="board-title"
            aria-label="白板名稱"
            defaultValue={loaded.board.title}
            maxLength={80}
            onBlur={(e) => {
              if (!e.target.value.trim()) e.target.value = loaded.board.title
              void rename(e.target.value)
            }}
            onKeyDown={(e) => e.key === 'Enter' && !e.nativeEvent.isComposing && e.currentTarget.blur()}
          />
        )}
        <SaveBadge state={save} />
        <span className="board-gap" />
        <div className="board-notes" role="group" aria-label="新增便利貼">
          <StickyNote size={16} aria-hidden />
          <span className="board-notes-label">便利貼</span>
          {stickyColors.map((c) => (
            <button
              key={c.value}
              className="board-note"
              style={{ background: c.value }}
              title={`新增${c.name}便利貼`}
              aria-label={`新增${c.name}便利貼`}
              disabled={!loaded}
              onClick={() => addSticky(c.value)}
            />
          ))}
        </div>
        <div className="board-people">
          {peers.map((p) => {
            const m = members.find((x) => x.id === p.userId)
            const name = m?.display_name ?? '夥伴'
            return (
              <button
                key={p.id}
                className="board-person"
                style={{ '--pc': peerColor(p.userId) } as CSSProperties}
                title={`${name} 正在編輯，點一下移到對方的位置`}
                aria-label={`移到 ${name} 的位置`}
                onClick={() => {
                  if (!loaded?.sync.goTo(p.id)) toast(`${name} 還沒移動過游標`, 'info')
                }}
              >
                <Avatar profile={m} size={26} />
              </button>
            )
          })}
        </div>
      </header>
      {!realtime && <p className="board-warn">看不到別人的即時修改：請管理員在 Supabase 執行 0051_whiteboards。你的內容仍會儲存。</p>}
      <div className="board-stage">
        {!loaded && <div className="board-loading">載入白板…</div>}
        {loaded && (
          <Excalidraw
            key={loaded.board.id}
            langCode="zh-TW"
            name={loaded.board.title}
            isCollaborating
            handleKeyboardGlobally
            aiEnabled={false}
            excalidrawAPI={ready}
            initialData={{
              elements: loaded.elements,
              appState: {
                theme: localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light',
                currentItemFontFamily: FONT,
                currentItemRoughness: 0,
                currentItemStrokeColor: INK,
              },
              scrollToContent: true,
            }}
            UIOptions={{
              canvasActions: { loadScene: false, saveToActiveFile: false, clearCanvas: false, changeViewBackgroundColor: false },
            }}
            onChange={(els, state, files) => {
              if (state.theme !== (localStorage.getItem(THEME_KEY) ?? 'light')) localStorage.setItem(THEME_KEY, state.theme)
              loaded.sync.onChange(els, state, files)
            }}
            onPointerUpdate={({ pointer, button }) => loaded.sync.onPointer(pointer, button)}
          >
            <MainMenu>
              <MainMenu.DefaultItems.SaveAsImage />
              <MainMenu.DefaultItems.Export />
              <MainMenu.Item
                icon={<Search size={16} />}
                shortcut="Ctrl+F"
                onSelect={() => api.current?.toggleSidebar({ name: 'default', tab: 'search', force: true })}
              >
                尋找文字
              </MainMenu.Item>
              <MainMenu.DefaultItems.Help />
              <MainMenu.Separator />
              <MainMenu.DefaultItems.ToggleTheme />
            </MainMenu>
          </Excalidraw>
        )}
      </div>
    </div>
  )
}

function SaveBadge({ state }: { state: SaveState }) {
  const [Icon, text] =
    state === 'saving'
      ? ([LoaderCircle, '儲存中…'] as const)
      : state === 'error'
        ? ([CloudAlert, '還沒存到，重試中'] as const)
        : ([Check, '已儲存'] as const)
  return (
    <span className={`board-save ${state}`} role="status" title={text}>
      <Icon size={14} /> <span>{text}</span>
    </span>
  )
}
