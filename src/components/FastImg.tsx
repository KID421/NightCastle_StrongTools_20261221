import { useEffect, useState } from 'react'
import { PHOTO_BUCKET, useSignedUrls } from '../lib/receipts'
import { preloadImage } from '../lib/signedUrls'

/** 大圖：先顯示縮圖（通常已經在瀏覽器裡），原圖下載好再換上，不用看著空白等 */
export default function FastImg({ path, className, alt = '' }: { path: string; className?: string; alt?: string }) {
  const full = useSignedUrls([path], PHOTO_BUCKET)[path]
  const small = useSignedUrls([path], PHOTO_BUCKET, true)[path]
  const [loaded, setLoaded] = useState<string | null>(null)

  useEffect(() => {
    if (!full) return
    let alive = true
    void preloadImage(full).then((ok) => alive && ok && setLoaded(full))
    return () => {
      alive = false
    }
  }, [full])

  const src = full && loaded === full ? full : (small ?? full)
  return src ? <img className={className} src={src} alt={alt} /> : <span className={`skeleton ${className ?? ''}`} />
}
