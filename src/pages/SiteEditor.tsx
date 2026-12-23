import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  History,
  Layers,
  Loader2,
  Monitor,
  Plus,
  Redo2,
  RefreshCw,
  Rocket,
  Settings2,
  Smartphone,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { formatDateTime } from '../lib/date'
import { useDragSort } from '../lib/dragSort'
import { hydrateImages, stripSignedSrc, toHtml } from '../lib/richtext'
import { PHOTO_BUCKET, useSignedUrls } from '../lib/receipts'
import {
  createBlock,
  customTypes,
  defaultBlocks,
  isBuiltin,
  newId,
  normalizeBlocks,
  sameBlocks,
  withSiteText,
  type Block,
  type CustomType,
} from '../lib/site'
import { useUI } from '../lib/ui'
import Drawer from '../components/Drawer'
import RichEditor from '../components/RichEditor'
import SortHandle from '../components/SortHandle'
import { useSiteData, useSiteDiscord } from './public/Site'
import BlockView, { siteImages } from './public/SiteBlocks'
import Inspector from './site-editor/Inspector'
import { blockInfo } from './site-editor/blockInfo'
import { useBlocks } from './site-editor/useBlocks'
import { useDraft } from './site-editor/useDraft'
import './site-editor/editor.css'

const DRAG_TYPE = 'application/x-nc-block'

/** 文字區塊選取時換成圖文編輯器 */
function RichBlock({ html, onChange }: { html: string; onChange: (html: string) => void }) {
  const { toast } = useUI()
  const [initial, setInitial] = useState<string | null>(null)
  const first = useRef(html)
  useEffect(() => {
    let alive = true
    void hydrateImages(toHtml(first.current), PHOTO_BUCKET).then((h) => alive && setInitial(h))
    return () => {
      alive = false
    }
  }, [])
  if (initial === null) return <div className="skeleton" style={{ height: 160 }} />
  return (
    <div data-edit-ui>
      <RichEditor
        initialHtml={initial}
        bucket={PHOTO_BUCKET}
        folder="site"
        placeholder="開始寫…「## 」變標題、「- 」變清單，也能貼上圖片或 YouTube 網址"
        onChange={(h) => onChange(h ? stripSignedSrc(h) : '')}
        onUploaded={() => {}}
        onError={(m) => toast(m, 'error')}
      />
    </div>
  )
}

interface Version {
  id: number
  blocks: unknown
  published_at: string
  profiles: { display_name: string | null } | null
}

/** 官網可視化編輯器（0048，只有管理員）：直接在畫面上改字、拖曳區塊，草稿自動儲存，按發布才會公開 */
export default function SiteEditor() {
  const { toast, confirm } = useUI()
  const navigate = useNavigate()
  const { data, error: siteError } = useSiteData()
  const discord = useSiteDiscord()
  const ed = useBlocks()
  const { blocks, change, patch, move, reset, undo, redo } = ed
  const draft = useDraft(blocks)
  const { start } = draft
  const [live, setLive] = useState<Block[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [selected, setSelected] = useState<string | null>(null)
  const [tab, setTab] = useState<'list' | 'add'>('list')
  /** 手機版一次只開一個面板 */
  const [panel, setPanel] = useState<'left' | 'right' | null>(null)
  const [preview, setPreview] = useState<'desktop' | 'mobile' | null>(null)
  const [versions, setVersions] = useState<Version[] | null>(null)
  const [showVersions, setShowVersions] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const [dropAt, setDropAt] = useState<number | null>(null)
  const canvas = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    const [site, row] = await Promise.all([
      supabase.rpc('public_site'),
      supabase.from('site_layouts').select('draft,published,rev').eq('id', 'home').maybeSingle(),
    ])
    const r = row.data as { draft: unknown; published: unknown; rev: number } | null
    if (site.error || row.error || !r) {
      const missing = ['PGRST205', '42P01'].includes(row.error?.code ?? '')
      setLoadError(missing ? '請先在 Supabase 執行 0048_site_editor 的 SQL。' : (row.error ?? site.error)?.message ?? '讀取不到官網排版。')
      return
    }
    const now = withSiteText(normalizeBlocks(r.published), site.data as NonNullable<typeof data>)
    const list = r.draft ? normalizeBlocks(r.draft) : now
    setLoadError('')
    setLive(now)
    reset(list)
    start(list, r.rev)
  }, [reset, start])

  useEffect(() => {
    document.title = '編輯官網｜夜城'
    void load()
  }, [load])

  const urls = useSignedUrls(useMemo(() => siteImages(data, blocks), [data, blocks]), PHOTO_BUCKET)
  const dirty = useMemo(() => Boolean(live) && !sameBlocks(live, blocks), [live, blocks])
  const block = blocks.find((b) => b.id === selected)

  const show = (id: string) => {
    setSelected(id)
    requestAnimationFrame(() =>
      canvas.current?.querySelector(`[data-block="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }),
    )
  }

  const insert = (b: Block, at?: number) => {
    const sel = blocks.findIndex((x) => x.id === selected)
    const i = at ?? (sel < 0 ? blocks.length : sel + 1)
    change((list) => [...list.slice(0, i), b, ...list.slice(i)])
    show(b.id)
    setPanel(null)
  }
  const remove = (b: Block) => {
    change((list) => list.filter((x) => x.id !== b.id))
    setSelected(null)
    toast(`已刪除「${blockInfo[b.type].label}」`, 'info', { label: '復原', run: undo })
  }
  const duplicate = (b: Block, i: number) =>
    insert({ ...b, id: newId(), items: b.items?.map((x) => ({ ...x, id: newId() })) }, i + 1)
  const toggle = (b: Block) => patch(b.id, { hidden: b.hidden ? undefined : true })
  const step = (i: number, d: -1 | 1) => {
    if (i + d < 0 || i + d >= blocks.length) return
    move(i, d < 0 ? i - 1 : i + 2)
    show(blocks[i].id)
  }

  const canvasSort = useDragSort(blocks.length, move)
  const listSort = useDragSort(blocks.length, move)

  // 從左側把新區塊拖進畫面
  const isNewBlock = (e: DragEvent) => e.dataTransfer.types.includes(DRAG_TYPE)
  const onDragOver = (e: DragEvent) => {
    if (!isNewBlock(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    const els = [...(canvasSort.listRef.current?.querySelectorAll<HTMLElement>(':scope > [data-sort-item]') ?? [])]
    const at = els.findIndex((el) => {
      const r = el.getBoundingClientRect()
      return e.clientY < r.top + r.height / 2
    })
    setDropAt(at < 0 ? els.length : at)
  }
  const onDrop = (e: DragEvent) => {
    if (!isNewBlock(e)) return
    e.preventDefault()
    const type = e.dataTransfer.getData(DRAG_TYPE) as CustomType
    if (customTypes.includes(type)) insert(createBlock(type), dropAt ?? undefined)
    setDropAt(null)
  }
  const dropClass = (i: number) =>
    dropAt === i ? 'sort-before' : dropAt === blocks.length && i === blocks.length - 1 ? 'sort-after' : ''

  // Ctrl+Z：正在打字時交給瀏覽器
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || !(e.ctrlKey || e.metaKey)) return
      const k = e.key.toLowerCase()
      if (k === 'z' && !e.shiftKey) undo()
      else if (k === 'y' || (k === 'z' && e.shiftKey)) redo()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo])

  // 畫面上的連結與按鈕不會真的跳走，點了就是選取那個區塊
  const onCanvasClick = (e: MouseEvent, id: string) => {
    setSelected(id)
    const t = e.target as HTMLElement
    if (t.closest('[data-edit-ui]') || !t.closest('a, button')) return
    e.preventDefault()
    e.stopPropagation()
  }

  const publish = async () => {
    setPublishing(true)
    const list = blocks
    if (await draft.publish(list)) {
      // 名稱清空時伺服器會保留原本的名稱
      setLive(list)
      setVersions(null)
      toast('已發布，訪客現在就看得到', 'success', { label: '看官網', run: () => navigate('/site') })
    }
    setPublishing(false)
  }

  const leave = async () => {
    if (draft.state === 'conflict' || (await draft.save(blocks))) return navigate('/site')
    if (await confirm({ title: '草稿還沒存好', body: '現在離開會失去最後的修改。', danger: true, okLabel: '離開' })) navigate('/site')
  }

  const openPreview = async () => {
    if (await draft.save(blocks)) setPreview('desktop')
    else toast('草稿沒有存成功，先不能預覽', 'error')
  }

  const openVersions = async () => {
    setShowVersions(true)
    const { data, error } = await supabase
      .from('site_layout_versions')
      .select('id,blocks,published_at,profiles(display_name)')
      .order('id', { ascending: false })
    if (error) toast(error.message, 'error')
    else setVersions(data as unknown as Version[])
  }
  /** 換成另一份內容，只改草稿，可以復原 */
  const use = (list: Block[], text: string) => {
    change(() => list, { replace: true })
    setSelected(null)
    setShowVersions(false)
    toast(text, 'info', { label: '復原', run: undo })
  }

  if (loadError || siteError) {
    return (
      <div className="center-card">
        <h1>還不能編輯官網</h1>
        <p className="muted">{loadError || '讀取官網資料失敗，請重新整理。'}</p>
        <button className="ghost" onClick={() => navigate('/site')}>
          <ArrowLeft size={16} /> 回官網
        </button>
      </div>
    )
  }
  if (!data || !live) return <div className="center-card">載入中…</div>

  const status =
    draft.state === 'conflict'
      ? '內容已在別處更新'
      : draft.state === 'error'
        ? '草稿沒存成功，會自動重試'
        : draft.state === 'saving'
          ? '儲存中…'
          : dirty
            ? '草稿已儲存，還沒發布'
            : '和官網上的內容相同'

  return (
    <div className="se">
      <header className="se-top">
        <button className="ghost small" onClick={() => void leave()} aria-label="回官網">
          <ArrowLeft size={15} /> <span className="se-wide">官網</span>
        </button>
        <span className={`se-status ${draft.state}`} role="status" title={draft.state === 'error' ? draft.error : undefined}>
          {status}
        </span>
        <span className="rt-grow" />
        <button className="icon-btn" title="復原" aria-label="復原" disabled={!ed.canUndo} onClick={undo}>
          <Undo2 size={17} />
        </button>
        <button className="icon-btn" title="重做" aria-label="重做" disabled={!ed.canRedo} onClick={redo}>
          <Redo2 size={17} />
        </button>
        <button className="icon-btn" title="歷史版本" aria-label="歷史版本" onClick={() => void openVersions()}>
          <History size={17} />
        </button>
        <button className="ghost small" onClick={() => void openPreview()} aria-label="預覽">
          <Eye size={15} /> <span className="se-wide">預覽</span>
        </button>
        <button className="small" disabled={!dirty || publishing || draft.state === 'conflict'} onClick={() => void publish()}>
          {publishing ? <Loader2 size={15} className="spin" /> : <Rocket size={15} />} 發布
        </button>
      </header>

      {draft.state === 'conflict' && (
        <div className="se-alert">
          另一位管理員或另一個分頁剛改過官網，為了不蓋掉對方的內容，已停止儲存。
          <button className="small" onClick={() => void load()}>
            <RefreshCw size={14} /> 載入最新內容
          </button>
        </div>
      )}

      <div className="se-body">
        <aside className={`se-left ${panel === 'left' ? 'open' : ''}`}>
          <div className="tabs">
            <button className={tab === 'list' ? 'on' : ''} onClick={() => setTab('list')}>
              <Layers size={15} /> 區塊
            </button>
            <button className={tab === 'add' ? 'on' : ''} onClick={() => setTab('add')}>
              <Plus size={15} /> 新增
            </button>
          </div>
          {tab === 'list' ? (
            <div className="se-list" ref={listSort.listRef}>
              {blocks.map((b, i) => {
                const info = blockInfo[b.type]
                const name = !isBuiltin(b.type) && b.title ? b.title : info.label
                return (
                  <div
                    key={b.id}
                    data-sort-item
                    className={`se-row ${b.id === selected ? 'on' : ''} ${b.hidden ? 'off' : ''} ${listSort.itemClass(i)}`}
                  >
                    <SortHandle size={15} {...listSort.handleProps(i)} />
                    <button type="button" className="se-row-name" onClick={() => (show(b.id), setPanel(null))}>
                      <info.icon size={15} /> <span>{name}</span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      title={b.hidden ? '顯示' : '隱藏'}
                      aria-label={`${b.hidden ? '顯示' : '隱藏'}${name}`}
                      onClick={() => toggle(b)}
                    >
                      {b.hidden ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                )
              })}
            </div>
          ) : (
            <>
              <p className="muted small-text">點一下加在選取的區塊下方，或直接拖到畫面上。</p>
              <div className="se-palette">
                {customTypes.map((t) => {
                  const info = blockInfo[t]
                  return (
                    <button
                      key={t}
                      type="button"
                      draggable
                      title={info.hint}
                      onDragStart={(e) => {
                        e.dataTransfer.setData(DRAG_TYPE, t)
                        e.dataTransfer.effectAllowed = 'copy'
                      }}
                      onDragEnd={() => setDropAt(null)}
                      onClick={() => insert(createBlock(t))}
                    >
                      <info.icon size={20} />
                      {info.label}
                    </button>
                  )
                })}
              </div>
            </>
          )}
        </aside>

        <div
          className="se-canvas"
          ref={canvas}
          onDragOver={onDragOver}
          onDrop={onDrop}
          onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDropAt(null)}
        >
          <div className="site">
            <main className="site-main" ref={canvasSort.listRef}>
              {blocks.map((b, i) => {
                const on = b.id === selected
                const label = blockInfo[b.type].label
                return (
                  <div
                    key={b.id}
                    data-sort-item
                    data-block={b.id}
                    className={`se-block ${on ? 'on' : ''} ${b.hidden ? 'off' : ''} ${canvasSort.itemClass(i) || dropClass(i)}`}
                    onClickCapture={(e) => onCanvasClick(e, b.id)}
                    onFocusCapture={() => setSelected(b.id)}
                  >
                    <div className="se-bar" data-edit-ui role="toolbar" aria-label={`${label}的工具`}>
                      <SortHandle size={16} {...canvasSort.handleProps(i)} />
                      <span>
                        {label}
                        {b.hidden && '（已隱藏）'}
                      </span>
                      <button title="往上移" aria-label={`${label}往上移`} disabled={i === 0} onClick={() => step(i, -1)}>
                        <ArrowUp size={15} />
                      </button>
                      <button
                        title="往下移"
                        aria-label={`${label}往下移`}
                        disabled={i === blocks.length - 1}
                        onClick={() => step(i, 1)}
                      >
                        <ArrowDown size={15} />
                      </button>
                      <button
                        title="在下方新增區塊"
                        aria-label={`在${label}下方新增區塊`}
                        onClick={() => {
                          setSelected(b.id)
                          setTab('add')
                          setPanel('left')
                        }}
                      >
                        <Plus size={15} />
                      </button>
                      <button
                        title={b.hidden ? '顯示' : '隱藏'}
                        aria-label={`${b.hidden ? '顯示' : '隱藏'}${label}`}
                        onClick={() => toggle(b)}
                      >
                        {b.hidden ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                      {!isBuiltin(b.type) && (
                        <>
                          <button title="複製" aria-label={`複製${label}`} onClick={() => duplicate(b, i)}>
                            <Copy size={15} />
                          </button>
                          <button title="刪除" aria-label={`刪除${label}`} onClick={() => remove(b)}>
                            <Trash2 size={15} />
                          </button>
                        </>
                      )}
                    </div>
                    <BlockView
                      block={b}
                      afterHero={blocks[i - 1]?.type === 'hero'}
                      data={data}
                      discord={discord}
                      urls={urls}
                      edit={{
                        name: label,
                        patch: (p, field) => patch(b.id, p, field),
                        rich:
                          b.type === 'text' && on ? (
                            <RichBlock
                              key={`${b.id}-${ed.epoch}`}
                              html={b.html ?? ''}
                              onChange={(html) => patch(b.id, { html }, 'html')}
                            />
                          ) : null,
                      }}
                    />
                  </div>
                )
              })}
            </main>
          </div>
        </div>

        <aside className={`se-right ${panel === 'right' ? 'open' : ''}`}>
          {block ? (
            <Inspector
              block={block}
              patch={(p, field) => patch(block.id, p, field)}
              onMove={(d) => step(blocks.indexOf(block), d)}
            />
          ) : (
            <div className="se-tips muted">
              <strong>怎麼編輯</strong>
              <p>點畫面上的文字就能直接改。拖曳區塊右上角的把手，或左側清單，就能調整順序。</p>
              <p>修改會自動存成草稿，按「發布」之後訪客才看得到。</p>
              <p>Discord 等連結在「通知設定」頁的「公開官網」修改。</p>
            </div>
          )}
        </aside>
      </div>

      <nav className="se-mobile">
        <button className={panel === 'left' ? 'on' : ''} onClick={() => setPanel(panel === 'left' ? null : 'left')}>
          <Layers size={18} /> 區塊
        </button>
        <button className={panel === 'right' ? 'on' : ''} onClick={() => setPanel(panel === 'right' ? null : 'right')}>
          <Settings2 size={18} /> 設定
        </button>
      </nav>

      {preview && (
        <div className="se-preview" role="dialog" aria-label="預覽">
          <header>
            <strong>草稿預覽</strong>
            <div className="seg">
              <button className={preview === 'desktop' ? 'on' : ''} aria-label="電腦" onClick={() => setPreview('desktop')}>
                <Monitor size={15} /> 電腦
              </button>
              <button className={preview === 'mobile' ? 'on' : ''} aria-label="手機" onClick={() => setPreview('mobile')}>
                <Smartphone size={15} /> 手機
              </button>
            </div>
            <button className="icon-btn" aria-label="關閉預覽" onClick={() => setPreview(null)}>
              <X size={18} />
            </button>
          </header>
          <iframe className={preview} title="官網草稿預覽" src={`${window.location.pathname}#/site?preview=1`} />
        </div>
      )}

      {showVersions && (
        <Drawer title="歷史版本" onClose={() => setShowVersions(false)}>
          <p className="muted small-text">選一個版本會放進草稿，確認後再按「發布」。最多保留最近 20 次發布。</p>
          <div className="se-versions">
            {versions === null ? (
              <div className="skeleton" style={{ height: 120 }} />
            ) : (
              versions.map((v, i) => (
                <button key={v.id} className="ghost" onClick={() => use(normalizeBlocks(v.blocks), '已放進草稿')}>
                  <span>{formatDateTime(v.published_at)}</span>
                  <small className="muted">
                    {v.profiles?.display_name ?? '管理員'}
                    {i === 0 && '・目前上線'}
                  </small>
                </button>
              ))
            )}
            <button className="ghost" onClick={() => use(withSiteText(defaultBlocks(), data), '已恢復預設排版')}>
              <span>預設排版</span>
              <small className="muted">不含自訂區塊</small>
            </button>
          </div>
        </Drawer>
      )}
    </div>
  )
}
