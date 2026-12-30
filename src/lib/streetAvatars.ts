import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import { useSignedUrls } from './receipts'

/** 街道上的自訂角色（0070）：一張去背圖片，或一個 GLB 模型 */
export interface StreetAvatar {
  user_id: string
  name: string | null
  kind: '2d' | '3d'
  path: string
  size: number
  turn: number
  blocked: boolean
}
/** 遊戲畫面需要的內容 */
export interface AvatarSpec {
  kind: '2d' | '3d'
  /** 檔案沒換就不變；url 會定期更新 */
  path: string
  url: string
  size: number
  turn: number
}

/** 大小 1 的角色在街上多高 */
export const AVATAR_H = 74
export const AVATAR_BUCKET = 'street-avatars'
export const SIZE = { min: 0.6, max: 1.5 }
export const MAX_MODEL_MB = 4
export const MAX_TRIANGLES = 60_000
const IMAGE_SIDE = 384

/** 街道翻修後預設大家都是像素角色，要看自訂角色再打開 */
const SHOW = 'nc_street_custom'
const readShow = () => localStorage.getItem(SHOW) === 'on'

const problem = (e: { code?: string; message: string }) => new Error(e.code === 'PGRST202' ? '請先執行 0070 的 SQL' : e.message)

export function useStreetAvatars(me: string) {
  const [list, setList] = useState<StreetAvatar[]>([])
  const [missing, setMissing] = useState(false) // 還沒執行 0070
  const [showAll, setShow] = useState(readShow)
  const reload = useCallback(async () => {
    const { data, error } = await supabase.rpc('street_avatar_list')
    setMissing(error?.code === 'PGRST202')
    if (!error) setList((data as StreetAvatar[] | null) ?? [])
  }, [])
  useEffect(() => void Promise.resolve().then(reload), [reload])

  // 有人換了角色：錯開重讀，避免大家同時查詢
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const changed = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void reload(), 500 + Math.random() * 1500)
  }, [reload])

  const used = useMemo(() => list.filter((a) => !a.blocked && showAll), [list, showAll])
  const urls = useSignedUrls(useMemo(() => used.map((a) => a.path), [used]), AVATAR_BUCKET)
  const specs = useMemo(
    () => new Map<string, AvatarSpec>(used.flatMap((a) => (urls[a.path] ? [[a.user_id, { kind: a.kind, path: a.path, url: urls[a.path], size: a.size, turn: a.turn }] as const] : []))),
    [used, urls],
  )

  const setShowAll = useCallback((on: boolean) => {
    setShow(on)
    localStorage.setItem(SHOW, on ? 'on' : 'off')
  }, [])
  const save = useCallback(
    async (next: { kind: '2d' | '3d'; file: Blob | null; size: number; turn: number }, old: StreetAvatar | undefined) => {
      let path = old?.path
      if (next.file) {
        path = `${me}/${crypto.randomUUID()}.${next.kind === '3d' ? 'glb' : next.file.type === 'image/webp' ? 'webp' : 'png'}`
        const { error } = await supabase.storage.from(AVATAR_BUCKET).upload(path, next.file, { contentType: next.kind === '3d' ? 'model/gltf-binary' : next.file.type, cacheControl: '31536000' })
        if (error) throw new Error(/bucket not found/i.test(error.message) ? '請先執行 0070 的 SQL' : error.message)
      }
      const { error } = await supabase.rpc('street_avatar_save', { p_kind: next.kind, p_path: path, p_size: next.size, p_turn: next.turn })
      if (error) {
        if (next.file) void supabase.storage.from(AVATAR_BUCKET).remove([path!])
        throw problem(error)
      }
      if (next.file && old) void supabase.storage.from(AVATAR_BUCKET).remove([old.path])
      setShowAll(true) // 剛換好的角色要看得到
      await reload()
    },
    [me, reload, setShowAll],
  )
  const remove = useCallback(
    async (old: StreetAvatar) => {
      const { error } = await supabase.rpc('street_avatar_remove')
      if (error) throw problem(error)
      void supabase.storage.from(AVATAR_BUCKET).remove([old.path])
      await reload()
    },
    [reload],
  )
  const block = useCallback(
    async (user: string, blocked: boolean) => {
      const { error } = await supabase.rpc('street_avatar_block', { p_user: user, p_blocked: blocked })
      if (error) throw problem(error)
      await reload()
    },
    [reload],
  )
  return { list, mine: list.find((a) => a.user_id === me), specs, missing, changed, save, remove, block, showAll, setShowAll }
}

/** 圖片：裁掉四周透明的部分（腳才會踩在地上）並縮小 */
export async function prepareImage(file: File): Promise<{ blob: Blob; solid: boolean }> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode().catch(() => Promise.reject(new Error('這張圖片打不開，請換 PNG 或 WebP')))
    const s = Math.min(1, 1024 / Math.max(img.width, img.height))
    const a = document.createElement('canvas')
    a.width = Math.max(1, Math.round(img.width * s))
    a.height = Math.max(1, Math.round(img.height * s))
    const c = a.getContext('2d', { willReadFrequently: true })!
    c.drawImage(img, 0, 0, a.width, a.height)
    const { data } = c.getImageData(0, 0, a.width, a.height)
    let [x0, y0, x1, y1, clear] = [a.width, a.height, -1, -1, 0]
    for (let y = 0; y < a.height; y++)
      for (let x = 0; x < a.width; x++) {
        if (data[(y * a.width + x) * 4 + 3] < 40) {
          clear++
          continue
        }
        x0 = Math.min(x0, x)
        x1 = Math.max(x1, x)
        y0 = Math.min(y0, y)
        y1 = Math.max(y1, y)
      }
    if (x1 < 0) throw new Error('這張圖片是全透明的')
    const [w, h] = [x1 - x0 + 1, y1 - y0 + 1]
    const q = Math.min(1, IMAGE_SIDE / Math.max(w, h))
    const b = document.createElement('canvas')
    b.width = Math.max(1, Math.round(w * q))
    b.height = Math.max(1, Math.round(h * q))
    const d = b.getContext('2d')!
    d.imageSmoothingQuality = 'high'
    d.drawImage(a, x0, y0, w, h, 0, 0, b.width, b.height)
    // Safari 不會輸出 WebP，會自動變成 PNG
    const blob = await new Promise<Blob | null>((r) => b.toBlob(r, 'image/webp', 0.9))
    if (!blob) throw new Error('圖片處理失敗，請再試一次')
    return { blob, solid: clear < a.width * a.height * 0.01 }
  } finally {
    URL.revokeObjectURL(url)
  }
}
