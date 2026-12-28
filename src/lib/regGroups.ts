import type { RegQuestion, Registration } from './supabase'

export interface RegGroup {
  key: string
  label: string
  match: (answer: string) => boolean
}

/**
 * 把單選題的回答變成名單分類：每個選項一類，沒填的人另成一類。
 * 第一個選項是「不…」（例如「不喝酒」）而且其他選項有好幾種時，多一個合計「喝酒」。
 */
export function questionGroups(q: RegQuestion, regs: Pick<Registration, 'answers'>[]): RegGroup[] {
  const options = q.options ?? []
  const used = new Set(regs.map((r) => r.answers?.[q.id] ?? ''))
  // 改過選項後，舊的回答也要看得到
  const old = [...used].filter((a) => a && !options.includes(a))
  const groups: RegGroup[] = [...options, ...old].map((o) => ({ key: `=${o}`, label: o, match: (a) => a === o }))
  const no = options[0]
  if (options.length > 2 && /^不.+/.test(no))
    groups.splice(1, 0, { key: 'yes', label: no.slice(1), match: (a) => a !== '' && a !== no })
  if (used.has('')) groups.push({ key: 'none', label: '未填', match: (a) => a === '' })
  return groups
}
