import { supabase } from './supabase'
import { PHOTO_BUCKET } from './receipts'

/** 無限白板（0051） */
export interface Whiteboard {
  id: string
  title: string
  project_id: string | null
  /** 小縮圖（data URL），離開白板時更新 */
  preview: string | null
  created_by: string | null
  created_at: string
  updated_by: string | null
  updated_at: string
}

export type BoardTemplate = 'blank' | 'brainstorm' | 'kanban' | 'flow' | 'retro'

export const boardTemplates: { id: BoardTemplate; label: string; about: string }[] = [
  { id: 'blank', label: '空白', about: '從零開始畫' },
  { id: 'brainstorm', label: '腦力激盪', about: '中間放主題，周圍貼點子' },
  { id: 'kanban', label: '分工看板', about: '要做、進行中、完成' },
  { id: 'flow', label: '活動流程', about: '從報到到散場的順序' },
  { id: 'retro', label: '活動回顧', about: '做得好、可改進、下次試試' },
]

/** 還沒執行 0051 */
export const boardsMissing = (e: { code?: string } | null) =>
  !!e && ['42P01', 'PGRST205', 'PGRST202', '42883'].includes(e.code ?? '')

export const boardFolder = (id: string) => `boards/${id}`

/** 刪除白板，再清掉它的圖片（資料庫只允許清除已刪除白板的圖片） */
export async function deleteBoard(id: string) {
  const { data, error } = await supabase.from('whiteboards').delete().eq('id', id).select('id')
  if (error) throw error
  if (!data?.length) throw new Error('只有建立者和管理員可以刪除白板')
  const bucket = supabase.storage.from(PHOTO_BUCKET)
  // 清不掉只會多佔一點空間，不影響刪除結果
  for (;;) {
    const { data: files } = await bucket.list(boardFolder(id), { limit: 100 })
    if (!files?.length) return
    const { data: removed } = await bucket.remove(files.map((f) => `${boardFolder(id)}/${f.name}`))
    if (!removed?.length) return
  }
}
