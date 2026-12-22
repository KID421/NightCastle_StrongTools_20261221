import { useState } from 'react'
import { Check, ChevronDown, Search, X } from 'lucide-react'
import type { Profile } from '../lib/supabase'
import { usePopover } from '../lib/popover'
import Avatar from './Avatar'

/** 疊在一起的頭像，超過 max 位顯示 +N */
export function AvatarStack({
  people,
  size = 22,
  max = 3,
}: {
  people: (Profile | undefined)[]
  size?: number
  max?: number
}) {
  const list = people.filter(Boolean) as Profile[]
  if (!list.length) return <Avatar size={size} />
  const shown = list.slice(0, max)
  const rest = list.length - shown.length
  return (
    <span className="avatar-stack" title={list.map((p) => p.display_name).join('、')}>
      {shown.map((p) => (
        <Avatar key={p.id} profile={p} size={size} />
      ))}
      {rest > 0 && (
        <span className="avatar more" style={{ width: size, height: size, fontSize: size * 0.42 }}>
          +{rest}
        </span>
      )}
    </span>
  )
}

/** 負責人複選：點開勾選多位夥伴，順序＝勾選順序（第一位為主要負責人） */
export default function MemberPicker({
  members,
  value,
  onChange,
  placeholder = '未指派',
  disabled,
  noun = '夥伴',
  ranked = true,
}: {
  members: Profile[]
  value: string[]
  onChange: (ids: string[]) => void
  placeholder?: string
  disabled?: boolean
  /** 搜尋框與空白時怎麼稱呼這些人 */
  noun?: string
  /** 第一位是不是主要負責人 */
  ranked?: boolean
}) {
  const pop = usePopover(280, 340)
  const [q, setQ] = useState('')
  const picked = value.map((id) => members.find((m) => m.id === id)).filter(Boolean) as Profile[]
  const filtered = members.filter((m) => (m.display_name ?? '').toLowerCase().includes(q.trim().toLowerCase()))

  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id])

  return (
    <div className="member-picker">
      <button
        ref={pop.anchor}
        type="button"
        className="picker-btn"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={pop.open}
        onClick={() => pop.setOpen((o) => !o)}
      >
        {picked.length ? (
          <span className="picked-names">
            <AvatarStack people={picked} size={20} max={4} />
            <span className="ellipsis">{picked.map((p) => p.display_name).join('、')}</span>
          </span>
        ) : (
          <span className="muted">{placeholder}</span>
        )}
        <ChevronDown size={14} className="muted" />
      </button>

      {pop.open && (
        <div ref={pop.panel} className="popover picker-pop" style={pop.style} role="listbox" aria-multiselectable>
          {members.length > 6 && (
            <label className="search picker-search">
              <Search size={14} />
              <input autoFocus placeholder={`搜尋${noun}`} value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
          )}
          <div className="picker-list">
            {filtered.map((m) => {
              const on = value.includes(m.id)
              return (
                <button
                  key={m.id}
                  type="button"
                  role="option"
                  aria-selected={on}
                  className={`picker-item ${on ? 'on' : ''}`}
                  onClick={() => toggle(m.id)}
                >
                  <span className={`picker-check ${on ? 'on' : ''}`}>{on && <Check size={12} />}</span>
                  <Avatar profile={m} size={22} />
                  <span className="ellipsis">{m.display_name}</span>
                  {ranked && on && value[0] === m.id && value.length > 1 && <span className="chip">主要</span>}
                </button>
              )
            })}
            {filtered.length === 0 && <div className="muted small-text picker-empty">找不到{noun}</div>}
          </div>
          {value.length > 0 && (
            <div className="picker-foot">
              <span className="muted small-text">已選 {value.length} 位</span>
              <button type="button" className="ghost small" onClick={() => onChange([])}>
                <X size={13} /> 清除
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
