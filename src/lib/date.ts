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
