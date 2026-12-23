/**
 * 資料區（0050）：管理員自訂的雲端與資料連結。
 * 連結只存在資料庫，RLS 限制只有管理員讀得到；程式庫是公開的，不要把網址寫進程式碼。
 */
export interface ResourceLink {
  id: string
  name: string
  url: string
  /** 空白＝預設圖示；表情符號；或 data URL 圖片 */
  icon: string | null
  sort: number
}

export const isImageIcon = (icon: string | null) => !!icon?.startsWith('data:image/')

/** 沒打 https:// 也接受；不是網址就回傳 null */
export function normalizeUrl(input: string): string | null {
  const raw = input.trim()
  if (!raw || /\s/.test(raw)) return null
  const url = /^[a-z][a-z\d+.-]*:/i.test(raw) && !/^[^/]+\.[^/]+:\d/.test(raw) ? raw : `https://${raw}`
  try {
    const u = new URL(url)
    return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? url : null
  } catch {
    return null
  }
}

const ICON_SIDE = 160

/** 把圖片縮小成圖示大小，保留透明背景 */
export async function imageToIcon(file: File): Promise<string> {
  const src = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = src
    await img.decode()
    const scale = Math.min(1, ICON_SIDE / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.width * scale))
    canvas.height = Math.max(1, Math.round(img.height * scale))
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    // 不支援 WebP 輸出的瀏覽器（Safari）會自動改成 PNG
    return canvas.toDataURL('image/webp', 0.9)
  } catch {
    throw new Error('無法讀取這張圖片，請改用 PNG 或 JPG')
  } finally {
    URL.revokeObjectURL(src)
  }
}
