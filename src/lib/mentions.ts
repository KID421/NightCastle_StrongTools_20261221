import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { TAG_CHARS } from '../components/editor/tagChars'

/**
 * 待辦、行程、活動專案的說明是純文字，裡面可以有：
 *   @[名字](member:成員ID)  標記夥伴
 *   #標籤                   標籤（前面要是開頭、空白或括號，網址裡的 # 不算）
 * 資料庫會自動從說明取出 tags 與 mentions（0016）。
 */
export type TextToken =
  | { type: 'text'; text: string }
  | { type: 'mention'; id: string; label: string }
  | { type: 'tag'; tag: string }
  | { type: 'link'; url: string }
  | { type: 'br' }

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const TOKEN = new RegExp(
  `@\\[([^\\]\\n]{1,64})\\]\\(member:(${UUID})\\)` + // 1 名字 2 ID
    `|(^|[\\s(（])#(${TAG_CHARS}{1,40})` + // 3 前面的字 4 標籤
    `|(https?:\\/\\/[^\\s<>"'，。！？「」（）]+[^\\s<>"'.,!?，。！？「」（）)])` + // 5 網址
    `|(\\n)`,
  'g',
)

export function tokenize(text: string): TextToken[] {
  const out: TextToken[] = []
  let last = 0
  const push = (s: string) => {
    if (!s) return
    const prev = out[out.length - 1]
    if (prev?.type === 'text') prev.text += s
    else out.push({ type: 'text', text: s })
  }
  for (const m of text.matchAll(TOKEN)) {
    const start = m.index ?? 0
    push(text.slice(last, start))
    if (m[1] !== undefined) out.push({ type: 'mention', label: m[1], id: m[2] })
    else if (m[4] !== undefined) {
      push(m[3])
      out.push({ type: 'tag', tag: m[4] })
    } else if (m[5] !== undefined) out.push({ type: 'link', url: m[5] })
    else out.push({ type: 'br' })
    last = start + m[0].length
  }
  push(text.slice(last))
  return out
}

/** 顯示用：把標記換成「@名字」（給卡片摘要、通知等純文字場合） */
export const plainText = (text: string | null | undefined) =>
  (text ?? '').replace(new RegExp(`@\\[([^\\]\\n]{1,64})\\]\\(member:${UUID}\\)`, 'g'), '@$1')

/** 打開全站搜尋（例如點標籤時搜尋 #標籤） */
export function openSearch(q = '') {
  window.dispatchEvent(new CustomEvent('nc:search', { detail: q }))
}

/* ---------- 標籤建議清單（所有用過的標籤，快取 5 分鐘） ---------- */
let cache: { at: number; tags: string[] } | null = null
let inflight: Promise<string[]> | null = null

export function loadAllTags(force = false): Promise<string[]> {
  if (!force && cache && Date.now() - cache.at < 5 * 60_000) return Promise.resolve(cache.tags)
  inflight ??= Promise.resolve(supabase.rpc('all_tags'))
    .then(({ data }) => {
      const tags = ((data as { tag: string }[] | null) ?? []).map((r) => r.tag)
      cache = { at: Date.now(), tags }
      return tags
    })
    .catch(() => cache?.tags ?? [])
    .finally(() => (inflight = null))
  return inflight
}

export function useAllTags() {
  const [tags, setTags] = useState<string[]>(cache?.tags ?? [])
  useEffect(() => {
    let alive = true
    void loadAllTags().then((t) => alive && setTags(t))
    return () => {
      alive = false
    }
  }, [])
  return tags
}
