import { supabase, supabaseAnonKey, supabaseUrl } from './supabase'

/** 工具人 AI（0052 與 Edge Function assistant） */
export type AiAudience = 'community' | 'staff' | 'admin'
export type AiStatus = 'pending' | 'answered' | 'unanswered' | 'failed'

export const aiAudiences: Record<AiAudience, string> = {
  community: '所有成員',
  staff: '夥伴和管理員',
  admin: '只有管理員',
}

export interface AiDoc {
  id: string
  title: string
  content: string
  audience: AiAudience
  enabled: boolean
  updated_at: string
}

export interface AiQuestion {
  id: string
  question: string
  answer: string | null
  sources: string[]
  status: AiStatus
  audience: AiAudience
  feedback: -1 | 1 | null
  created_at: string
}

export interface AiUsage {
  enabled: boolean
  /** 空值＝不限（管理員） */
  limit: number | null
  used: number
  /** 全站今天的題數，只有管理員拿得到 */
  total_used: number | null
}

export const MAX_QUESTION = 500

export async function askAssistant(
  question: string,
  conversation: string,
  as: AiAudience | null,
  /** 由桌面寵物回答時帶寵物的名字，語氣會換成寵物 */
  pet?: string,
): Promise<Pick<AiQuestion, 'id' | 'answer' | 'sources' | 'status'>> {
  const { data: s } = await supabase.auth.getSession()
  let res: Response
  try {
    res = await fetch(`${supabaseUrl}/functions/v1/assistant`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${s.session?.access_token ?? ''}`,
      },
      body: JSON.stringify({ question, conversation, as, pet }),
    })
  } catch {
    throw new Error('連不到工具人 AI，請檢查網路後再試。如果一直發生，請管理員確認已部署 assistant Edge Function，並關閉 Verify JWT')
  }
  const data = await res.json().catch(() => ({}))
  if (res.status === 404) throw new Error('工具人 AI 還沒部署，請管理員先部署 assistant Edge Function')
  if (!res.ok) throw new Error(data.error ?? `工具人 AI 錯誤（${res.status}）`)
  return data
}

const CONVERSATION_KEY = 'nc_ai_conversation'

/** 目前的對話；重新整理後會接著上次的 */
export function currentConversation(): string {
  return localStorage.getItem(CONVERSATION_KEY) ?? newConversation()
}

export function newConversation(): string {
  const id = crypto.randomUUID()
  localStorage.setItem(CONVERSATION_KEY, id)
  return id
}
