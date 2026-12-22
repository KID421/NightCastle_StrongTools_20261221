import { useAuth } from '../auth/AuthProvider'
import { useMembers } from '../lib/members'
import PostsBoard from '../components/posts/PostsBoard'

/** 最新消息：夜城內部公告，管理員可以置頂 */
export default function News() {
  const { profile } = useAuth()
  const members = useMembers()
  return (
    <section className="page news-page">
      <PostsBoard
        scope={{
          projectId: null,
          scopeName: '最新消息',
          title: '最新消息',
          emptyHint:
            profile?.role === 'guest'
              ? '目前還沒有消息。'
              : '公告、活動預告、規則更新都可以發在這裡；可以 @ 標記夥伴、加 #標籤，發布時會同步通知 Discord。',
          baseParams: {},
        }}
        members={members}
        meId={profile?.id}
        isAdmin={profile?.role === 'admin'}
        readOnly={profile?.role === 'guest'}
      />
    </section>
  )
}
