import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Check, Gamepad2, Globe, Pencil, Plus, Undo2 } from 'lucide-react'
import { isStaff, supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'
import { useMembers } from '../lib/members'
import { useRealtime } from '../lib/realtime'
import { useUI } from '../lib/ui'
import { useWorkEvents, workStatus, type Work, type WorkDetail } from '../lib/works'
import Drawer from '../components/Drawer'
import WorkBody from '../components/WorkBody'
import WorkForm from '../components/WorkForm'
import WorksGrid from '../components/WorksGrid'
import MentionText from '../components/MentionText'
import MdPreview from '../components/MdPreview'

type Tab = 'wall' | 'mine' | 'review'
type Item = WorkDetail & { row: Work }

const statusTag = (w: Item) => <span className={`tag ${workStatus[w.row.status].tone}`}>{workStatus[w.row.status].label}</span>

/** 作品牆：看作品、投稿；夥伴可以審核 */
export default function Works() {
  const { profile } = useAuth()
  const meId = profile?.id ?? ''
  const staff = isStaff(profile?.role)
  const isAdmin = profile?.role === 'admin'
  const { toast } = useUI()
  const members = useMembers(true)
  const events = useWorkEvents()
  const [params, setParams] = useSearchParams()
  const [rows, setRows] = useState<Work[] | null>(null)
  const [failed, setFailed] = useState(false)
  // 'new' 或正在修改的作品
  const [editing, setEditing] = useState<Work | 'new' | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('works')
      .select('*')
      .order('reviewed_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
    if (error) return setFailed(true)
    setFailed(false)
    setRows((data as Work[]) ?? [])
  }, [])
  useEffect(() => {
    void load()
  }, [load])
  useRealtime('works', load)

  const items = useMemo<Item[]>(
    () =>
      (rows ?? []).map((row) => ({
        ...row,
        author: members.find((m) => m.id === row.author_id)?.display_name ?? null,
        event: events.find((e) => e.id === row.project_id)?.name ?? row.event_name,
        row,
      })),
    [rows, members, events],
  )
  const canReview = (w: Work) => isAdmin || (staff && w.author_id !== meId)
  const lists: Record<Tab, Item[]> = {
    wall: items.filter((w) => w.row.status === 'approved'),
    mine: items.filter((w) => w.row.author_id === meId),
    // 先投稿的先審
    review: items
      .filter((w) => w.row.status === 'pending' && canReview(w.row))
      .sort((a, b) => a.row.updated_at.localeCompare(b.row.updated_at)),
  }
  const asked = params.get('tab')
  const tab: Tab = asked === 'mine' || (asked === 'review' && staff) ? (asked as Tab) : 'wall'
  const list = lists[tab]

  const openId = params.get('open')
  const opened = items.find((w) => w.id === openId)
  const patchParams = useCallback(
    (patch: Record<string, string | null>) =>
      setParams((prev) => {
        const p = new URLSearchParams(prev)
        for (const [k, v] of Object.entries(patch)) if (v) p.set(k, v)
        else p.delete(k)
        return p
      }),
    [setParams],
  )

  // 從通知點進來，但作品已經刪除或下架
  useEffect(() => {
    if (!rows || !openId || rows.some((r) => r.id === openId)) return
    toast('找不到這件作品，可能已經刪除或正在重新審核', 'info')
    patchParams({ open: null })
  }, [rows, openId, toast, patchParams])

  // 官網的「投稿作品」會帶 ?new=1 進來
  const wantNew = params.get('new') === '1'
  useEffect(() => {
    if (!wantNew) return
    setEditing('new')
    patchParams({ new: null })
  }, [wantNew, patchParams])

  if (failed) {
    return (
      <div className="empty-state">
        <strong>作品牆讀不到資料</strong>
        <p>如果是第一次使用，請管理員先在 Supabase SQL Editor 執行 0041_works_wall。</p>
        <button className="ghost small" onClick={() => void load()}>
          重試
        </button>
      </div>
    )
  }

  const tabs: { key: Tab; label: string }[] = [
    { key: 'wall', label: '作品牆' },
    { key: 'mine', label: `我的投稿${lists.mine.length ? `（${lists.mine.length}）` : ''}` },
    ...(staff ? [{ key: 'review' as const, label: `待審核${lists.review.length ? `（${lists.review.length}）` : ''}` }] : []),
  ]
  const empty: Record<Tab, { title: string; text: string }> = {
    wall: { title: '作品牆還是空的', text: '做過遊戲嗎？itch.io、Steam、手機遊戲都可以，投稿第一件吧。' },
    mine: { title: '你還沒有投稿', text: '投稿通過審核後，會同時出現在這裡和夜城官網。' },
    review: { title: '沒有等待審核的作品', text: '有人投稿時會收到通知。' },
  }

  return (
    <div className="works-page">
      <div className="page-head">
        <div>
          <h1>作品牆</h1>
          <p className="muted">放上你自己做的遊戲：itch.io、Steam、手機遊戲、Game Jam 作品都可以。審核通過後也會放上官網。</p>
        </div>
        <div className="row-left wrap">
          <Link to="/site/works" className="button-like ghost">
            <Globe size={15} /> 官網版
          </Link>
          <button onClick={() => setEditing('new')}>
            <Plus size={16} /> 投稿作品
          </button>
        </div>
      </div>

      <div className="tabs">
        {tabs.map((t) => (
          <button
            key={t.key}
            className={tab === t.key ? 'on' : ''}
            aria-pressed={tab === t.key}
            onClick={() => patchParams({ tab: t.key === 'wall' ? null : t.key })}
          >
            {t.label}
          </button>
        ))}
      </div>

      {rows === null ? (
        <div className="skeleton" style={{ height: 260 }} />
      ) : list.length === 0 ? (
        <div className="empty-state">
          <Gamepad2 size={28} />
          <strong>{empty[tab].title}</strong>
          <span>{empty[tab].text}</span>
        </div>
      ) : (
        <WorksGrid
          key={tab}
          works={list}
          filter={tab === 'wall'}
          badge={tab === 'mine' ? statusTag : undefined}
          linkTo={(w) => `/works?${new URLSearchParams({ ...(tab === 'wall' ? {} : { tab }), open: w.id })}`}
        />
      )}

      {opened && !editing && (
        <WorkDrawer
          key={opened.id}
          item={opened}
          canReview={canReview(opened.row)}
          canEdit={isAdmin || opened.row.author_id === meId}
          onEdit={() => setEditing(opened.row)}
          onClose={() => patchParams({ open: null })}
          onReviewed={(msg) => {
            toast(msg)
            patchParams({ open: null })
            void load()
          }}
        />
      )}
      {editing && (
        <WorkForm
          work={editing === 'new' ? null : editing}
          meId={meId}
          isAdmin={isAdmin}
          events={events}
          onClose={() => setEditing(null)}
          onSaved={(msg) => {
            const isNew = editing === 'new'
            setEditing(null)
            patchParams({ open: null, ...(isNew ? { tab: 'mine' } : {}) })
            toast(msg)
            void load()
          }}
        />
      )}
    </div>
  )
}

function WorkDrawer({
  item,
  canReview,
  canEdit,
  onEdit,
  onClose,
  onReviewed,
}: {
  item: Item
  canReview: boolean
  canEdit: boolean
  onEdit: () => void
  onClose: () => void
  onReviewed: (msg: string) => void
}) {
  const w = item.row
  const { toast } = useUI()
  const [rejecting, setRejecting] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const review = async (approve: boolean) => {
    setBusy(true)
    const { error } = await supabase.rpc('review_work', {
      p_id: w.id,
      p_approve: approve,
      p_note: approve ? null : note.trim(),
      p_seen: w.updated_at,
    })
    setBusy(false)
    if (error) return toast(error.message, 'error')
    onReviewed(approve ? '已通過，作品已放上作品牆與官網' : '已退回，作者會收到通知')
  }

  return (
    <Drawer
      title={
        <>
          {item.title} {w.status !== 'approved' && statusTag(item)}
        </>
      }
      onClose={onClose}
      footer={
        canEdit || canReview ? (
          rejecting ? (
            <>
              <span style={{ flex: 1 }} />
              <button className="ghost" onClick={() => setRejecting(false)} disabled={busy}>
                取消
              </button>
              <button className="danger-solid" onClick={() => void review(false)} disabled={busy || !note.trim()}>
                {w.status === 'approved' ? '下架並通知作者' : '退回並通知作者'}
              </button>
            </>
          ) : (
            <>
              {canEdit && (
                <button className="ghost" onClick={onEdit} disabled={busy}>
                  <Pencil size={15} /> 修改
                </button>
              )}
              <span style={{ flex: 1 }} />
              {canReview && w.status !== 'rejected' && (
                <button className="ghost" onClick={() => setRejecting(true)} disabled={busy}>
                  <Undo2 size={15} /> {w.status === 'approved' ? '下架' : '退回修改'}
                </button>
              )}
              {canReview && w.status !== 'approved' && (
                <button onClick={() => void review(true)} disabled={busy}>
                  <Check size={15} /> 通過並公開
                </button>
              )}
            </>
          )
        ) : undefined
      }
    >
      {rejecting && (
        <label className="work-reason">
          要請作者修改什麼？（作者會看到）
          <textarea autoFocus rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          <MdPreview text={note} />
        </label>
      )}
      {w.status === 'rejected' && w.review_note && (
        <div className="work-note">
          <strong>需要修改：</strong>
          <MentionText text={w.review_note} onTagClick={null} />
        </div>
      )}
      {item.event && (
        <small className="muted work-event">
          <Gamepad2 size={14} /> {item.event}
        </small>
      )}
      <WorkBody work={item} />
    </Drawer>
  )
}
