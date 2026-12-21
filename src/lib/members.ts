import { useEffect, useState } from 'react'
import { supabase, type Profile } from './supabase'

/** 開通的成員清單（給指派、顯示名稱用） */
export function useMembers() {
  const [members, setMembers] = useState<Profile[]>([])
  useEffect(() => {
    supabase
      .from('profiles')
      .select('*')
      .neq('role', 'pending')
      .order('display_name')
      .then(({ data }) => setMembers((data as Profile[]) ?? []))
  }, [])
  return members
}

export function nameOf(members: Profile[], id: string | null) {
  if (!id) return '未指派'
  return members.find((m) => m.id === id)?.display_name ?? '未知'
}
