import { useEffect, useState } from 'react'
import { supabase } from './supabase'

const BUCKET = 'receipts'
export const PHOTO_BUCKET = 'project-photos'
const MAX_SIDE = 1600

/** 上傳前在瀏覽器縮圖壓縮成 JPEG，節省免費方案的儲存空間 */
async function compress(file: File): Promise<Blob> {
  if (file.type === 'image/gif') return file
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image()
      i.onload = () => resolve(i)
      i.onerror = reject
      i.src = url
    })
    const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * scale)
    canvas.height = Math.round(img.height * scale)
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.82))
    return blob && blob.size < file.size ? blob : file
  } catch {
    return file
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function uploadReceipt(txnId: string, file: File, bucket = BUCKET) {
  const blob = await compress(file)
  const ext = blob.type === 'image/jpeg' ? 'jpg' : (file.name.split('.').pop() ?? 'img').toLowerCase()
  const path = `${txnId}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from(bucket).upload(path, blob, { contentType: blob.type || file.type })
  if (error) throw error
  return path
}

export async function removeReceipts(paths: string[], bucket = BUCKET) {
  if (!paths.length) return
  const { error } = await supabase.storage.from(bucket).remove(paths)
  if (error) throw error
}

/** 私人檔案用限時網址顯示 */
export function useSignedUrls(paths: string[], bucket = BUCKET) {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const key = paths.join('|')
  useEffect(() => {
    if (!paths.length) return
    let alive = true
    supabase.storage
      .from(bucket)
      .createSignedUrls(paths, 3600)
      .then(({ data }) => {
        if (!alive || !data) return
        const m: Record<string, string> = {}
        for (const d of data) if (d.path && d.signedUrl) m[d.path] = d.signedUrl
        setUrls((prev) => ({ ...prev, ...m }))
      })
    return () => {
      alive = false
    }
  }, [key, bucket])
  return urls
}
