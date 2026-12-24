import { Cookie, Hand, Music } from 'lucide-react'
import type { PetAct } from './engine'

const acts: { act: PetAct; label: string; icon: typeof Hand }[] = [
  { act: 'pat', label: '摸摸', icon: Hand },
  { act: 'feed', label: '餵點心', icon: Cookie },
  { act: 'dance', label: '跳舞', icon: Music },
]

/** 官網訪客視窗的互動按鈕；和 PetChat 裡那一排相同，改的時候兩邊一起改 */
export default function PetActs({ onAct }: { onAct: (a: PetAct) => void }) {
  return (
    <div className="pet-acts">
      {acts.map(({ act, label, icon: Icon }) => (
        <button key={act} className="ghost small" onClick={() => onAct(act)}>
          <Icon size={14} /> {label}
        </button>
      ))}
    </div>
  )
}
