import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'

/** 連到需要登入的頁面：沒登入就先登入，登入後直接到那一頁 */
export default function MemberLink({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  const { session } = useAuth()
  return (
    <Link
      to={session ? to : '/login'}
      className={className}
      onClick={() => {
        if (!session) localStorage.setItem('nc_after_login', to)
      }}
    >
      {children}
    </Link>
  )
}
