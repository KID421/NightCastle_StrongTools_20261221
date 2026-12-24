import { useSyncExternalStore } from 'react'

/** 桌面寵物的設定與台詞。設定只存在這台裝置的瀏覽器 */

export const DEFAULT_PET_NAME = '小腸'
export const MAX_PET_NAME = 8

interface PetPrefs {
  hidden: boolean
  name: string
}

const KEY = 'nc_pet'

function load(): PetPrefs {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<PetPrefs>
    return { hidden: p.hidden === true, name: cleanPetName(p.name) }
  } catch {
    return { hidden: false, name: DEFAULT_PET_NAME }
  }
}

/** 名字會放進 AI 的提示詞，所以只留文字、數字和空格 */
export function cleanPetName(raw: unknown): string {
  const name = String(raw ?? '').replace(/[^\p{L}\p{N} ]/gu, '').trim()
  return [...name].slice(0, MAX_PET_NAME).join('') || DEFAULT_PET_NAME
}

let prefs = load()
const listeners = new Set<() => void>()

export function setPetPrefs(next: Partial<PetPrefs>) {
  prefs = { ...prefs, ...next }
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs))
  } catch {
    // 瀏覽器不給存時，這次開啟期間仍有效
  }
  listeners.forEach((f) => f())
}

export function usePetPrefs() {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    () => prefs,
  )
}

const pick = (list: string[]) => list[Math.floor(Math.random() * list.length)]

export type PetMoment = 'idle' | 'site' | 'pat' | 'feed' | 'dance' | 'grab' | 'land' | 'wake'

const lines: Record<PetMoment, string[]> = {
  idle: ['點我可以聊天喔', '想知道最近的活動嗎？問我！', '坐很久了，起來動一動吧', '記得喝水', '要不要去夜城街道散步？', '今天簽到領夜幣了嗎？'],
  site: ['往下滑，看看最近的活動', '摸摸我嘛', '夜城街道很好逛，有空來走走', '登入就能跟我聊天喔'],
  pat: ['嘿嘿，好舒服', '再摸一下嘛', '油油的，不要介意', '最喜歡你了！'],
  feed: ['好吃！謝謝你', '嗝，我又更飽滿了', '是飯糰！', '可以再來一個嗎？'],
  dance: ['看我的！', '左三圈，右三圈', '烤架上學來的舞步'],
  grab: ['哇！要去哪裡？', '好高喔！', '輕一點，皮會破'],
  land: ['安全著陸', '咚！', '呼，嚇我一跳'],
  wake: ['啊，我沒有睡著', '早安！', '我只是在閉目養神'],
}

export const petLine = (moment: PetMoment) => pick(lines[moment])

/** 打開網站時的招呼 */
export function petGreeting(hour = new Date().getHours()): string {
  if (hour < 5) return '這麼晚還沒睡，辛苦了'
  if (hour < 11) return '早安！今天也一起加油'
  if (hour < 14) return '午安，吃飽了嗎？'
  if (hour < 18) return '下午好，要不要摸摸我？'
  return '晚安，夜城醒來了'
}
