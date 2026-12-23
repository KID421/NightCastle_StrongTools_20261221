import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FolderKanban, Pencil, Plus, Presentation, Search, Trash2, X } from 'lucide-react'
import { supabase, type Profile, type Project } from '../lib/supabase'
import { boardsMissing, boardTemplates, deleteBoard, type BoardTemplate, type Whiteboard } from '../lib/boards'
import { formatDateTime } from '../lib/date'
import { nameOf } from '../lib/members'
import { useUI } from '../lib/ui'
import { useAuth } from '../auth/AuthProvider'
import './boards.css'

type ProjectRef = Pick<Project, 'id' | 'name'>

/** 白板列表：「白板」頁列出全部，活動專案的分頁只列那場活動的 */
export default function BoardList({
  projects,
  projectId,
  members,
  heading,
}: {
  projects: ProjectRef[]
  projectId?: string
  members: Profile[]
  heading: React.ReactNode
}) {
  const { profile } = useAuth()
  const { toast, confirm } = useUI()
  const [boards, setBoards] = useState<Whiteboard[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState<Whiteboard | 'new' | null>(null)
  const back = projectId ? `/projects/${projectId}?tab=boards` : '/boards'

  const load = useCallback(async () => {
    let q = supabase.from('whiteboards').select('*').order('updated_at', { ascending: false })
    if (projectId) q = q.eq('project_id', projectId)
    const { data, error } = await q
    setError(error ? (boardsMissing(error) ? '白板還沒啟用，請管理員先在 Supabase 執行 0051_whiteboards' : error.message) : null)
    if (!error) setBoards((data as Whiteboard[]) ?? [])
  }, [projectId])

  useEffect(() => {
    void load()
    // 離開白板時縮圖還在上傳，晚一點再讀一次
    const t = setTimeout(() => void load(), 2500)
    const onFocus = () => document.visibilityState === 'visible' && void load()
    document.addEventListener('visibilitychange', onFocus)
    return () => {
      clearTimeout(t)
      document.removeEventListener('visibilitychange', onFocus)
    }
  }, [load])

  const projectName = useMemo(() => new Map(projects.map((p) => [p.id, p.name])), [projects])
  const term = query.trim().toLowerCase()
  const shown = (boards ?? []).filter(
    (b) => !term || `${b.title} ${projectName.get(b.project_id ?? '') ?? ''}`.toLowerCase().includes(term),
  )

  const remove = async (b: Whiteboard) => {
    const ok = await confirm({
      title: `刪除「${b.title}」？`,
      body: '白板上的所有內容和圖片都會一起刪除，無法復原。',
      danger: true,
      okLabel: '刪除',
    })
    if (!ok) return
    try {
      await deleteBoard(b.id)
      toast(`已刪除「${b.title}」`)
    } catch (e) {
      toast((e as Error).message, 'error')
    }
    void load()
  }

  return (
    <>
      <div className="page-head">
        {heading}
        <button disabled={!boards} onClick={() => setDialog('new')}>
          <Plus size={16} /> 新增白板
        </button>
      </div>
      {!projectId && (boards?.length ?? 0) > 3 && (
        <div className="toolbar">
          <label className="search">
            <Search size={15} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜尋白板或活動" aria-label="搜尋白板" />
          </label>
        </div>
      )}

      {error && <p className="error">{error}</p>}
      {!boards && !error && <div className="skeleton" style={{ height: 220 }} />}
      {boards && shown.length === 0 && (
        <div className="empty-state">
          <Presentation size={28} />
          <strong>{boards.length ? '找不到符合的白板' : '還沒有白板'}</strong>
          {!boards.length && <span>用便利貼、圖形和手繪一起討論，畫布沒有邊界，大家可以同時編輯。</span>}
        </div>
      )}

      <div className="board-grid">
        {shown.map((b) => (
          <article key={b.id} className="board-card">
            <Link to={`/boards/${b.id}`} state={{ back }} className="board-open">
              <span className="board-thumb">
                {b.preview ? <img src={b.preview} alt="" loading="lazy" /> : <Presentation size={34} strokeWidth={1.5} />}
              </span>
              <strong>{b.title}</strong>
              {!projectId && b.project_id && projectName.has(b.project_id) && (
                <span className="board-project">
                  <FolderKanban size={13} /> {projectName.get(b.project_id)}
                </span>
              )}
              <small className="muted">
                {formatDateTime(b.updated_at)}
                {b.updated_by && ` · ${nameOf(members, b.updated_by)}`}
              </small>
            </Link>
            <span className="board-actions">
              <button className="icon-btn" title="改名或換活動" aria-label={`編輯 ${b.title}`} onClick={() => setDialog(b)}>
                <Pencil size={15} />
              </button>
              {(profile?.role === 'admin' || b.created_by === profile?.id) && (
                <button className="icon-btn" title="刪除" aria-label={`刪除 ${b.title}`} onClick={() => void remove(b)}>
                  <Trash2 size={15} />
                </button>
              )}
            </span>
          </article>
        ))}
      </div>

      {dialog && (
        <BoardDialog
          board={dialog === 'new' ? null : dialog}
          projects={projects}
          projectId={projectId}
          back={back}
          onSaved={() => void load()}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  )
}

function BoardDialog({
  board,
  projects,
  projectId,
  back,
  onSaved,
  onClose,
}: {
  board: Whiteboard | null
  projects: ProjectRef[]
  projectId?: string
  back: string
  onSaved: () => void
  onClose: () => void
}) {
  const { toast } = useUI()
  const navigate = useNavigate()
  const [title, setTitle] = useState(board?.title ?? '')
  const [project, setProject] = useState(board ? (board.project_id ?? '') : (projectId ?? ''))
  const [template, setTemplate] = useState<BoardTemplate>('blank')
  const [saving, setSaving] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    const fallback = boardTemplates.find((t) => t.id === template)!
    const row = {
      title: title.trim() || board?.title || (template === 'blank' ? '未命名白板' : fallback.label),
      project_id: project || null,
    }
    const { data, error } = board
      ? await supabase.from('whiteboards').update(row).eq('id', board.id).select('id').single()
      : await supabase.from('whiteboards').insert(row).select('id').single()
    setSaving(false)
    if (error) return toast(error.message, 'error')
    if (!board) return navigate(`/boards/${(data as { id: string }).id}`, { state: { template, back } })
    toast('已儲存')
    onSaved()
    onClose()
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form
        className="modal"
        role="dialog"
        aria-label={board ? '編輯白板' : '新增白板'}
        onSubmit={submit}
        onMouseDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
      >
        <div className="row-left">
          <h3 style={{ flex: 1, margin: 0 }}>{board ? '編輯白板' : '新增白板'}</h3>
          <button type="button" className="icon-btn" aria-label="關閉" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <label className="prop-label" htmlFor="board-name">
          名稱
        </label>
        <input
          id="board-name"
          autoFocus
          maxLength={80}
          placeholder="例：尾牙場地規劃"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <label className="prop-label" htmlFor="board-project">
          屬於哪場活動
        </label>
        <select id="board-project" value={project} onChange={(e) => setProject(e.target.value)}>
          <option value="">不屬於活動</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        {!board && (
          <fieldset>
            <legend className="prop-label">從哪裡開始</legend>
            <div className="board-templates">
              {boardTemplates.map((t) => (
                <label key={t.id} className={template === t.id ? 'on' : ''}>
                  <input type="radio" name="template" checked={template === t.id} onChange={() => setTemplate(t.id)} />
                  <strong>{t.label}</strong>
                  <small className="muted">{t.about}</small>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <div className="modal-actions">
          <span style={{ flex: 1 }} />
          <button type="button" className="ghost" onClick={onClose}>
            取消
          </button>
          <button disabled={saving}>{board ? '儲存' : '建立並開啟'}</button>
        </div>
      </form>
    </div>
  )
}
