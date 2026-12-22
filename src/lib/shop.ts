import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { useRealtime } from './realtime'
import { streetSaved } from './streetStats'

/** 夜幣任務與商店（0039） */

export interface QuestSettings {
  checkin: number
  streak_bonus: number
  survey: number
  poll: number
  event: number
  sausage: number
  sausage_goal: number
  daily_cap: number
}

export type QuestTask = 'survey' | 'poll' | 'event' | 'sausage'

export interface QuestReward {
  task: QuestTask
  ref: string
  title: string
  amount: number
  at: string
}

export interface QuestStatus {
  today: string
  checked: boolean
  streak: number
  earned: number
  settings: QuestSettings
  /** 簽到後吃了幾根；還沒簽到是 null */
  sausages: number | null
  sausage_claimed: boolean
  rewards: QuestReward[]
  surveys_todo: number
  polls_todo: number
}

export type ShopKind = 'skin' | 'title' | 'decor' | 'goods'
/** 可以裝備在身上或擺在街上的 */
export type LookKind = Exclude<ShopKind, 'goods'>

export const shopKinds: Record<ShopKind, { label: string; hint: string }> = {
  goods: { label: '夜城周邊', hint: '兌換後由管理員當面或另外約時間交給你' },
  skin: { label: '香腸人造型', hint: '在夜城街道吃香腸變身時，會換成這個樣子' },
  title: { label: '稱號', hint: '顯示在街道的名字上方與個人頁面' },
  decor: { label: '街道裝飾', hint: '擺在夜城街道上，每個人都看得到，還會寫上你的名字' },
}

export interface ShopItem {
  id: string
  kind: ShopKind
  code: string | null
  name: string
  description: string | null
  photo: string | null
  price: number
  stock: number | null
  per_person: number | null
  sold: number
  active: boolean
  sort: number
}

export type OrderStatus = 'owned' | 'pending' | 'done' | 'cancelled'

export interface ShopOrder {
  id: string
  item_id: string
  user_id: string
  kind: ShopKind
  name: string
  price: number
  status: OrderStatus
  handled_at: string | null
  created_at: string
}

export const orderLabels: Record<OrderStatus, string> = {
  owned: '已擁有',
  pending: '待領取',
  done: '已領取',
  cancelled: '已取消，夜幣已退回',
}

/** 今天的任務狀態；夜幣有變動時重新讀取 */
export function useQuests() {
  const [status, setStatus] = useState<QuestStatus | null>(null)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(async () => {
    await streetSaved() // 剛從街道離開時，等香腸數存完再算
    const { data, error } = await supabase.rpc('quest_status')
    setError(error ? error.message : null)
    if (!error) setStatus(data as QuestStatus)
  }, [])
  useEffect(() => {
    void reload()
    // 分頁放著過夜，或去別的分頁填完問卷再回來
    const onShow = () => document.visibilityState === 'visible' && void reload()
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  }, [reload])
  useRealtime('coin_wallets', reload)
  return { status, error, setStatus }
}

/** 商店商品與自己的購買紀錄 */
export function useShop(userId: string) {
  const [items, setItems] = useState<ShopItem[] | null>(null)
  const [orders, setOrders] = useState<ShopOrder[]>([])
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(async () => {
    const [i, o] = await Promise.all([
      supabase.from('shop_items').select('*').order('sort').order('price'),
      supabase.from('shop_orders').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    ])
    const err = i.error ?? o.error
    setError(err ? err.message : null)
    if (err) return
    setItems(i.data as ShopItem[])
    setOrders(o.data as ShopOrder[])
  }, [userId])
  useEffect(() => {
    void reload()
  }, [reload])
  return { items, orders, error, reload }
}
