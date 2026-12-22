import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Clock,
  ImagePlus,
  Images,
  Loader2,
  Hash,
  Pencil,
  PenLine,
  Pin,
  PinOff,
  Trash2,
  X,
  Globe,
  MessageCircle,
} from 'lucide-react'
import { supabase, type Profile, type ProjectPost } from '../../lib/supabase'
import { PHOTO_BUCKET, removeReceipts, uploadReceipt, useSignedUrls } from '../../lib/receipts'
import {
  excerpt,
  extractRefs,
  hydrateImages,
  imagePaths,
  readingMinutes,
  stripSignedSrc,
  toHtml,
} from '../../lib/richtext'
import { useRealtime } from '../../lib/realtime'
import { useUI } from '../../lib/ui'
import { ymd } from '../../lib/date'
import Avatar from '../Avatar'
import ReceiptsField from '../ReceiptsField'
import EmojiPicker from '../EmojiPicker'
import RichEditor from '../RichEditor'
import RichContent from '../RichContent'

const weekdays = ['日', '一', '二', '三', '四', '五', '六']

function longDate(s: string) {
  const d = new Date(`${s}T00:00:00`)
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}（${weekdays[d.getDay()]}）`
}

/** 卡片封面：指定的封面 → 內文第一張圖 → 相簿第一張 */
const coverOf = (p: Pick<ProjectPost, 'cover' | 'body' | 'photos'>) =>
  p.cover ?? imagePaths(p.body)[0] ?? p.photos[0] ?? null

/** 這篇日誌用到的所有檔案 */
const filesOf = (p: Pick<ProjectPost, 'cover' | 'body' | 'photos'>) => [
  ...new Set([...(p.cover ? [p.cover] : []), ...imagePaths(p.body), ...p.photos]),
]

export interface BoardScope {
  /** 活動專案 id；null＝最新消息 */
  projectId: string | null
  /** 編輯器頂端顯示的名稱 */
  scopeName: string
  title: string
  emptyHint: string
  /** 網址上要保留的參數，例如 { tab: 'posts' } */
  baseParams: Record<string, string>
}

/** 文章板：活動日誌與最新消息共用（列表、閱讀頁、圖文編輯器） */
export default function PostsBoard({
  scope,
  members,
  meId,
  isAdmin,
  readOnly = false,
}: {
  scope: BoardScope
  members: Profile[]
  meId: string | undefined
  isAdmin: boolean
  /** 一般成員：只能看 */
  readOnly?: boolean
}) {
  const { toast, confirm } = useUI()
  const [params, setParams] = useSearchParams()
  const [posts, setPosts] = useState<ProjectPost[] | null>(null)
  const readingId = params.get('post')
  const editId = params.get('edit')
  const tag = params.get('tag')
  const isNews = scope.projectId === null

  const nav = (next: { post?: string; edit?: string; tag?: string }) => {
    const p: Record<string, string> = { ...scope.baseParams }
    if (next.post) p.post = next.post
    if (next.edit) p.edit = next.edit
    if (next.tag) p.tag = next.tag
    setParams(p)
    window.scrollTo({ top: 0 })
  }

  const load = useCallback(async () => {
    let q = supabase.from('project_posts').select('*')
    q = scope.projectId ? q.eq('project_id', scope.projectId) : q.is('project_id', null)
    const { data, error } = await q
      .order('pinned', { ascending: false })
      .order('happened_on', { ascending: false })
      .order('created_at', { ascending: false })
    if (error) {
      toast(error.message, 'error')
      setPosts([])
    } else setPosts(data as ProjectPost[])
  }, [scope.projectId, toast])

  useEffect(() => {
    void load()
  }, [load])
  useRealtime('project_posts', load)

  const canEdit = (p: ProjectPost) => isAdmin || p.author_id === meId

  // 既有標籤（依使用次數），給 # 選單與篩選用
  const allTags = useMemo(() => {
    const count = new Map<string, number>()
    for (const p of posts ?? []) for (const t of p.tags ?? []) count.set(t, (count.get(t) ?? 0) + 1)
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t)
  }, [posts])

  const togglePin = async (p: ProjectPost) => {
    const { error } = await supabase.from('project_posts').update({ pinned: !p.pinned }).eq('id', p.id)
    if (error) return toast(error.message, 'error')
    toast(p.pinned ? '已取消置頂' : '已置頂')
    void load()
  }

  const remove = async (p: ProjectPost) => {
    const files = filesOf(p)
    const ok = await confirm({
      title: isNews ? '刪除這則消息？' : '刪除這篇日誌？',
      body: `「${p.title}」${files.length ? `和裡面的 ${files.length} 張圖片` : ''}會一起刪除，無法復原。`,
      danger: true,
      okLabel: '刪除',
    })
    if (!ok) return
    const { error } = await supabase.from('project_posts').delete().eq('id', p.id)
    if (error) return toast(error.message, 'error')
    removeReceipts(files, PHOTO_BUCKET).catch(() => {})
    toast(isNews ? '已刪除消息' : '已刪除日誌')
    nav({})
    void load()
  }

  if (editId) {
    if (posts === null) return <div className="skeleton" style={{ height: 320 }} />
    const post = editId === 'new' ? null : posts.find((p) => p.id === editId)
    if (readOnly || (editId !== 'new' && (!post || !canEdit(post)))) {
      return <p className="muted">找不到這篇日誌，或你沒有編輯權限。</p>
    }
    return (
      <PostEditor
        key={editId}
        post={post ?? null}
        scope={scope}
        members={members}
        isAdmin={isAdmin}
        allTags={allTags}
        onClose={(id) => nav(id ? { post: id } : {})}
        onDelete={post ? () => remove(post) : undefined}
        onSaved={(id, msg) => {
          toast(msg)
          void load()
          nav({ post: id })
        }}
      />
    )
  }

  if (readingId && posts) {
    const i = posts.findIndex((p) => p.id === readingId)
    if (i === -1) {
      return (
        <div className="empty-state">
          <strong>找不到這篇日誌</strong>
          <button className="ghost" onClick={() => nav({})}>
            回到所有日誌
          </button>
        </div>
      )
    }
    return (
      <PostReader
        post={posts[i]}
        isNews={isNews}
        isAdmin={isAdmin}
        onTag={(t) => nav({ tag: t })}
        onPin={() => togglePin(posts[i])}
        newer={posts[i - 1]}
        older={posts[i + 1]}
        author={members.find((m) => m.id === posts[i].author_id)}
        canEdit={canEdit(posts[i])}
        onBack={() => nav({})}
        onOpen={(id) => nav({ post: id })}
        onEdit={() => nav({ edit: posts[i].id })}
        onDelete={() => remove(posts[i])}
      />
    )
  }

  return (
    <PostList
      posts={posts}
      members={members}
      scope={scope}
      tag={tag}
      allTags={allTags}
      onTag={(t) => nav(t ? { tag: t } : {})}
      onOpen={(id) => nav({ post: id })}
      onNew={() => nav({ edit: 'new' })}
      readOnly={readOnly}
    />
  )
}

/* ---------- 文章列表 ---------- */

function PostList({
  posts: all,
  members,
  scope,
  tag,
  allTags,
  onTag,
  onOpen,
  onNew,
  readOnly,
}: {
  readOnly: boolean
  posts: ProjectPost[] | null
  members: Profile[]
  scope: BoardScope
  tag: string | null
  allTags: string[]
  onTag: (t: string | null) => void
  onOpen: (id: string) => void
  onNew: () => void
}) {
  const posts = useMemo(() => (all && tag ? all.filter((p) => p.tags?.includes(tag)) : all), [all, tag])
  const covers = useMemo(() => (posts ?? []).map(coverOf).filter((c): c is string => Boolean(c)), [posts])
  const urls = useSignedUrls(covers, PHOTO_BUCKET)
  const imageCount = useMemo(() => (all ?? []).reduce((s, p) => s + filesOf(p).length, 0), [all])
  const isNews = scope.projectId === null

  return (
    <div className="posts">
      <div className="posts-head">
        <div>
          <h2>{scope.title}</h2>
          <span className="muted small-text">{all ? `${all.length} 篇・${imageCount} 張圖片` : '載入中…'}</span>
        </div>
        {!readOnly && (
          <button onClick={onNew}>
            <PenLine size={15} /> {isNews ? '發布消息' : '寫日誌'}
          </button>
        )}
      </div>

      {allTags.length > 0 && (
        <div className="tag-bar">
          <button className={`chip-btn ${!tag ? 'on' : ''}`} onClick={() => onTag(null)}>
            全部
          </button>
          {allTags.slice(0, 20).map((t) => (
            <button key={t} className={`chip-btn ${tag === t ? 'on' : ''}`} onClick={() => onTag(tag === t ? null : t)}>
              #{t}
            </button>
          ))}
        </div>
      )}

      {posts === null && <div className="skeleton" style={{ height: 260 }} />}

      {posts?.length === 0 && tag && (
        <div className="empty-state">
          <strong>沒有 #{tag} 的文章</strong>
          <button className="ghost" onClick={() => onTag(null)}>
            看全部
          </button>
        </div>
      )}

      {posts?.length === 0 && !tag && (
        <div className="empty-state">
          <BookOpen size={28} className="muted" />
          <strong>{isNews ? '還沒有消息' : '還沒有日誌'}</strong>
          <span className="muted">{scope.emptyHint}</span>
          <button onClick={onNew}>
            <PenLine size={15} /> 寫第一篇
          </button>
        </div>
      )}

      <div className="post-grid">
        {posts?.map((p, i) => {
          const author = members.find((m) => m.id === p.author_id)
          const cover = coverOf(p)
          return (
            <button
              key={p.id}
              type="button"
              className={`post-card ${i === 0 && !tag ? 'featured' : ''} ${cover ? '' : 'no-cover'}`}
              onClick={() => onOpen(p.id)}
            >
              {cover && (
                <div className="post-cover">
                  {urls[cover] ? <img src={urls[cover]} alt="" loading="lazy" /> : <span className="skeleton" />}
                </div>
              )}
              <div className="post-card-text">
                <div className="post-date">
                  {longDate(p.happened_on)}
                  <span className="muted">
                    <Clock size={11} /> {readingMinutes(p.body)} 分鐘
                  </span>
                </div>
                <h3>
                  {p.pinned && (
                    <span className="pin-badge" title="置頂">
                      <Pin size={12} /> 置頂
                    </span>
                  )}
                  {p.is_public && (
                    <span className="pin-badge public" title="官網看得到">
                      <Globe size={12} /> 公開
                    </span>
                  )}
                  {p.source === 'discord' && (
                    <span className="pin-badge discord" title="從 Discord 公告頻道同步">
                      <MessageCircle size={12} /> Discord
                    </span>
                  )}
                  {p.title}
                </h3>
                {(p.tags?.length ?? 0) > 0 && (
                  <div className="post-tags">
                    {p.tags!.slice(0, 4).map((t) => (
                      <span key={t}>#{t}</span>
                    ))}
                  </div>
                )}
                <p className="post-excerpt">{excerpt(p.body, i === 0 ? 140 : 70) || '（只有圖片）'}</p>
                <div className="post-author muted small-text">
                  <Avatar profile={author} size={18} /> {author?.display_name ?? p.source_author ?? '已離開的夥伴'}
                </div>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/* ---------- 閱讀頁 ---------- */

function PostReader({
  post,
  isNews,
  isAdmin,
  onTag,
  onPin,
  newer,
  older,
  author,
  canEdit,
  onBack,
  onOpen,
  onEdit,
  onDelete,
}: {
  post: ProjectPost
  isNews: boolean
  isAdmin: boolean
  onTag: (t: string) => void
  onPin: () => void
  newer?: ProjectPost
  older?: ProjectPost
  author?: Profile
  canEdit: boolean
  onBack: () => void
  onOpen: (id: string) => void
  onEdit: () => void
  onDelete: () => void
}) {
  const paths = useMemo(() => [...(post.cover ? [post.cover] : []), ...post.photos], [post.cover, post.photos])
  const urls = useSignedUrls(paths, PHOTO_BUCKET)
  const [viewer, setViewer] = useState<{ items: string[]; index: number } | null>(null)
  const photoUrls = post.photos.map((p) => urls[p]).filter(Boolean)
  const edited = post.updated_at.slice(0, 16) !== post.created_at.slice(0, 16)

  return (
    <article className="post-reader">
      <div className="post-reader-bar">
        <button className="ghost small" onClick={onBack}>
          <ArrowLeft size={14} /> {isNews ? '所有消息' : '所有日誌'}
        </button>
        {(canEdit || (isNews && isAdmin)) && (
          <div className="row-left">
            {isNews && isAdmin && (
              <button className="ghost small" onClick={onPin}>
                {post.pinned ? <PinOff size={14} /> : <Pin size={14} />} {post.pinned ? '取消置頂' : '置頂'}
              </button>
            )}
            {canEdit && (
              <>
                <button className="ghost small" onClick={onEdit}>
                  <Pencil size={14} /> 編輯
                </button>
                <button className="ghost small danger" onClick={onDelete}>
                  <Trash2 size={14} /> 刪除
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {post.cover && (
        <div className="post-reader-cover">
          {urls[post.cover] ? <img src={urls[post.cover]} alt="" /> : <span className="skeleton" />}
        </div>
      )}

      <header className="post-reader-head">
        <div className="post-date">
          {longDate(post.happened_on)}
          <span className="muted">
            <Clock size={11} /> 約 {readingMinutes(post.body)} 分鐘
          </span>
        </div>
        <h1>{post.title}</h1>
        <div className="post-author muted">
          <Avatar profile={author} size={24} />
          <span>{author?.display_name ?? post.source_author ?? '已離開的夥伴'}</span>
          {edited && post.source !== 'discord' && <span>・已編輯</span>}
          {post.source_url && (
            <a className="link" href={post.source_url} target="_blank" rel="noreferrer noopener">
              <MessageCircle size={13} /> 在 Discord 查看
            </a>
          )}
        </div>
        {(post.tags?.length ?? 0) > 0 && (
          <div className="post-tags big">
            {post.tags!.map((t) => (
              <button key={t} type="button" onClick={() => onTag(t)}>
                <Hash size={12} />
                {t}
              </button>
            ))}
          </div>
        )}
      </header>

      <RichContent
        body={post.body}
        bucket={PHOTO_BUCKET}
        onImageClick={(src) => setViewer({ items: [src], index: 0 })}
        onTagClick={onTag}
      />

      {post.photos.length > 0 && (
        <section className="post-album">
          <h3>
            <Images size={16} /> 相簿・{post.photos.length} 張
          </h3>
          <div className={`post-photos n${Math.min(post.photos.length, 5)}`}>
            {post.photos.map((path, i) => (
              <button
                key={path}
                type="button"
                className="post-photo"
                aria-label={`看第 ${i + 1} 張照片`}
                onClick={() => setViewer({ items: photoUrls, index: Math.max(0, photoUrls.indexOf(urls[path])) })}
              >
                {urls[path] ? <img src={urls[path]} alt="" loading="lazy" /> : <span className="skeleton" />}
              </button>
            ))}
          </div>
        </section>
      )}

      {(newer || older) && (
        <nav className="post-pager">
          {older ? (
            <button className="post-pager-btn" onClick={() => onOpen(older.id)}>
              <small className="muted">
                <ChevronLeft size={12} /> 上一篇
              </small>
              <span>{older.title}</span>
            </button>
          ) : (
            <span />
          )}
          {newer && (
            <button className="post-pager-btn next" onClick={() => onOpen(newer.id)}>
              <small className="muted">
                下一篇 <ChevronRight size={12} />
              </small>
              <span>{newer.title}</span>
            </button>
          )}
        </nav>
      )}

      {viewer && <Gallery items={viewer.items} start={viewer.index} onClose={() => setViewer(null)} />}
    </article>
  )
}

/* ---------- 編輯器 ---------- */

function PostEditor({
  post,
  scope,
  members,
  isAdmin,
  allTags,
  onClose,
  onDelete,
  onSaved,
}: {
  post: ProjectPost | null
  scope: BoardScope
  members: Profile[]
  isAdmin: boolean
  allTags: string[]
  onClose: (id?: string) => void
  onDelete?: () => void
  onSaved: (id: string, msg: string) => void
}) {
  const { confirm } = useUI()
  const [postId] = useState(() => post?.id ?? crypto.randomUUID())
  const folder = `${scope.projectId ?? 'news'}/${postId}`
  const isNews = scope.projectId === null
  const [pinned, setPinned] = useState(post?.pinned ?? false)
  const [isPublic, setIsPublic] = useState(post?.is_public ?? false)
  const [title, setTitle] = useState(post?.title ?? '')
  const [date, setDate] = useState(post?.happened_on ?? ymd(new Date()))
  const [body, setBody] = useState(() => (post ? toHtml(post.body) : ''))
  const [initial, setInitial] = useState<string | null>(post ? null : '')
  const [cover, setCover] = useState<string | null>(post?.cover ?? null)
  const [photos, setPhotos] = useState<string[]>(post?.photos ?? [])
  const [showAlbum, setShowAlbum] = useState((post?.photos.length ?? 0) > 0)
  const [uploaded, setUploaded] = useState<string[]>([])
  const [coverBusy, setCoverBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const titleRef = useRef<HTMLTextAreaElement>(null)
  const coverInput = useRef<HTMLInputElement>(null)
  const coverUrls = useSignedUrls(cover ? [cover] : [], PHOTO_BUCKET)
  // 只在開啟時記下原本用到的檔案，避免儲存後列表更新又被當成新的原始值
  const [original] = useState(() => (post ? filesOf(post) : []))
  const [source] = useState(post)

  // 編輯舊文章：先把圖片換成看得到的網址再放進編輯器
  useEffect(() => {
    if (!source) return
    let alive = true
    hydrateImages(toHtml(source.body), PHOTO_BUCKET).then((h) => alive && setInitial(h))
    return () => {
      alive = false
    }
  }, [source])

  const track = (p: string) => setUploaded((u) => [...u, p])

  const pickCover = async (f?: File) => {
    if (!f) return
    setCoverBusy(true)
    try {
      const p = await uploadReceipt(folder, f, PHOTO_BUCKET)
      track(p)
      setCover(p)
      setDirty(true)
    } catch (e) {
      setError(`封面上傳失敗：${(e as Error).message}`)
    } finally {
      setCoverBusy(false)
    }
  }

  const leave = async () => {
    if (dirty) {
      const ok = await confirm({
        title: '放棄這次的修改？',
        body: '還沒儲存的內容會不見。',
        danger: true,
        okLabel: '放棄',
      })
      if (!ok) return
    }
    removeReceipts(uploaded, PHOTO_BUCKET).catch(() => {})
    onClose(post?.id)
  }

  const save = async (e?: FormEvent) => {
    e?.preventDefault()
    if (saving) return
    if (!title.trim()) {
      titleRef.current?.focus()
      return setError('請輸入標題')
    }
    setSaving(true)
    const cleanBody = body ? stripSignedSrc(body) : ''
    const refs = extractRefs(cleanBody)
    const row = {
      title: title.trim(),
      happened_on: date,
      body: cleanBody,
      photos,
      cover,
      tags: refs.tags,
      mentions: refs.mentions,
      ...(isNews && isAdmin ? { pinned } : {}),
      is_public: isPublic,
    }
    const { error } = post
      ? await supabase.from('project_posts').update(row).eq('id', post.id)
      : await supabase.from('project_posts').insert({ ...row, id: postId, project_id: scope.projectId })
    setSaving(false)
    if (error) return setError(error.message)
    const keep = new Set(filesOf(row))
    const dropped = [...original, ...uploaded].filter((p) => !keep.has(p))
    removeReceipts(dropped, PHOTO_BUCKET).catch(() => {})
    setDirty(false)
    onSaved(postId, post ? '已更新' : '已發布')
  }

  // Ctrl+S 儲存
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void save()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="post-editor-screen">
      <div className="post-editor-bar">
        <button className="ghost small" type="button" onClick={leave}>
          <ArrowLeft size={14} /> {post ? '返回' : '取消'}
        </button>
        <span className="muted small-text ellipsis">
          {scope.scopeName}・{post ? '編輯' : isNews ? '新消息' : '新日誌'}
          {dirty && '・未儲存'}
        </span>
        <span style={{ flex: 1 }} />
        {onDelete && (
          <button className="ghost small danger" type="button" onClick={onDelete}>
            <Trash2 size={14} /> 刪除
          </button>
        )}
        <button className="small" type="button" disabled={saving} onClick={() => save()}>
          {saving ? '儲存中…' : post ? '儲存' : '發布'}
        </button>
      </div>

      <div className="post-editor-body">
        <div className={`cover-field ${cover ? 'has' : ''}`}>
          {cover ? (
            <>
              {coverUrls[cover] ? <img src={coverUrls[cover]} alt="封面" /> : <span className="skeleton" />}
              <div className="cover-actions">
                <button type="button" className="small" onClick={() => coverInput.current?.click()}>
                  更換封面
                </button>
                <button
                  type="button"
                  className="ghost small"
                  onClick={() => {
                    setCover(null)
                    setDirty(true)
                  }}
                >
                  <X size={13} /> 移除
                </button>
              </div>
            </>
          ) : (
            <button type="button" className="ghost small cover-add" onClick={() => coverInput.current?.click()}>
              {coverBusy ? <Loader2 size={15} className="spin" /> : <ImagePlus size={15} />} 加上封面
            </button>
          )}
          <input
            ref={coverInput}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              void pickCover(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </div>

        <div className="with-emoji post-title-row">
          <textarea
            ref={titleRef}
            className="post-title-input"
            rows={1}
            maxLength={120}
            autoFocus={!post}
            placeholder="標題"
            value={title}
            onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
            onChange={(e) => {
              setTitle(e.target.value.replace(/\n/g, ''))
              setDirty(true)
            }}
          />
          <EmojiPicker
            size={20}
            target={titleRef}
            value={title}
            onInsert={(v) => {
              setTitle(v)
              setDirty(true)
            }}
          />
        </div>

        <div className="post-meta-row">
          <label className="check" title="勾選後，沒登入的訪客也能在官網看到這篇">
            <input
              type="checkbox"
              checked={isPublic}
              onChange={(e) => {
                setIsPublic(e.target.checked)
                setDirty(true)
              }}
            />
            公開到官網
          </label>
          {isNews && isAdmin && (
            <label className="check">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => {
                  setPinned(e.target.checked)
                  setDirty(true)
                }}
              />
              置頂
            </label>
          )}
          <label>
            <span className="muted small-text">日期</span>
            <input
              type="date"
              value={date}
              onChange={(e) => {
                if (!e.target.value) return
                setDate(e.target.value)
                setDirty(true)
              }}
            />
          </label>
        </div>

        {post?.source === 'discord' && (
          <p className="muted small-text">
            這則公告從 Discord 同步。之後如果在 Discord 編輯原文，標題、內文和圖片會以 Discord 的版本為準。
          </p>
        )}

        {initial === null ? (
          <div className="skeleton" style={{ height: 300 }} />
        ) : (
          <RichEditor
            initialHtml={initial}
            bucket={PHOTO_BUCKET}
            folder={folder}
            placeholder="今天發生了什麼？輸入 @ 標記夥伴、#標籤；「## 」變標題、「- 」變清單；也能貼上 Markdown、圖片或 YouTube 網址"
            members={members}
            tags={allTags}
            onChange={(h) => {
              setBody(h)
              setDirty(true)
            }}
            onUploaded={track}
            onError={setError}
          />
        )}

        {showAlbum ? (
          <ReceiptsField
            txnId={folder}
            bucket={PHOTO_BUCKET}
            label="相簿"
            hint="放在文章最後的照片集，適合一次放很多張。"
            paths={photos}
            onChange={(p) => {
              setPhotos(p)
              setDirty(true)
            }}
            onUploaded={track}
            readOnly={false}
            onError={setError}
          />
        ) : (
          <button type="button" className="ghost small album-add" onClick={() => setShowAlbum(true)}>
            <Images size={15} /> 加入相簿（一次放很多張照片）
          </button>
        )}

        {error && <p className="error">{error}</p>}
      </div>
    </div>
  )
}

/* ---------- 看大圖 ---------- */

function Gallery({ items, start, onClose }: { items: string[]; start: number; onClose: () => void }) {
  const [i, setI] = useState(start)
  const go = useCallback((d: number) => setI((x) => (x + d + items.length) % items.length), [items.length])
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

  const url = items[i]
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
      {items.length > 1 && (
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
        {items.length > 1 && (
          <span className="muted">
            <Images size={14} /> {i + 1} / {items.length}
          </span>
        )}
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
