import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { BookOpen, ChevronLeft, ChevronRight, Images, Pencil, PenLine, Trash2, X } from 'lucide-react'
import { supabase, type Profile, type Project, type ProjectPost } from '../../lib/supabase'
import { PHOTO_BUCKET, removeReceipts, useSignedUrls } from '../../lib/receipts'
import { useRealtime } from '../../lib/realtime'
import { useUI } from '../../lib/ui'
import { ymd } from '../../lib/date'
import Avatar from '../../components/Avatar'
import Drawer from '../../components/Drawer'
import ReceiptsField from '../../components/ReceiptsField'
import EmojiPicker from '../../components/EmojiPicker'

const weekdays = ['日', '一', '二', '三', '四', '五', '六']

function longDate(s: string) {
  const d = new Date(`${s}T00:00:00`)
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}（${weekdays[d.getDay()]}）`
}

/** 活動日誌：像部落格一樣用照片和文字記錄活動 */
export default function PostsTab({
  project,
  members,
  meId,
  isAdmin,
}: {
  project: Project
  members: Profile[]
  meId: string | undefined
  isAdmin: boolean
}) {
  const { toast, confirm } = useUI()
  const [posts, setPosts] = useState<ProjectPost[] | null>(null)
  const [editing, setEditing] = useState<Partial<ProjectPost> | null>(null)
  const [viewer, setViewer] = useState<{ photos: string[]; index: number } | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('project_posts')
      .select('*')
      .eq('project_id', project.id)
      .order('happened_on', { ascending: false })
      .order('created_at', { ascending: false })
    if (error) {
      toast(error.message, 'error')
      setPosts([])
    } else setPosts(data as ProjectPost[])
  }, [project.id, toast])

  useEffect(() => {
    void load()
  }, [load])
  useRealtime('project_posts', load)

  const allPhotos = useMemo(() => (posts ?? []).flatMap((p) => p.photos), [posts])
  const urls = useSignedUrls(allPhotos, PHOTO_BUCKET)
  const photoCount = allPhotos.length

  const canEdit = (p: ProjectPost) => isAdmin || p.author_id === meId

  const remove = async (p: ProjectPost) => {
    const ok = await confirm({
      title: '刪除這篇日誌？',
      body: `「${p.title}」和裡面的 ${p.photos.length} 張照片會一起刪除，無法復原。`,
      danger: true,
      okLabel: '刪除',
    })
    if (!ok) return
    const { error } = await supabase.from('project_posts').delete().eq('id', p.id)
    if (error) return toast(error.message, 'error')
    removeReceipts(p.photos, PHOTO_BUCKET).catch(() => {})
    setEditing(null)
    toast('已刪除日誌')
    void load()
  }

  return (
    <div className="posts">
      <div className="section-head">
        <div>
          <h2>活動日誌</h2>
          <span className="muted small-text">{posts ? `${posts.length} 篇・${photoCount} 張照片` : '載入中…'}</span>
        </div>
        <button onClick={() => setEditing({ happened_on: ymd(new Date()), photos: [] })}>
          <PenLine size={15} /> 寫日誌
        </button>
      </div>

      {posts === null && <div className="skeleton" style={{ height: 220 }} />}

      {posts?.length === 0 && (
        <div className="empty-state">
          <BookOpen size={28} className="muted" />
          <strong>還沒有日誌</strong>
          <span className="muted">籌備過程、活動當天的照片和心得都可以記在這裡，之後回顧或做成果報告都方便。</span>
          <button onClick={() => setEditing({ happened_on: ymd(new Date()), photos: [] })}>
            <PenLine size={15} /> 寫第一篇
          </button>
        </div>
      )}

      <div className="post-list">
        {posts?.map((p) => {
          const author = members.find((m) => m.id === p.author_id)
          const shown = p.photos.slice(0, 5)
          const more = p.photos.length - shown.length
          return (
            <article key={p.id} className="post-card">
              <div className="post-date">{longDate(p.happened_on)}</div>
              <header className="post-head">
                <h3>{p.title}</h3>
                {canEdit(p) && (
                  <button className="icon-btn" aria-label="編輯日誌" onClick={() => setEditing(p)}>
                    <Pencil size={15} />
                  </button>
                )}
              </header>
              <div className="post-author muted small-text">
                <Avatar profile={author} size={18} /> {author?.display_name ?? '已離開的夥伴'}
                {p.updated_at.slice(0, 16) !== p.created_at.slice(0, 16) && <span>・已編輯</span>}
              </div>
              {p.photos.length > 0 && (
                <div className={`post-photos n${Math.min(p.photos.length, 5)}`}>
                  {shown.map((path, i) => (
                    <button
                      key={path}
                      type="button"
                      className="post-photo"
                      aria-label={`看第 ${i + 1} 張照片`}
                      onClick={() => setViewer({ photos: p.photos, index: i })}
                    >
                      {urls[path] ? <img src={urls[path]} alt="" loading="lazy" /> : <span className="skeleton" />}
                      {i === shown.length - 1 && more > 0 && <span className="post-more">+{more}</span>}
                    </button>
                  ))}
                </div>
              )}
              {p.body && <div className="post-body">{p.body}</div>}
            </article>
          )
        })}
      </div>

      {editing && (
        <PostDrawer
          key={editing.id ?? 'new'}
          post={editing}
          projectId={project.id}
          onClose={() => setEditing(null)}
          onDelete={editing.id ? () => remove(editing as ProjectPost) : undefined}
          onSaved={(msg) => {
            setEditing(null)
            toast(msg)
            void load()
          }}
        />
      )}

      {viewer && <Gallery photos={viewer.photos} start={viewer.index} urls={urls} onClose={() => setViewer(null)} />}
    </div>
  )
}

function PostDrawer({
  post,
  projectId,
  onClose,
  onDelete,
  onSaved,
}: {
  post: Partial<ProjectPost>
  projectId: string
  onClose: () => void
  onDelete?: () => void
  onSaved: (msg: string) => void
}) {
  const [postId] = useState(() => post.id ?? crypto.randomUUID())
  const [title, setTitle] = useState(post.title ?? '')
  const [date, setDate] = useState(post.happened_on ?? ymd(new Date()))
  const [body, setBody] = useState(post.body ?? '')
  const original = post.photos ?? []
  const [photos, setPhotos] = useState<string[]>(original)
  const [uploaded, setUploaded] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLTextAreaElement>(null)

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return setError('請輸入標題')
    setSaving(true)
    const row = { title: title.trim(), happened_on: date, body: body.trim(), photos }
    const { error } = post.id
      ? await supabase.from('project_posts').update(row).eq('id', post.id)
      : await supabase.from('project_posts').insert({ ...row, id: postId, project_id: projectId })
    setSaving(false)
    if (error) return setError(error.message)
    const dropped = [...original, ...uploaded].filter((p) => !photos.includes(p))
    removeReceipts(dropped, PHOTO_BUCKET).catch(() => {})
    onSaved(post.id ? '已更新日誌' : '已發布日誌')
  }

  const cancel = () => {
    removeReceipts(uploaded, PHOTO_BUCKET).catch(() => {})
    onClose()
  }

  return (
    <Drawer
      title={post.id ? '編輯日誌' : '寫日誌'}
      onClose={cancel}
      footer={
        <>
          {onDelete && (
            <button className="ghost danger" type="button" onClick={onDelete}>
              <Trash2 size={15} /> 刪除
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button className="ghost" type="button" onClick={cancel}>
            取消
          </button>
          <button type="submit" form="post-form" disabled={saving}>
            {saving ? '儲存中…' : post.id ? '儲存' : '發布'}
          </button>
        </>
      }
    >
      <form id="post-form" className="txn-form" onSubmit={save}>
        <div className="with-emoji">
          <input
            ref={titleRef}
            className="title-input"
            autoFocus={!post.id}
            maxLength={120}
            placeholder="標題，例：Day 1 抵達宜蘭 🚌"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <EmojiPicker size={18} target={titleRef} value={title} onInsert={setTitle} />
        </div>
        <div className="props">
          <span className="prop-label">日期</span>
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </div>
        <ReceiptsField
          txnId={`${projectId}/${postId}`}
          bucket={PHOTO_BUCKET}
          label="照片"
          hint="可一次選多張；電腦也能拖曳或貼上。會自動壓縮。"
          paths={photos}
          onChange={setPhotos}
          onUploaded={(p) => setUploaded((u) => [...u, p])}
          readOnly={false}
          onError={setError}
        />
        <span className="prop-label">內容</span>
        <div className="with-emoji overlay">
          <textarea
            ref={bodyRef}
            className="post-editor"
            rows={12}
            maxLength={20000}
            placeholder="今天發生了什麼？心得、花絮、感謝誰…"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <EmojiPicker target={bodyRef} value={body} onInsert={setBody} />
        </div>
        {error && <p className="error">{error}</p>}
      </form>
    </Drawer>
  )
}

function Gallery({
  photos,
  start,
  urls,
  onClose,
}: {
  photos: string[]
  start: number
  urls: Record<string, string>
  onClose: () => void
}) {
  const [i, setI] = useState(start)
  const go = useCallback((d: number) => setI((x) => (x + d + photos.length) % photos.length), [photos.length])
  const touchX = useRef<number | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, onClose])

  const url = urls[photos[i]]
  return (
    <div
      className="lightbox gallery"
      onClick={onClose}
      onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (touchX.current === null) return
        const dx = e.changedTouches[0].clientX - touchX.current
        touchX.current = null
        if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1)
      }}
    >
      {url ? (
        <img src={url} alt={`第 ${i + 1} 張`} onClick={(e) => e.stopPropagation()} />
      ) : (
        <div className="skeleton" />
      )}
      {photos.length > 1 && (
        <>
          <button
            className="gallery-nav prev"
            aria-label="上一張"
            onClick={(e) => {
              e.stopPropagation()
              go(-1)
            }}
          >
            <ChevronLeft size={22} />
          </button>
          <button
            className="gallery-nav next"
            aria-label="下一張"
            onClick={(e) => {
              e.stopPropagation()
              go(1)
            }}
          >
            <ChevronRight size={22} />
          </button>
        </>
      )}
      <div className="lightbox-bar" onClick={(e) => e.stopPropagation()}>
        <span className="muted">
          <Images size={14} /> {i + 1} / {photos.length}
        </span>
        {url && (
          <a href={url} target="_blank" rel="noreferrer">
            開新分頁
          </a>
        )}
        <button type="button" className="ghost small" onClick={onClose}>
          <X size={14} /> 關閉
        </button>
      </div>
    </div>
  )
}
