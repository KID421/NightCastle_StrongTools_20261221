import { useEffect, useState } from 'react'
import { supabase, type Profile } from './supabase'

/** 夥伴與管理員清單（給指派、@ 標記、顯示名稱用；一般成員不在內） */
export function useMembers() {
  const [members, setMembers] = useState<Profile[]>([])
  useEffect(() => {
    supabase
      .from('profiles')
      .select('*')
      .in('role', ['member', 'admin'])
      .order('display_name')
      .then(({ data }) => setMembers((data as Profile[]) ?? []))
  }, [])
  return members
}

export function nameOf(members: Profile[], id: string | null) {
  if (!id) return '未指派'
  return members.find((m) => m.id === id)?.display_name ?? '未知'
}
