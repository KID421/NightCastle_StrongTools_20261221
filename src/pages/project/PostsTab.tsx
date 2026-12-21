import type { Profile, Project } from '../../lib/supabase'
import PostsBoard from '../../components/posts/PostsBoard'

/** 活動專案的「活動日誌」分頁 */
export default function PostsTab({
  project,
  members,
  meId,
  isAdmin,
}: {
  project: Project
  members: Profile[]
  meId: string | undefined
  isAdmin: boolean
}) {
  return (
    <PostsBoard
      scope={{
        projectId: project.id,
        scopeName: project.name,
        title: '活動日誌',
        emptyHint: '籌備過程、活動當天的照片和心得都可以記在這裡，之後回顧或做成果報告都方便。',
        baseParams: { tab: 'posts' },
      }}
      members={members}
      meId={meId}
      isAdmin={isAdmin}
    />
  )
}
