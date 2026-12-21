import { useEffect, useState, type MouseEvent } from 'react'
import { hydrateImages, sanitize, toHtml } from '../lib/richtext'

/** 顯示日誌內容：消毒 HTML、把自己上傳的圖片換成限時網址；點圖片可放大 */
export default function RichContent({
  body,
  bucket,
  onImageClick,
  onTagClick,
}: {
  body: string
  bucket: string
  onImageClick?: (src: string) => void
  onTagClick?: (tag: string) => void
}) {
  const [html, setHtml] = useState(() => sanitize(toHtml(body)))

  useEffect(() => {
    let alive = true
    const clean = sanitize(toHtml(body))
    setHtml(clean)
    hydrateImages(clean, bucket).then((h) => alive && setHtml(sanitize(h)))
    return () => {
      alive = false
    }
  }, [body, bucket])

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const t = e.target as HTMLElement
    if (t.tagName === 'IMG' && onImageClick) onImageClick((t as HTMLImageElement).src)
    const tag = t.closest<HTMLElement>('span[data-type="hashtag"]')
    if (tag && onTagClick) onTagClick(tag.dataset.id ?? tag.dataset.label ?? '')
  }

  return <div className="rich-content" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
}
