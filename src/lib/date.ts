/** 本地時區的 YYYY-MM-DD */
export function ymd(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })
}

export function formatDateTime(iso: string, allDay = false) {
  const d = new Date(iso)
  const date = d.toLocaleDateString('zh-TW', { month: 'numeric', day: 'numeric', weekday: 'short' })
  return allDay ? `${date} 全天` : `${date} ${formatTime(iso)}`
}

export const twd = (n: number) => `NT$ ${n.toLocaleString('zh-TW')}`

export function addDays(d: Date, n: number) {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

/** 截止日相對今天：overdue / today / soon（3 天內）/ later */
export function dueState(due: string | null) {
  if (!due) return null
  const today = ymd(new Date())
  if (due < today) return 'overdue'
  if (due === today) return 'today'
  if (due <= ymd(addDays(new Date(), 3))) return 'soon'
  return 'later'
}

export function shortDate(s: string) {
  const [, m, d] = s.split('-')
  return `${Number(m)}/${Number(d)}`
}

export function relativeDue(due: string) {
  const st = dueState(due)
  if (st === 'today') return '今天'
  const diff = Math.round((new Date(due).getTime() - new Date(ymd(new Date())).getTime()) / 86400000)
  if (diff === 1) return '明天'
  if (diff === -1) return '昨天'
  return shortDate(due)
}
