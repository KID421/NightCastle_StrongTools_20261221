import { useRef, useState } from 'react'
import { Send, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { PHOTO_BUCKET, removeReceipts } from '../lib/receipts'
import { cleanUrl, MAX_WORK_PHOTOS, workFolder, type Work } from '../lib/works'
import { useUI } from '../lib/ui'
import CoverPicker from './CoverPicker'
import Drawer from './Drawer'
import ReceiptsField from './ReceiptsField'

const OTHER = 'other'

/** 投稿或修改作品 */
export default function WorkForm({
  work,
  meId,
  isAdmin,
  events,
  onClose,
  onSaved,
}: {
  /** null＝新投稿 */
  work: Work | null
  meId: string
  isAdmin: boolean
  events: { id: string; name: string }[]
  onClose: () => void
  /** 刪除時 id 是 null */
  onSaved: (msg: string, id: string | null) => void
}) {
  const { confirm, toast } = useUI()
  const [id] = useState(() => work?.id ?? crypto.randomUUID())
  const [f, setF] = useState({
    title: work?.title ?? '',
    tagline: work?.tagline ?? '',
    description: work?.description ?? '',
    credits: work?.credits ?? '',
    event: work?.project_id ?? (work?.event_name ? OTHER : ''),
    event_name: work?.event_name ?? '',
    play_url: work?.play_url ?? '',
    video_url: work?.video_url ?? '',
    repo_url: work?.repo_url ?? '',
  })
  const [cover, setCover] = useState(work?.cover ?? null)
  const [photos, setPhotos] = useState(work?.photos ?? [])
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // 這次上傳的圖片：取消時全部刪掉，儲存後刪掉沒用到的
  const uploaded = useRef<string[]>([])
  const folder = workFolder(work ? (work.author_id ?? meId) : meId, id)

  const set = (patch: Partial<typeof f>) => {
    setF((x) => ({ ...x, ...patch }))
    setDirty(true)
  }
  const cleanup = (paths: string[]) => void removeReceipts(paths, PHOTO_BUCKET).catch(() => undefined)

  const close = async () => {
    if (saving) return
    if (dirty && !(await confirm({ title: '還沒儲存，要離開嗎？', body: '這次填的內容不會保留。', okLabel: '離開' }))) return
    cleanup(uploaded.current)
    onClose()
  }

  const save = async () => {
    setError(null)
    if (!f.title.trim()) return setError('請輸入作品名稱')
    if (f.event === OTHER && !f.event_name.trim()) return setError('請輸入 Game Jam 名稱')
    let links
    try {
      links = {
        play_url: cleanUrl(f.play_url, '試玩連結'),
        video_url: cleanUrl(f.video_url, '影片連結'),
        repo_url: cleanUrl(f.repo_url, '原始碼連結'),
      }
    } catch (e) {
      return setError((e as Error).message)
    }
    if (!links.play_url && !links.video_url) return setError('試玩連結和影片連結至少要填一個')
    if (!cover) return setError('請上傳封面，作品牆會用這張圖')

    setSaving(true)
    const row = {
      title: f.title.trim(),
      tagline: f.tagline.trim() || null,
      description: f.description.trim() || null,
      credits: f.credits.trim() || null,
      project_id: f.event && f.event !== OTHER ? f.event : null,
      event_name: f.event === OTHER ? f.event_name.trim() : null,
      ...links,
      cover,
      photos,
    }
    const { error } = work
      ? await supabase.from('works').update(row).eq('id', id)
      : await supabase.from('works').insert({ ...row, id })
    setSaving(false)
    if (error) return setError(error.message)
    const used = new Set([cover, ...photos])
    cleanup([...uploaded.current, ...(work ? [work.cover, ...work.photos] : [])].filter((p): p is string => !!p && !used.has(p)))
    onSaved(work && isAdmin ? '已儲存作品' : '已送出，審核通過後會出現在作品牆與官網', id)
  }

  const remove = async () => {
    if (!work) return
    const ok = await confirm({
      title: `刪除「${work.title}」？`,
      body: '會從作品牆與官網移除，圖片也會刪除，無法復原。',
      danger: true,
      okLabel: '刪除',
    })
    if (!ok) return
    const { error } = await supabase.from('works').delete().eq('id', id)
    if (error) return toast(error.message, 'error')
    cleanup([...uploaded.current, work.cover, ...work.photos].filter((p): p is string => !!p))
    onSaved('已刪除作品', null)
  }

  // 夥伴選過的活動之後可能不在清單裡（例如關掉 Game Jam 工具），保留原本的選項
  const missingEvent = work?.project_id && !events.some((e) => e.id === work.project_id)

  return (
    <Drawer
      title={work ? '修改作品' : '投稿作品'}
      onClose={() => void close()}
      footer={
        <>
          {work && (
            <button className="ghost danger" onClick={() => void remove()} disabled={saving}>
              <Trash2 size={15} /> 刪除
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button className="ghost" onClick={() => void close()} disabled={saving}>
            取消
          </button>
          <button onClick={() => void save()} disabled={saving}>
            <Send size={15} /> {saving ? '儲存中…' : work && isAdmin ? '儲存' : '送出審核'}
          </button>
        </>
      }
    >
      <div className="work-form">
        {work?.status === 'rejected' && work.review_note && (
          <p className="work-note">
            <strong>需要修改：</strong>
            {work.review_note}
          </p>
        )}
        {work?.status === 'approved' && !isAdmin && (
          <p className="work-note">這件作品已經上架。修改後會先從作品牆與官網拿下，重新審核通過才會再出現。</p>
        )}
        <CoverPicker
          value={cover}
          folder={folder}
          label="上傳封面（必填，橫式 16:9 最好看）"
          onChange={(p) => {
            if (p) uploaded.current.push(p)
            setCover(p)
            setDirty(true)
          }}
        />
        <label>
          作品名稱（必填）
          <input value={f.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} />
        </label>
        <label>
          一句話介紹
          <input
            value={f.tagline}
            maxLength={100}
            placeholder="例：只有一個按鈕的平台跳躍遊戲"
            onChange={(e) => set({ tagline: e.target.value })}
          />
        </label>
        <label>
          在哪一場 Game Jam 做的
          <select value={f.event} onChange={(e) => set({ event: e.target.value })}>
            <option value="">不是 Game Jam 作品，或不想標示</option>
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
              </option>
            ))}
            {missingEvent && <option value={work.project_id!}>原本選的活動</option>}
            <option value={OTHER}>其他 Game Jam（自己填）</option>
          </select>
        </label>
        {f.event === OTHER && (
          <label>
            Game Jam 名稱
            <input
              value={f.event_name}
              maxLength={60}
              placeholder="例：Global Game Jam 2026"
              onChange={(e) => set({ event_name: e.target.value })}
            />
          </label>
        )}
        <label>
          製作團隊
          <input
            value={f.credits}
            maxLength={300}
            placeholder="例：小明（程式）、小華（美術）"
            onChange={(e) => set({ credits: e.target.value })}
          />
        </label>
        <label>
          試玩連結
          <input
            inputMode="url"
            value={f.play_url}
            maxLength={500}
            placeholder="itch.io、Steam 或自己的網站"
            onChange={(e) => set({ play_url: e.target.value })}
          />
        </label>
        <label>
          影片連結
          <input
            inputMode="url"
            value={f.video_url}
            maxLength={500}
            placeholder="YouTube 會直接在頁面播放"
            onChange={(e) => set({ video_url: e.target.value })}
          />
        </label>
        <label>
          原始碼連結
          <input
            inputMode="url"
            value={f.repo_url}
            maxLength={500}
            placeholder="選填"
            onChange={(e) => set({ repo_url: e.target.value })}
          />
        </label>
        <label>
          作品介紹
          <textarea
            rows={6}
            value={f.description}
            maxLength={3000}
            placeholder="玩法、操作方式、製作過程的故事"
            onChange={(e) => set({ description: e.target.value })}
          />
        </label>
        <ReceiptsField
          txnId={folder}
          paths={photos}
          bucket={PHOTO_BUCKET}
          label="遊戲截圖"
          hint={`最多 ${MAX_WORK_PHOTOS} 張，可以拖曳或貼上，會自動壓縮。`}
          readOnly={false}
          onChange={(paths) => {
            if (paths.length > MAX_WORK_PHOTOS) setError(`截圖最多 ${MAX_WORK_PHOTOS} 張，多的沒有加入`)
            setPhotos(paths.slice(0, MAX_WORK_PHOTOS))
            setDirty(true)
          }}
          onUploaded={(p) => uploaded.current.push(p)}
          onError={setError}
        />
        <p className="muted small-text">
          審核通過後，上面的內容和你的顯示名稱會公開在夜城官網，任何人都看得到。請確認你有權公開這件作品，並取得隊友同意。
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Drawer>
  )
}
