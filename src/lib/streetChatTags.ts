import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'

/**
 * 街道聊天裡的標記（0092）。存成文字：
 *   @[名字](member:成員ID)
 *   #[活動名稱](/e/報名網址) 或 #[活動名稱](/site/event/活動ID)
 */
export type ChatToken = { type: 'text'; text: string } | { type: 'member'; id: string; name: string } | { type: 'event'; path: string; name: string }

export interface ChatEvent {
  path: string
  name: string
  starts_on: string | null
  past: boolean
}

const TOKEN = /@\[([^\]]{1,64})\]\(member:([0-9a-f-]{36})\)|#\[([^\]]{1,64})\]\((\/(?:e|site\/event)\/[A-Za-z0-9_-]{1,80})\)/g

export function chatTokens(body: string): ChatToken[] {
  const out: ChatToken[] = []
  let last = 0
  for (const m of body.matchAll(TOKEN)) {
    if (m.index > last) out.push({ type: 'text', text: body.slice(last, m.index) })
    out.push(m[2] ? { type: 'member', id: m[2], name: m[1] } : { type: 'event', path: m[4], name: m[3] })
    last = m.index + m[0].length
  }
  if (last < body.length) out.push({ type: 'text', text: body.slice(last) })
  return out
}

/** 頭上的泡泡只顯示文字 */
export const chatPlain = (body: string) =>
  chatTokens(body)
    .map((t) => (t.type === 'text' ? t.text : t.type === 'member' ? `@${t.name}` : `🎫${t.name}`))
    .join('')

export const mentions = (body: string, id: string) => chatTokens(body).some((t) => t.type === 'member' && t.id === id)

/** 輸入框裡看到的文字，和送出時要換成的標記 */
export interface Pick {
  shown: string
  token: string
}
const clean = (name: string) => name.replace(/[[\]\n]/g, '').trim().slice(0, 64)
export const pickMember = (id: string, name: string): Pick => ({ shown: `@${clean(name)}`, token: `@[${clean(name)}](member:${id})` })
export const pickEvent = (e: ChatEvent): Pick => ({ shown: `#${e.name}`, token: `#[${e.name}](${e.path})` })

/** 長的先換，才不會把「#尾牙報名」換成「#尾牙」加「報名」 */
export function withTokens(text: string, picks: Pick[]) {
  const sorted = [...picks].sort((a, b) => b.shown.length - a.shown.length)
  let out = ''
  for (let i = 0; i < text.length; ) {
    const hit = sorted.find((p) => text.startsWith(p.shown, i))
    out += hit ? hit.token : text[i]
    i += hit ? hit.shown.length : 1
  }
  return out
}

/** 可以標記的活動；missing＝還沒執行 0092 */
export function useChatEvents() {
  const [events, setEvents] = useState<ChatEvent[]>([])
  const [missing, setMissing] = useState(false)
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('street_chat_events')
    setMissing(error?.code === 'PGRST202')
    if (!error) setEvents((data as ChatEvent[] | null) ?? [])
  }, [])
  useEffect(() => void Promise.resolve().then(load), [load])
  return { events, missing }
}
