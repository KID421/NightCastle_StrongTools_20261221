import type { Profile } from '../lib/supabase'

export default function Avatar({ profile, size = 24 }: { profile?: Profile | null; size?: number }) {
  const style = { width: size, height: size, fontSize: size * 0.45 }
  if (!profile) return <span className="avatar empty" style={style} title="未指派" />
  if (profile.avatar_url)
    return <img className="avatar" style={style} src={profile.avatar_url} alt="" title={profile.display_name ?? ''} />
  return (
    <span className="avatar" style={style} title={profile.display_name ?? ''}>
      {(profile.display_name ?? '?').slice(0, 1)}
    </span>
  )
}
