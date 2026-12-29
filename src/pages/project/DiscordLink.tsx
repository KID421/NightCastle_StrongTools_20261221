import { useEffect, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { supabase, type Registration } from '../../lib/supabase'

/** 報名者的 Discord 名稱，點了開他的 Discord 個人檔案；沒有登入報名的舊資料找不到帳號，只顯示文字 */
export default function DiscordLink({ reg }: { reg: Registration }) {
  const [id, setId] = useState<string | null>(null)
  const userId = reg.user_id
  useEffect(() => {
    if (!userId) return
    let live = true
    supabase
      .from('profiles')
      .select('discord_id')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data }) => live && setId((data?.discord_id as string | null | undefined) ?? null))
    return () => {
      live = false
    }
  }, [userId])

  if (!id) return <>{reg.discord ?? '—'}</>
  return (
    <a href={`https://discord.com/users/${id}`} target="_blank" rel="noreferrer noopener" title="在 Discord 打開">
      {reg.discord || '開啟 Discord 帳號'} <ExternalLink size={13} />
    </a>
  )
}
