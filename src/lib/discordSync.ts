import { supabase, supabaseAnonKey, supabaseUrl } from './supabase'

/** 呼叫 discord-sync Edge Function；不帶 task 時同步活動與人數 */
export async function callDiscordSync<T>(task?: 'activity' | 'match' | 'newcomers', extra: Record<string, unknown> = {}): Promise<T> {
  const { data: s } = await supabase.auth.getSession()
  let res: Response
  try {
    res = await fetch(`${supabaseUrl}/functions/v1/discord-sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${s.session?.access_token ?? ''}`,
      },
      body: JSON.stringify(task ? { task, ...extra } : {}),
    })
  } catch {
    throw new Error('連不到同步程式，請確認已部署 discord-sync Edge Function，並關閉 Verify JWT')
  }
  const data = await res.json().catch(() => ({}))
  if (res.status === 404) throw new Error('找不到同步程式，請先部署 discord-sync Edge Function')
  if (!res.ok) throw new Error(data.error ?? `同步程式錯誤（${res.status}）`)
  return data as T
}
