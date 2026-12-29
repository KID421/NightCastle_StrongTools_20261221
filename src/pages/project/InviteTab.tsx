import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronDown, ClipboardPlus, Flame, UserPlus, UserSearch } from 'lucide-react'
import { supabase, type Profile, type Project } from '../../lib/supabase'
import {
  addInvites, addedText, defaultMessage, groupOf, inviteGroups, inviteMessage, inviteTokens, loadInvites, needSql, splitNames,
  type Invite, type InviteStatus,
} from '../../lib/invites'
import { useMembers } from '../../lib/members'
import { useRealtime } from '../../lib/realtime'
import { useUI } from '../../lib/ui'
import InviteRows from '../../components/InviteRows'
import InviteMatch from '../../components/InviteMatch'
import MemberPicker from '../../components/MemberPicker'

/** 活動的邀請名單：誰要邀請、發了沒、報名了沒（0081） */
export default function InviteTab({
  project,
  members,
  isAdmin,
  onProjectSaved,
}: {
  project: Project
  members: Profile[]
  isAdmin: boolean
  onProjectSaved: () => void
}) {
  const { toast, confirm } = useUI()
  const everyone = useMembers(true)
  const [list, setList] = useState<Invite[] | null>(null)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<InviteStatus | 'all'>('all')
  const [q, setQ] = useState('')
  const [names, setNames] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [owners, setOwners] = useState<string[]>([])
  const [due, setDue] = useState('')
  const [busy, setBusy] = useState(false)
  const [matching, setMatching] = useState<string[] | null>(null)
  const [message, setMessage] = useState(project.invite_message || defaultMessage)

  const load = useCallback(() => {
    loadInvites({ p_project: project.id }).then(
      (rows) => {
        setList(rows)
        setError('')
      },
      (e: Error) => setError(e.message),
    )
  }, [project.id])
  useEffect(load, [load])
  useRealtime('project_invites', load)
  useRealtime('registrations', load)

  const all = useMemo(() => list ?? [], [list])
  const count = (g: InviteStatus) => all.filter((i) => groupOf(i) === g).length
  const shown = all.filter((i) => (filter === 'all' || groupOf(i) === filter) && i.name.toLowerCase().includes(q.trim().toLowerCase()))
  // 只有還沒發送、也還沒放進待辦的人可以放進待辦
  const free = all.filter((i) => groupOf(i) === 'todo' && !i.todo_id)
  const chosen = free.filter((i) => picked.has(i.id))

  const add = async () => {
    const people = splitNames(names)
    if (!people.length) return
    setBusy(true)
    try {
      const r = await addInvites(project.id, people.map((name) => ({ name })))
      toast(addedText(r))
      setNames('')
      load()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
    setBusy(false)
  }

  const assign = async () => {
    setBusy(true)
    const { data, error } = await supabase.rpc('assign_invites', {
      p_project: project.id,
      p_ids: chosen.map((i) => i.id),
      p_assignees: owners,
      p_due: due || null,
    })
    setBusy(false)
    if (error) return toast(needSql(error), 'error')
    const r = data as { people: number; todos: number }
    toast(r.people ? `已把 ${r.people} 位放進 ${r.todos} 張待辦` : '這些人已經在待辦裡，或已經處理過了', r.people ? 'success' : 'info')
    setPicked(new Set())
    load()
  }

  const remove = async (i: Invite) => {
    const ok = await confirm({
      title: `把「${i.name}」移出名單？`,
      body: i.sent_at ? '這位已經發送過邀請。移出後發送紀錄也會刪除，之後可能會重複邀請；如果是不參加，改狀態就好。' : '之後可以再加回來。',
      danger: true,
      okLabel: '移出',
    })
    if (!ok) return
    const { error } = await supabase.from('project_invites').delete().eq('id', i.id)
    if (error) return toast(needSql(error), 'error')
    toast(`已移出「${i.name}」`)
    load()
  }

  const saveMessage = async () => {
    const text = message.trim()
    const { error } = await supabase
      .from('projects')
      .update({ invite_message: !text || text === defaultMessage ? null : text })
      .eq('id', project.id)
    if (error) return toast(needSql(error), 'error')
    toast('已儲存邀請訊息')
    onProjectSaved()
  }

  if (error) return <div className="empty-state">{error}</div>
  if (!list) return <div className="skeleton" style={{ height: 260 }} />

  return (
    <div className="invite-tab">
      <div className="panel invite-add">
        <textarea
          rows={1}
          aria-label="要加入名單的人"
          placeholder="輸入要邀請的人，可以一次貼上很多位"
          value={names}
          onChange={(e) => setNames(e.target.value)}
          onKeyDown={(e) => {
            // 選字時的 Enter 不送出
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              if (!matching && names.trim()) setMatching(splitNames(names))
            }
          }}
        />
        <button disabled={busy || !!matching || !names.trim()} onClick={() => setMatching(splitNames(names))}>
          <UserSearch size={15} /> 找 DC 帳號
        </button>
        <button className="ghost" disabled={busy || !!matching || !names.trim()} onClick={() => void add()}>
          <UserPlus size={15} /> 只用名字加入
        </button>
        <span className="invite-pick">
          <MemberPicker
            members={everyone.filter((m) => !all.some((i) => i.discord_id && i.discord_id === m.discord_id))}
            value={[]}
            noun="平台成員"
            ranked={false}
            placeholder="從平台成員選"
            onChange={(ids) => {
              const m = everyone.find((x) => x.id === ids[0])
              if (!m) return
              addInvites(project.id, [{ name: m.display_name ?? '', discord_id: m.discord_id ?? undefined }]).then(
                (r) => {
                  toast(addedText(r))
                  load()
                },
                (e: Error) => toast(e.message, 'error'),
              )
            }}
          />
        </span>
        {isAdmin && (
          <Link className="button-like" to={`/engagement?project=${project.id}`}>
            <Flame size={15} /> 從活躍成員挑選
          </Link>
        )}
      </div>

      {matching && (
        <InviteMatch
          projectId={project.id}
          names={matching}
          invites={all}
          members={everyone}
          onAdded={load}
          onClose={(left) => {
            setMatching(null)
            setNames(left.join('、'))
          }}
        />
      )}

      <details className="panel invite-message">
        <summary>
          <ChevronDown size={15} /> 邀請訊息
        </summary>
        <p className="muted small-text">
          按「複製並標記已發送」時會換成對方的名字，再貼到 Discord 傳給對方。可以用的代號：{inviteTokens.join(' ')}
        </p>
        <div className="invite-message-cols">
          <textarea rows={7} maxLength={2000} aria-label="邀請訊息" value={message} onChange={(e) => setMessage(e.target.value)} />
          <div className="pre invite-preview" aria-label="預覽">
            {inviteMessage({ ...project, invite_message: message }, all[0]?.name ?? '小夜')}
          </div>
        </div>
        <div className="row-left">
          <button className="small" onClick={() => void saveMessage()}>
            儲存訊息
          </button>
          {message !== defaultMessage && (
            <button className="ghost small" onClick={() => setMessage(defaultMessage)}>
              換回預設文字
            </button>
          )}
        </div>
      </details>

      <div className="invite-bar">
        <div className="chips">
          <button className={`chip-btn ${filter === 'all' ? 'on' : ''}`} aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
            全部 {all.length}
          </button>
          {inviteGroups.map((g) => (
            <button key={g.id} className={`chip-btn ${filter === g.id ? 'on' : ''}`} aria-pressed={filter === g.id} onClick={() => setFilter(g.id)}>
              {g.label} {count(g.id)}
            </button>
          ))}
        </div>
        <label className="search">
          <input placeholder="搜尋名字" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
      </div>

      {free.length > 0 && (
        <div className="invite-assign">
          <label className="check">
            <input
              type="checkbox"
              checked={chosen.length === free.length}
              onChange={() => setPicked(chosen.length === free.length ? new Set() : new Set(free.map((i) => i.id)))}
            />
            {chosen.length ? `已選 ${chosen.length} 位` : `全選還沒分配的 ${free.length} 位`}
          </label>
          {chosen.length > 0 && (
            <>
              <MemberPicker members={members} value={owners} onChange={setOwners} placeholder="誰負責邀請" ranked={false} />
              <label className="check">
                截止日 <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
              </label>
              <button disabled={busy} onClick={() => void assign()}>
                <ClipboardPlus size={15} /> 放進待辦
              </button>
              {owners.length > 1 && <small className="muted">會平均分給 {owners.length} 位，每人一張待辦</small>}
            </>
          )}
        </div>
      )}

      {all.length === 0 ? (
        <div className="empty-state">
          還沒有邀請名單。{isAdmin ? '可以從活躍成員挑選，或直接輸入名字。' : '輸入名字，或請管理員從活躍成員挑選。'}
        </div>
      ) : shown.length === 0 ? (
        <div className="empty-state small">沒有符合的人</div>
      ) : (
        <div className="panel">
          <InviteRows
            invites={shown}
            project={project}
            members={members}
            onChanged={load}
            selected={picked}
            onSelect={(id) =>
              setPicked((s) => {
                const next = new Set(s)
                if (!next.delete(id)) next.add(id)
                return next
              })
            }
            onRemove={(i) => void remove(i)}
          />
        </div>
      )}
      <p className="muted small-text">
        報名後會自動變成「已報名」。用不同名字報名、對不上的人，可以手動改狀態。
      </p>
    </div>
  )
}
