import { MapPin } from 'lucide-react'

/** 活動地點；有填地圖連結時，點了會在新分頁開地圖 */
export default function EventPlace({
  location,
  url,
  size = 14,
}: {
  location: string | null
  url?: string | null
  size?: number
}) {
  if (!location) return null
  return (
    <span>
      <MapPin size={size} />{' '}
      {url && /^https?:\/\//.test(url) ? (
        <a className="place-link" href={url} target="_blank" rel="noreferrer" title="在地圖上查看">
          {location}
        </a>
      ) : (
        location
      )}
    </span>
  )
}
