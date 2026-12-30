import { useEffect, useRef, useState } from 'react'
import { RotateCw, Upload } from 'lucide-react'
import type { createPreview, Template } from '../lib/avatarModel'
import { useSignedUrls } from '../lib/receipts'
import { AVATAR_BUCKET, MAX_MODEL_MB, MAX_TRIANGLES, prepareImage, SIZE, type StreetAvatar } from '../lib/streetAvatars'

type Draft = { kind: '2d' | '3d'; file: Blob | null }

/** 上傳自己的街道角色：去背圖片或 GLB 模型 */
export default function StreetAvatarDialog({
  mine,
  onSave,
  onRemove,
  onClose,
}: {
  mine?: StreetAvatar
  onSave: (next: Draft & { size: number; turn: number }) => Promise<void>
  onRemove: () => Promise<void>
  onClose: () => void
}) {
  const [draft, setDraft] = useState<Draft | null>(mine ? { kind: mine.kind, file: null } : null)
  const [size, setSize] = useState(mine?.size ?? 1)
  const [turn, setTurn] = useState(mine?.turn ?? 0)
  const [note, setNote] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [image, setImage] = useState<string | null>(null)
  const [model, setModel] = useState<Template | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const stored = useSignedUrls(mine ? [mine.path] : [], AVATAR_BUCKET)[mine?.path ?? '']

  useEffect(() => () => void (image && URL.revokeObjectURL(image)), [image])
  useEffect(() => () => model?.dispose(), [model])

  // 已經上傳過的模型：下載回來預覽
  useEffect(() => {
    if (!stored || mine?.kind !== '3d') return
    let gone = false
    void Promise.all([import('../lib/avatarModel'), fetch(stored).then((r) => r.arrayBuffer())])
      .then(([m, data]) => m.loadModel(data))
      .then((t) => (gone ? t.dispose() : setModel((old) => old ?? t)))
      .catch(() => !gone && setError('模型讀不到，請重新上傳'))
    return () => {
      gone = true
    }
  }, [stored, mine?.kind])

  const preview = useRef<ReturnType<typeof createPreview> | null>(null)
  const shown = useRef({ model, size, turn })
  useEffect(() => {
    shown.current = { model, size, turn }
    preview.current?.show(model, size, turn)
  }, [model, size, turn])

  const canvas = useRef<HTMLCanvasElement>(null)
  const three = draft?.kind === '3d'
  useEffect(() => {
    if (!three) return
    let gone = false
    void import('../lib/avatarModel').then((m) => {
      if (gone || !canvas.current) return
      preview.current = m.createPreview(canvas.current)
      preview.current.show(shown.current.model, shown.current.size, shown.current.turn)
    })
    return () => {
      gone = true
      preview.current?.destroy()
      preview.current = null
    }
  }, [three])
  const pick = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    setError(null)
    setNote(null)
    try {
      if (/\.glb$/i.test(file.name)) {
        if (file.size > MAX_MODEL_MB * 1024 * 1024) throw new Error(`模型有 ${(file.size / 1024 / 1024).toFixed(1)} MB，最多 ${MAX_MODEL_MB} MB。可以把貼圖縮小到 1024 以下再匯出`)
        const { loadModel } = await import('../lib/avatarModel')
        const t = await loadModel(await file.arrayBuffer()).catch((e: Error) => {
          throw new Error(/draco|ktx2/i.test(e.message) ? '這個模型用了 Draco 或 KTX2 壓縮，請改用沒有壓縮的 GLB' : /模型/.test(e.message) ? e.message : '這個 GLB 檔打不開，請重新匯出')
        })
        if (t.triangles > MAX_TRIANGLES) {
          t.dispose()
          throw new Error(`模型有 ${t.triangles.toLocaleString('zh-TW')} 個三角面，最多 ${MAX_TRIANGLES.toLocaleString('zh-TW')}，不然大家的手機會卡`)
        }
        setModel(t)
        setTurn(0)
        setDraft({ kind: '3d', file: new Blob([file], { type: 'model/gltf-binary' }) })
        setNote(`${t.triangles.toLocaleString('zh-TW')} 個三角面${t.clips.length ? `，有 ${t.clips.length} 個動作` : '，沒有動作，走路時會蹦蹦跳跳'}`)
      } else if (/^image\/(png|webp)$/.test(file.type)) {
        const { blob, solid } = await prepareImage(file)
        setImage(URL.createObjectURL(blob))
        setDraft({ kind: '2d', file: blob })
        if (solid) setNote('這張圖沒有透明的地方，在街上會是一塊長方形。先去背會比較好看。')
      } else throw new Error('請選擇 PNG、WebP 圖片或 GLB 模型')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }
  const run = async (job: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await job()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal spot-form avatar-form" role="dialog" aria-label="上傳自己的角色" onMouseDown={(e) => e.stopPropagation()}>
        <h2>上傳自己的角色</h2>
        {mine?.blocked ? (
          <p className="error">你的自訂角色被管理員停用了，有問題請找管理員。</p>
        ) : (
          <>
            <div className="avatar-preview">
              {three ? (
                <canvas ref={canvas} aria-label="模型預覽" />
              ) : draft ? (
                (image ?? stored) && <img src={(image ?? stored)!} alt="角色預覽" style={{ height: `${size * 58}%` }} />
              ) : (
                <p className="muted small-text">還沒有自訂角色，現在用的是像素角色。</p>
              )}
            </div>
            <button type="button" className={draft ? 'ghost' : ''} disabled={busy} onClick={() => input.current?.click()}>
              <Upload size={15} /> {draft ? '換一個檔案' : '選擇檔案'}
            </button>
            <input ref={input} type="file" accept="image/png,image/webp,.glb" hidden onChange={(e) => void pick(e.target.files?.[0])} />
            <p className="muted small-text">
              2D：去背的 PNG 或 WebP，角色朝右，會自動裁邊縮小。3D：GLB 檔，{MAX_MODEL_MB} MB 以內；有 walk、idle 動作會自動播放。請用自己做的或有授權的素材。
            </p>
            {note && <p className="small-text">{note}</p>}
            {draft && (
              <div className="spot-form-row">
                <label>
                  大小
                  <input type="range" min={SIZE.min} max={SIZE.max} step={0.05} value={size} onChange={(e) => setSize(Number(e.target.value))} />
                </label>
                {three && (
                  <button type="button" className="ghost small" title="讓臉朝向你" onClick={() => setTurn((t) => (t + 45) % 360)}>
                    <RotateCw size={14} /> 轉 45 度
                  </button>
                )}
              </div>
            )}
          </>
        )}
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          {mine && !mine.blocked && (
            <button type="button" className="ghost danger" disabled={busy} onClick={() => void run(onRemove)}>
              換回原本的角色
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button type="button" className="ghost" onClick={onClose}>
            {mine?.blocked ? '關閉' : '取消'}
          </button>
          {draft && !mine?.blocked && (
            <button type="button" disabled={busy} onClick={() => void run(() => onSave({ ...draft, size, turn }))}>
              {busy ? '處理中…' : '儲存'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
