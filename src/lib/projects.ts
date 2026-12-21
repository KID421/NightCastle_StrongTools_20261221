import { useCallback, useEffect, useState } from 'react'
import { supabase, type Project, type ProjectStatus } from './supabase'
import { useRealtime } from './realtime'

export const projectStatuses: { value: ProjectStatus; label: string; color: string }[] = [
  { value: 'planning', label: '籌備中', color: '#e8b520' },
  { value: 'active', label: '進行中', color: '#2f8fdf' },
  { value: 'done', label: '已結束', color: '#2fa86b' },
  { value: 'archived', label: '已封存', color: '#6b6f80' },
]

export const statusOf = (s: ProjectStatus) => projectStatuses.find((x) => x.value === s) ?? projectStatuses[0]

/** 所有活動專案，含即時更新 */
export function useProjects() {
  const [projects, setProjects] = useState<Project[]>([])
  const [loaded, setLoaded] = useState(false)
  const reload = useCallback(async () => {
    const { data } = await supabase
      .from('projects')
      .select('*')
      .order('starts_on', { ascending: false, nullsFirst: true })
      .order('created_at', { ascending: false })
    if (data) setProjects(data as Project[])
    setLoaded(true)
  }, [])
  useEffect(() => {
    void reload()
  }, [reload])
  useRealtime('projects', reload)
  return { projects, loaded, reload }
}

/** 依名稱找專案；找不到就自動建立（記帳時手打新活動名稱用） */
export async function resolveProjectId(name: string, known: Project[]): Promise<string | null> {
  const n = name.trim()
  if (!n) return null
  const hit = known.find((p) => p.name === n)
  if (hit) return hit.id
  const { data: found } = await supabase.from('projects').select('id').eq('name', n).maybeSingle()
  if (found) return (found as { id: string }).id
  const { data, error } = await supabase.from('projects').insert({ name: n, status: 'active' }).select('id').single()
  if (error) throw error
  return (data as { id: string }).id
}

/** 活動日期顯示：12/25 – 12/27 */
export function projectDates(p: Pick<Project, 'starts_on' | 'ends_on'>) {
  const f = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`
  if (!p.starts_on) return '未定日期'
  if (!p.ends_on || p.ends_on === p.starts_on) return f(p.starts_on)
  return `${f(p.starts_on)} – ${f(p.ends_on)}`
}
