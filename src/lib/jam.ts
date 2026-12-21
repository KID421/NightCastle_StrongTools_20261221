import { useEffect, useState } from 'react'
import type { JamScore, JamTeam, Project } from './supabase'

/** 每秒更新的現在時間（倒數用） */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(id)
  }, [ms])
  return now
}

export function jamPhase(p: Pick<Project, 'jam_starts_at' | 'jam_ends_at'>, now: number) {
  const s = p.jam_starts_at ? new Date(p.jam_starts_at).getTime() : null
  const e = p.jam_ends_at ? new Date(p.jam_ends_at).getTime() : null
  if (s && now < s) return { phase: 'before' as const, target: s, label: '距離開始' }
  if (e && now < e) return { phase: 'running' as const, target: e, label: '剩餘時間' }
  if (e) return { phase: 'ended' as const, target: e, label: '已結束' }
  return { phase: 'unset' as const, target: null, label: '尚未設定時間' }
}

export function splitDuration(ms: number) {
  const t = Math.max(0, Math.floor(ms / 1000))
  return { d: Math.floor(t / 86400), h: Math.floor((t % 86400) / 3600), m: Math.floor((t % 3600) / 60), s: t % 60 }
}

export const pad = (n: number) => String(n).padStart(2, '0')

/** 排行榜：每隊各評分項目的平均，總分＝各項平均相加 */
export function leaderboard(teams: JamTeam[], scores: JamScore[], criteria: string[]) {
  return teams
    .map((t) => {
      const mine = scores.filter((s) => s.team_id === t.id)
      const per: Record<string, number> = {}
      for (const c of criteria) {
        const vals = mine.map((s) => s.scores[c]).filter((v): v is number => typeof v === 'number')
        if (vals.length) per[c] = vals.reduce((a, b) => a + b, 0) / vals.length
      }
      const total = Object.values(per).reduce((a, b) => a + b, 0)
      return { team: t, per, total, judges: mine.length }
    })
    .sort((a, b) => b.total - a.total)
}
