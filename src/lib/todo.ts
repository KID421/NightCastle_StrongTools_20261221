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
