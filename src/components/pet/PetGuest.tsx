import { useEffect, useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Home, LogIn, X } from 'lucide-react'
import { setPetPrefs, usePetPrefs } from '../../lib/pet'
import type { PetAct } from './engine'
import PetActs from './PetActs'

/** 官網訪客點寵物時的小視窗：可以互動，聊天要先登入（工具人 AI 不開放未登入的人） */
export default function PetGuest({
  anchor,
  pending,
  limited,
  onAct,
  onClose,
}: {
  anchor: number
  /** 已登入但還沒開通 */
  pending: boolean
  /** 一般成員，聊天還沒開放 */
  limited: boolean
  onAct: (a: PetAct) => void
  onClose: () => void
}) {
  const { name } = usePetPrefs()
  const { pathname } = useLocation()
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div
      className="pet-chat pet-guest"
      role="dialog"
      aria-label={name}
      style={{ left: Math.max(12, Math.min(anchor - 150, window.innerWidth - 324)) }}
    >
      <header>
        <strong>{name}</strong>
        <span style={{ flex: 1 }} />
        <button className="icon-btn" title="關閉" aria-label="關閉" onClick={onClose}>
          <X size={17} />
        </button>
      </header>
      <p>
        嗨，我是{name}，夜城的香腸！
        {limited ? '聊天功能還沒開放，先陪我玩一下吧。' : pending ? '等管理員開通你的帳號，我們就能聊天了。' : '登入後就能跟我聊天，也可以問我夜城的事。'}
      </p>
      <PetActs onAct={onAct} />
      <div className="pet-guest-foot">
        {!pending && (
          <Link
            to="/login"
            className="site-btn small"
            // 登入後回到原本在看的頁面
            onClick={() => localStorage.setItem('nc_after_login', pathname === '/' ? '/site' : pathname)}
          >
            <LogIn size={14} /> 登入聊天
          </Link>
        )}
        <button className="ghost small" onClick={() => setPetPrefs({ hidden: true })}>
          <Home size={14} /> 讓牠回家
        </button>
      </div>
    </div>
  )
}
