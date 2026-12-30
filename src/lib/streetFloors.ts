import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from './supabase'
import { PHOTO_BUCKET, useSignedUrls } from './receipts'
import type { RoomView, ThemeKey } from './streetRoom'

/** 開發大樓的樓層（0069）：每位夥伴或管理員一層，自己布置 */
export interface FloorGame {
  title: string
  text: string
  image: string | null
  url: string
}
export interface Floor {
  owner: string
  owner_name: string | null
  floor: number
  name: string
  intro: string
  theme: ThemeKey
  props: string[]
  games: FloorGame[]
  links: { title: string; url: string }[]
  npc: { look: string; name: string; lines: string[] } | null
  hidden: boolean
}
export type FloorDraft = Pick<Floor, 'name' | 'intro' | 'theme' | 'props' | 'games' | 'links' | 'npc'>

export const MAX_GAMES = 3
export const MAX_LINKS = 6
export const MAX_LINES = 6

export const themeNames: Record<ThemeKey, string> = {
  wood: '木造工作室',
  neon: '霓虹機房',
  ocean: '海底實驗室',
  forest: '森林小屋',
  candy: '糖果屋',
  space: '太空站',
}
export const npcLooks: Record<string, string> = { host: '你的分身（你的像素角色）', helper: '香腸', penguin: '企鵝', kitty: '貓咪' }
export const propNames: Record<string, string> = { '': '不放', lantern: '燈籠', plant: '發財樹', cat: '招財貓', arcade: '遊戲機台', statue: '香腸銅像' }

const problem = (e: { code?: string; message: string }) => new Error(e.code === 'PGRST202' ? '請先執行 0069 的 SQL' : e.message)

export function useStreetFloors() {
  const [floors, setFloors] = useState<Floor[]>([])
  const [missing, setMissing] = useState(false) // 還沒執行 0069
  const reload = useCallback(async () => {
    const { data, error } = await supabase.rpc('street_floor_list')
    setMissing(error?.code === 'PGRST202')
    if (!error) setFloors((data as Floor[] | null) ?? [])
  }, [])
  useEffect(() => void Promise.resolve().then(reload), [reload])

  // 有人改了樓層：錯開重讀，避免大家同時查詢
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const changed = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void reload(), 500 + Math.random() * 1500)
  }, [reload])

  const call = useCallback(
    async (fn: 'save' | 'leave' | 'hide', args: object) => {
      const { data, error } = await supabase.rpc(`street_floor_${fn}`, args)
      if (error) throw problem(error)
      await reload()
      return data as number | null
    },
    [reload],
  )
  return { floors, missing, changed, call }
}

/** 遊戲畫面需要的內容；圖片換成可以讀取的網址 */
export function useRoomView(floor: Floor | undefined): RoomView | null {
  const paths = useMemo(() => floor?.games.flatMap((g) => g.image ?? []) ?? [], [floor])
  const urls = useSignedUrls(paths, PHOTO_BUCKET)
  return useMemo(
    () =>
      floor
        ? {
            floor: floor.floor,
            name: floor.name,
            owner: floor.owner,
            ownerName: floor.owner_name ?? '未命名',
            theme: floor.theme,
            props: floor.props,
            games: floor.games.map((g) => ({ title: g.title, image: (g.image && urls[g.image]) || null })),
            links: floor.links.length,
            npc: floor.npc,
          }
        : null,
    [floor, urls],
  )
}
