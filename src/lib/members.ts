import { useEffect, useState } from 'react'
import { supabase, type Profile, type Role } from './supabase'

export const roleLabel: Record<Role, string> = {
  pending: '待審核',
  guest: '一般成員',
  member: '夥伴',
  admin: '管理員',
}

/** 夥伴與管理員清單（給指派、@ 標記、顯示名稱用）；withGuests：也包含一般成員 */
export function useMembers(withGuests = false) {
  const [members, setMembers] = useState<Profile[]>([])
  useEffect(() => {
    supabase
      .from('profiles')
      .select('*')
      .in('role', withGuests ? ['guest', 'member', 'admin'] : ['member', 'admin'])
      .order('display_name')
      .then(({ data }) => setMembers((data as Profile[]) ?? []))
  }, [withGuests])
  return members
}

export function nameOf(members: Profile[], id: string | null) {
  if (!id) return '未指派'
  return members.find((m) => m.id === id)?.display_name ?? '未知'
}
