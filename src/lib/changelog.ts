export type ChangeKind = 'new' | 'improve' | 'fix'

export interface Release {
  version: string
  date: string
  /** GitHub PR 編號 */
  pr?: number
  title: string
  items: { kind: ChangeKind; text: string }[]
  /** 官網「版本更新」公告：寫給訪客看的內容。沒有這一段的版本不會出現在官網 */
  announce?: { title: string; text: string }
}

export const changeKinds: Record<ChangeKind, { label: string; tone: string }> = {
  new: { label: '新增', tone: 'pos' },
  improve: { label: '改善', tone: 'accent' },
  fix: { label: '修正', tone: 'warn' },
}

const files = import.meta.glob<Omit<Release, 'version'>>('../changelog/*.json', { eager: true, import: 'default' })

/** 所有版本，新的在前。每個版本一個檔案，檔名就是版本號 */
export const releases: Release[] = Object.entries(files)
  .map(([path, r]) => ({ ...r, version: path.replace(/^.*\/|\.json$/g, '') }))
  .sort((a, b) => b.version.localeCompare(a.version, 'en', { numeric: true }))

/** 有寫官網公告的版本 */
export const announcements = releases.flatMap((r) =>
  r.announce ? [{ version: r.version, date: r.date, ...r.announce }] : [],
)
