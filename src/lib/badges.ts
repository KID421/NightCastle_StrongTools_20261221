import { supabase } from './supabase'

/** 成就徽章（0040）：資料庫依實際紀錄發放，這裡只放名稱與圖示 */
export interface BadgeState {
  badge: string
  goal: number
  progress: number
  /** null＝還沒達成 */
  earned_at: string | null
  /** 這次檢查才剛達成 */
  fresh: boolean
}

export const badgeInfo: Record<string, { icon: string; name: string; how: string }> = {
  sausage_1: { icon: '🌭', name: '第一口', how: '在夜城街道吃 1 根香腸' },
  sausage_100: { icon: '🔥', name: '百腸斬', how: '吃滿 100 根香腸' },
  sausage_1000: { icon: '👑', name: '香腸之王', how: '吃滿 1,000 根香腸' },
  street_1h: { icon: '🚶', name: '街道散步', how: '在夜城街道待滿 1 小時' },
  street_10h: { icon: '🌃', name: '夜城住民', how: '在夜城街道待滿 10 小時' },
  event_1: { icon: '🎪', name: '湊熱鬧', how: '參加 1 場限時街道活動' },
  roast_1: { icon: '🍖', name: '巨腸烤手', how: '和大家一起烤好 1 根巨大香腸' },
  jam_1: { icon: '🎮', name: 'Game Jam 創作者', how: '參加過平台上的 Game Jam' },
  poll_5: { icon: '🗳️', name: '意見領袖', how: '參與 5 次投票' },
  survey_3: { icon: '📝', name: '問卷達人', how: '填寫 3 份問卷' },
}

/** 檢查自己的進度並發放達標的徽章；尚未執行 0040 時傳回 null */
export async function syncBadges(): Promise<BadgeState[] | null> {
  const { data, error } = await supabase.rpc('sync_my_badges')
  if (error || !data) return null
  return (data as BadgeState[]).filter((b) => badgeInfo[b.badge])
}

export const freshText = (list: BadgeState[]) =>
  list
    .filter((b) => b.fresh)
    .map((b) => `${badgeInfo[b.badge].icon} 獲得徽章「${badgeInfo[b.badge].name}」`)
