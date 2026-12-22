import { useEffect, useState } from 'react'
import { MessageCircle } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { ChartPanel, TrendChart } from './charts'
import { num, slotLabel } from './report'

interface Stats {
  since: string | null
  days: { day: string; members: number | null; online: number | null }[]
}

/** 夜城 Discord 每天的人數（0035） */
export default function DiscordTab({ from, to }: { from: string; to: string }) {
  const [data, setData] = useState<Stats | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let alive = true
    supabase.rpc('discord_stats_report', { p_from: from, p_to: to }).then(({ data, error }) => {
      if (!alive) return
      if (error) return setError(error.code === 'PGRST202' ? '請先在 Supabase 執行 0035_discord_sync。' : error.message)
      setError('')
      setData(data as Stats)
    })
    return () => {
      alive = false
    }
  }, [from, to])

  if (!data && !error) return <div className="skeleton" style={{ height: 420 }} />
  const days = data?.days ?? []
  const known = days.filter((d) => d.members !== null)
  if (error || !known.length) {
    return (
      <div className="empty-state">
        <MessageCircle size={26} />
        <p>{error || (data?.since ? '這段期間沒有 Discord 人數紀錄。' : '在「通知設定」打開 Discord 同步後，就會開始記錄人數。')}</p>
      </div>
    )
  }

  const diff = known[known.length - 1].members! - known[0].members!
  const labels = days.map((d) => slotLabel(d.day, false))
  const longLabels = days.map((d) => slotLabel(d.day, false, true))
  const chart = (key: 'members' | 'online', title: string, sub: string, color: string) => (
    <ChartPanel
      title={title}
      sub={sub}
      table={{ head: ['日期', title], rows: days.map((d, i) => [longLabels[i], d[key] === null ? '—' : num(d[key])]) }}
    >
      <TrendChart
        kind="line"
        name={title}
        labels={labels}
        longLabels={longLabels}
        series={[{ key, label: title, color, values: days.map((d) => d[key]) }]}
        format={num}
      />
    </ChartPanel>
  )

  return (
    <div className="ins-body">
      {chart(
        'members',
        '伺服器成員',
        known.length > 1 ? `${slotLabel(known[0].day, false)} 到現在${diff === 0 ? '人數持平' : diff > 0 ? `增加 ${num(diff)} 人` : `減少 ${num(-diff)} 人`}` : '每天讀到的人數',
        'var(--accent)',
      )}
      {chart('online', '在線人數', '每天同步時的在線人數，平常是晚上 8 點', '#00a888')}
      <p className="muted ins-foot">
        人數是 Discord 提供的約略值，從 {new Date(data!.since!).toLocaleDateString('zh-TW')} 開始記錄，之前的數字無法補回。
      </p>
    </div>
  )
}
