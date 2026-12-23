import BoardList from '../components/BoardList'
import { useMembers } from '../lib/members'
import { useProjects } from '../lib/projects'

/** 白板：所有白板的入口 */
export default function Boards() {
  const members = useMembers()
  const { projects } = useProjects()
  return (
    <section className="page">
      <BoardList
        projects={projects}
        members={members}
        heading={
          <div>
            <h1>白板</h1>
            <p className="muted page-sub">沒有邊界的畫布，貼便利貼、畫流程、排場地，大家可以同時編輯。</p>
          </div>
        }
      />
    </section>
  )
}
