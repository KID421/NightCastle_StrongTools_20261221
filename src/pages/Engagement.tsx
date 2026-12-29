import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowDown, EyeOff, RefreshCw, TriangleAlert, UserPlus, XCircle } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { callDiscordSync } from '../lib/discordSync'
import { addInvites, addedText, inviteGroups, isRegistered, needSql, regLabel, type InviteReg, type InviteStatus } from '../lib/invites'
import { useProjects } from '../lib/projects'
import { roleLabel } from '../lib/members'
import { formatDateTime, ymd } from '../lib/date'
import { useUI } from '../lib/ui'
import { Face } from '../components/InviteRows'

interface Person {
  discord_id: string
  name: string
  avatar_url: string | null
  role: 'pending' | 'guest' | 'member' | 'admin' | null
  messages: number
  active_days: number
  events: number
  checkins: number
  score: number
  invite: InviteStatus | null
  reg: InviteReg
}
interface Ranking {
  enabled: boolean | null
  state: { run_at: string | null; done: boolean; channels: number; skipped: number; remaining: number; error: string | null }
  excluded: { discord_id: string; name: string }[]
  people: Person[]
}
type SortKey = 'score' | 'messages' | 'active_days' | 'events'

const PICK = 50

/** 活躍成員排行，挑人加入活動邀請名單（0081）。只有管理員看得到 */
export default function Engagement() {
  const { toast, confirm } = useUI()
  const { projects, loaded } = useProjects()
  const [params, setParams] = useSearchParams()
  const [data, setData] = useState<Ranking | null>(null)
  const [error, setError] = useState('')
  const [sort, setSort] = useState<SortKey>('score')
  const [q, setQ] = useState('')
  const [hideStaff, setHideStaff] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [progress, setProgress] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const alive = useRef(true)

  // 沒指定活動時，選最近的一場
  const open = useMemo(() => projects.filter((p) => p.status === 'planning' || p.status === 'active'), [projects])
  const project = useMemo(() => {
    const today = ymd(new Date())
    const coming = open.filter((p) => p.starts_on && p.starts_on >= today).sort((a, b) => (a.starts_on! < b.starts_on! ? -1 : 1))
    return projects.find((p) => p.id === params.get('project')) ?? coming[0] ?? open[0] ?? null
  }, [projects, open, params])
  const projectId = project?.id ?? null

  const request = useRef(0)
  const load = useCallback(async () => {
    const mine = ++request.current
    const { data, error } = await supabase.rpc('engagement_ranking', { p_project: projectId })
    if (mine !== request.current) return
    if (error) return setError(needSql(error))
    setError('')
    setData(data as Ranking)
  }, [projectId])
  useEffect(() => {
    if (loaded) void load()
  }, [load, loaded])
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const refresh = async () => {
    setProgress('正在數發言次數…')
    try {
      // 第一次要讀 30 天，一次讀不完就接著讀；離開頁面後，每天的同步會繼續
      for (let i = 0; i < 40 && alive.current; i++) {
        const r = await callDiscordSync<{ activity?: { done: boolean; remaining: number } }>('activity')
        if (!r.activity) throw new Error('請重新部署 discord-sync Edge Function，才能統計發言次數')
        if (!alive.current) return
        await load()
        if (r.activity.done) {
          toast('排行已更新')
          break
        }
        setProgress(r.activity.remaining ? `還有 ${r.activity.remaining} 個頻道沒讀完…` : '正在查成員名稱…')
      }
    } catch (e) {
      toast((e as Error).message, 'error')
      void load()
    }
    setProgress(null)
  }

  const people = useMemo(() => {
    const word = q.trim().toLowerCase()
    return (data?.people ?? [])
      .filter((p) => (!hideStaff || (p.role !== 'member' && p.role !== 'admin')) && p.name.toLowerCase().includes(word))
      .sort((a, b) => b[sort] - a[sort] || b.score - a.score)
  }, [data, q, hideStaff, sort])
  const canPick = (p: Person) => !p.invite && !isRegistered(p.reg)
  const pickable = people.filter(canPick)
  const chosen = (data?.people ?? []).filter((p) => canPick(p) && picked.has(p.discord_id))

  const toggle = (id: string) =>
    setPicked((s) => {
      const next = new Set(s)
      if (!next.delete(id)) next.add(id)
      return next
    })

  const add = async () => {
    if (!project) return
    setSaving(true)
    try {
      const r = await addInvites(project.id, chosen.map((p) => ({ name: p.name, discord_id: p.discord_id })))
      toast(addedText(r))
      setPicked(new Set())
      await load()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
    setSaving(false)
  }

  const exclude = async (id: string, name: string, on: boolean) => {
    if (
      on &&
      !(await confirm({
        title: `不再統計「${name}」？`,
        body: '會刪除這位的發言次數，之後也不再計算。可以在頁面下方恢復，恢復後從那時開始重新計算。',
        okLabel: '不再統計',
      }))
    )
      return
    const { error } = await supabase.rpc('engagement_exclude', { p_discord: id, p_excluded: on })
    if (error) return toast(needSql(error), 'error')
    toast(on ? `已不再統計「${name}」` : `已恢復統計「${name}」`)
    void load()
  }

  const enable = async (on: boolean) => {
    if (
      !on &&
      !(await confirm({
        title: '停用發言統計？',
        body: '會刪除所有人的發言次數，並停止每天的統計。邀請名單不受影響。',
        danger: true,
        okLabel: '停用並刪除',
      }))
    )
      return
    const { error } = await supabase.rpc('engagement_enable', { p_enabled: on })
    if (error) return toast(needSql(error), 'error')
    toast(on ? '已開啟，按「更新排行」開始統計' : '已停用並刪除發言次數')
    void load()
  }

  const th = (k: SortKey, label: string) => (
    <th className="num" aria-sort={sort === k ? 'descending' : 'none'}>
      <button className="ins-sort" onClick={() => setSort(k)}>
        {label} {sort === k && <ArrowDown size={12} />}
      </button>
    </th>
  )

  const st = data?.state
  return (
    <section className="engage">
      <div className="page-head">
        <div>
          <h1>活躍成員</h1>
          <p className="muted page-sub">近 30 天互動最多的人，挑進活動的邀請名單。只有管理員看得到。</p>
        </div>
        {data?.enabled !== false && (
          <button className="ghost" disabled={!data || progress !== null} onClick={() => void refresh()}>
            <RefreshCw size={15} className={progress ? 'spin' : ''} /> {progress ?? '更新排行'}
          </button>
        )}
      </div>

      {error && <div className="empty-state">{error}</div>}
      {!data && !error && <div className="skeleton" style={{ height: 320 }} />}

      {data && !error && (
        <>
          {data.enabled === false ? (
            <p className="warn-text small-text dc-status">
              <TriangleAlert size={15} /> 發言統計已停用，目前只依活動報名與報到排序。
              <button className="link-button" onClick={() => void enable(true)}>
                開啟統計
              </button>
            </p>
          ) : st?.error ? (
            <p className="error small-text dc-status">
              <XCircle size={15} /> {st.error}
            </p>
          ) : !st?.run_at ? (
            <p className="warn-text small-text dc-status">
              <TriangleAlert size={15} /> 還沒統計過 Discord 發言，目前只依活動報名與報到排序。按「更新排行」開始，第一次可能要幾分鐘。
            </p>
          ) : (
            <p className="muted small-text dc-status">
              {formatDateTime(st.run_at)} 更新，統計了 {st.channels} 個公開頻道
              {st.skipped > 0 && `，略過 ${st.skipped} 個非公開、限制級或讀不到的頻道`}
              {!st.done && '。還沒全部讀完，排名可能會變'}
            </p>
          )}

          <div className="filter-bar engage-bar">
            <label className="check">
              要邀請參加
              <select value={projectId ?? ''} onChange={(e) => setParams({ project: e.target.value }, { replace: true })}>
                {!project && <option value="">還沒有活動</option>}
                {projects
                  .filter((p) => open.includes(p) || p.id === projectId)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="search">
              <input placeholder="搜尋名字" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <label className="check">
              <input type="checkbox" checked={hideStaff} onChange={(e) => setHideStaff(e.target.checked)} /> 不列出夥伴與管理員
            </label>
            <span style={{ flex: 1 }} />
            <button
              className="ghost small"
              disabled={!project || !pickable.length}
              onClick={() => setPicked(new Set(pickable.slice(0, PICK).map((p) => p.discord_id)))}
            >
              選取前 {Math.min(PICK, pickable.length)} 位還沒邀請的
            </button>
          </div>

          <div className="table-panel">
            <table className="engage-table rtable">
              <thead>
                <tr>
                  <th style={{ width: 36 }} />
                  <th className="num" style={{ width: 64, whiteSpace: 'nowrap' }}>
                    名次
                  </th>
                  <th>成員</th>
                  {th('score', '互動分數')}
                  {th('messages', '發言')}
                  {th('active_days', '活躍天數')}
                  {th('events', '報名／到場')}
                  <th>這場活動</th>
                  <th style={{ width: 44 }} />
                </tr>
              </thead>
              <tbody>
                {people.length === 0 && (
                  <tr>
                    <td colSpan={9}>
                      <div className="empty-state small">{q ? '沒有符合的人' : '還沒有資料'}</div>
                    </td>
                  </tr>
                )}
                {people.map((p, i) => {
                  const group = inviteGroups.find((g) => g.id === p.invite)
                  return (
                    <tr key={p.discord_id}>
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`選取 ${p.name}`}
                          disabled={!project || !canPick(p)}
                          checked={canPick(p) && picked.has(p.discord_id)}
                          onChange={() => toggle(p.discord_id)}
                        />
                      </td>
                      <td className="num muted">{i + 1}</td>
                      <td>
                        <span className="who">
                          <Face name={p.name} url={p.avatar_url} />
                          <span>{p.name}</span>
                          {(p.role === 'member' || p.role === 'admin') && <span className="badge">{roleLabel[p.role]}</span>}
                        </span>
                      </td>
                      <td className="num">
                        <strong>{p.score.toLocaleString('zh-TW')}</strong>
                      </td>
                      <td className="num" data-label="發言">
                        {p.messages.toLocaleString('zh-TW')}
                      </td>
                      <td className="num" data-label="活躍天數">
                        {p.active_days}
                      </td>
                      <td className="num" data-label="報名／到場">
                        {p.events}／{p.checkins}
                      </td>
                      <td>
                        {isRegistered(p.reg) ? (
                          <span className={`tag ${p.reg === 'joined' ? 'pos' : 'warn'}`}>{regLabel[p.reg!]}</span>
                        ) : group ? (
                          <span className={`tag ${group.tone}`}>{group.id === 'todo' ? '在名單上' : group.label}</span>
                        ) : null}
                      </td>
                      <td>
                        <button
                          className="icon-btn"
                          title="不再統計這個人"
                          aria-label={`不再統計 ${p.name}`}
                          onClick={() => void exclude(p.discord_id, p.name, true)}
                        >
                          <EyeOff size={15} />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {project && chosen.length > 0 && (
            <div className="engage-pick">
              <span>已選 {chosen.length} 位</span>
              <button className="ghost small" onClick={() => setPicked(new Set())}>
                取消
              </button>
              <button disabled={saving} onClick={() => void add()}>
                <UserPlus size={15} /> 加入「{project.name}」邀請名單
              </button>
            </div>
          )}

          {project && (
            <Link className="link small-text" to={`/projects/${project.id}?tab=invite`}>
              看「{project.name}」的邀請名單
            </Link>
          )}
          <details className="howto">
            <summary>分數怎麼算？會留下哪些資料？</summary>
            <ul>
              <li>近 30 天每則發言 1 分，一天最多 30 分，避免某天聊很多就衝到最前面。</li>
              <li>近 180 天每報名成功一場活動 10 分，實際到場再加 10 分。</li>
              <li>只數所有人都看得到的頻道。機器人、限制級和非公開頻道不算；開始統計前就封存的討論串也不算。</li>
              <li>只存每個人每天幾則，不讀訊息內容，也不記在哪個頻道說的，30 天後自動刪除。每天晚上 8 點自動更新。</li>
              <li>有人不想被統計時，按他那一列最右邊的按鈕。</li>
            </ul>
            {data.excluded.length > 0 && (
              <div className="chips">
                <span className="muted">不統計：</span>
                {data.excluded.map((x) => (
                  <button key={x.discord_id} className="chip-btn" onClick={() => void exclude(x.discord_id, x.name, false)}>
                    {x.name}（恢復）
                  </button>
                ))}
              </div>
            )}
            {data.enabled !== false && (
              <button className="ghost danger small" onClick={() => void enable(false)}>
                停用統計並刪除次數
              </button>
            )}
          </details>
        </>
      )}
    </section>
  )
}
