import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Profile, Project } from '../lib/supabase'
import { groupOf, loadInvites, type Invite } from '../lib/invites'
import { useRealtime } from '../lib/realtime'
import InviteRows from './InviteRows'

/** 待辦裡要邀請的人；這張待辦跟邀請無關時不顯示 */
export default function TodoInvites({ todoId, projects, members }: { todoId: string; projects: Project[]; members: Profile[] }) {
  const [list, setList] = useState<Invite[]>([])
  const load = useCallback(() => {
    // 還沒執行 0081 時就當作沒有名單，不影響待辦
    loadInvites({ p_todo: todoId }).then(setList, () => {})
  }, [todoId])
  useEffect(load, [load])
  useRealtime('project_invites', load)
  useRealtime('registrations', load)

  const project = projects.find((p) => p.id === list[0]?.project_id)
  if (!project) return null
  const left = list.filter((i) => groupOf(i) === 'todo').length
  return (
    <div className="todo-invites">
      <div className="panel-head">
        <span className="prop-label">邀請名單（{left ? `還有 ${left} 位沒發送` : '全部處理完了'}）</span>
        <Link className="link small-text" to={`/projects/${project.id}?tab=invite`}>
          看完整名單
        </Link>
      </div>
      <InviteRows invites={list} project={project} members={members} onChanged={load} />
    </div>
  )
}
