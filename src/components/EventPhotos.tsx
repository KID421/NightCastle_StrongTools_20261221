import { useState } from 'react'
import { Images } from 'lucide-react'
import { useEventPhotoUrls } from '../lib/eventPhotos'
import PhotoViewer from './PhotoViewer'

/** 公開頁面上的活動圖片：一排小圖，點開看大圖 */
export default function EventPhotos({ photos }: { photos: string[] | null | undefined }) {
  const [view, setView] = useState<number | null>(null)
  const paths = photos ?? []
  const thumbs = useEventPhotoUrls(paths, true)
  // 點開才需要原圖
  const full = useEventPhotoUrls(view === null ? [] : paths)
  if (!paths.length) return null
  return (
    <section className="event-photos">
      <h3>
        <Images size={17} /> 活動圖片 <small className="muted">點圖片可以放大</small>
      </h3>
      <div className="event-photos-grid">
        {paths.map((p, i) => (
          <button key={p} type="button" aria-label={`放大第 ${i + 1} 張活動圖片`} onClick={() => setView(i)}>
            {thumbs[p] ? <img src={thumbs[p]} alt="" loading="lazy" /> : <span className="skeleton" />}
          </button>
        ))}
      </div>
      {view !== null && (
        <PhotoViewer items={paths.map((p) => full[p] ?? '')} start={view} onClose={() => setView(null)} />
      )}
    </section>
  )
}
