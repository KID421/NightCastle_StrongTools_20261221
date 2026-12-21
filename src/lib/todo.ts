import type { TodoStatus } from './supabase'

export const statuses: { status: TodoStatus; label: string; color: string }[] = [
  { status: 'todo', label: '待處理', color: '#8d8fa8' },
  { status: 'doing', label: '進行中', color: '#f2a93b' },
  { status: 'done', label: '已完成', color: '#3ec47e' },
]

export const priorities = [
  { value: 0, label: '無', color: '#5c5f78' },
  { value: 1, label: '低', color: '#5aa2f0' },
  { value: 2, label: '中', color: '#f2a93b' },
  { value: 3, label: '高', color: '#ef5b5b' },
]

/** 待辦的所有負責人（相容尚未執行 0013 的資料） */
export const todoOwners = (t: { assignee_ids?: string[] | null; assignee_id: string | null }) =>
  t.assignee_ids?.length ? t.assignee_ids : t.assignee_id ? [t.assignee_id] : []

/** 活動專案的所有負責人 */
export const projectLeads = (p: { lead_ids?: string[] | null; lead_id?: string | null }) =>
  p.lead_ids?.length ? p.lead_ids : p.lead_id ? [p.lead_id] : []
