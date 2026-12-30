import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import { readDoll, type Doll } from './streetDoll'

/** 大家編輯過的像素角色（0089）；沒編輯過的人不在清單裡 */
export function useStreetDolls(me: string) {
  const [list, setList] = useState<Map<string, Doll>>(() => new Map())
  const [missing, setMissing] = useState(false) // 還沒執行 0089
  const reload = useCallback(async () => {
    const { data, error } = await supabase.rpc('street_doll_list')
    setMissing(error?.code === 'PGRST202')
    if (!error) setList(new Map(((data as { user_id: string; doll: unknown }[] | null) ?? []).map((d) => [d.user_id, readDoll(d.doll, d.user_id)])))
  }, [])
  useEffect(() => void Promise.resolve().then(reload), [reload])

  // 有人換了造型：錯開重讀，避免大家同時查詢
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const changed = useCallback(() => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void reload(), 500 + Math.random() * 1500)
  }, [reload])

  /** null＝換回原本的長相 */
  const save = useCallback(
    async (doll: Doll | null) => {
      const { error } = await supabase.rpc('street_doll_save', { p_doll: doll })
      if (error) throw new Error(error.code === 'PGRST202' ? '請先執行 0089 的 SQL' : error.message)
      setList((old) => {
        const next = new Map(old)
        if (doll) next.set(me, doll)
        else next.delete(me)
        return next
      })
    },
    [me],
  )
  return { list, missing, changed, save }
}
