import { useEffect, useState } from 'react'
import { supabase, type Profile, type Role } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'

const roleLabel: Record<Role, string> = { pending: '待審核', guest: '一般成員', member: '夥伴', admin: '管理員' }
const roleHint: Record<Role, string> = {
  pending: '還不能使用',
  guest: '看最新消息、填問卷、投票',
  member: '使用所有內部工具',
  admin: '另外可管理成員與設定',
}
type RoleFilter = Role | 'all'

export default function Members() {
  const { profile: me } = useAuth()
  const [rows, setRows] = useState<Profile[]>([])
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<RoleFilter>('all')
  const [defaultRole, setDefaultRole] = useState<'pending' | 'guest' | null>(null)

  const load = async () => {
    const { data, error } = await supabase.from('profiles').select('*').order('created_at', { ascending: true })
    if (error) setError(error.message)
    else setRows(data as Profile[])
  }

  useEffect(() => {
    load()
    supabase
      .from('app_settings')
      .select('default_role')
      .maybeSingle()
      .then(({ data }) =>
        setDefaultRole((data as { default_role: 'pending' | 'guest' } | null)?.default_role ?? 'pending'),
      )
  }, [])

  const saveDefault = async (v: 'pending' | 'guest') => {
    setDefaultRole(v)
    const { error } = await supabase
      .from('app_settings')
      .update({ default_role: v, updated_at: new Date().toISOString() })
      .eq('id', true)
    if (error) setError(`${error.message}（請先執行 0023、0024 的 SQL）`)
  }

  const approveAll = async () => {
    const ids = rows.filter((p) => p.role === 'pending').map((p) => p.id)
    if (!ids.length) return
    const { error } = await supabase.from('profiles').update({ role: 'guest' }).in('id', ids)
    if (error) setError(error.message)
    else load()
  }

  const setRole = async (id: string, role: Role) => {
    const { error } = await supabase.from('profiles').update({ role }).eq('id', id)
    if (error) setError(error.message)
    else load()
  }

  const pending = rows.filter((p) => p.role === 'pending').length
  const count = (r: Role) => rows.filter((p) => p.role === r).length
  const shown = filter === 'all' ? rows : rows.filter((p) => p.role === filter)

  return (
    <section>
      <div className="page-head">
        <h1>成員管理</h1>
        <span className="muted">
          共 {rows.length} 人{pending > 0 && <span className="badge pending"> {pending} 人待審核</span>}
        </span>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="panel settings-block members-policy">
        <div className="settings-row">
          <div className="settings-text">
            <strong>新登入的人自動成為一般成員</strong>
            <small className="muted">
              開啟後，用 Discord
              登入的人不用等審核，就能看最新消息、填問卷和投票。要使用內部工具，仍需管理員改成「夥伴」。
            </small>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              disabled={defaultRole === null}
              checked={defaultRole === 'guest'}
              onChange={(e) => saveDefault(e.target.checked ? 'guest' : 'pending')}
            />
            <span />
          </label>
        </div>
        {pending > 0 && (
          <div className="row-left">
            <button className="ghost small" onClick={approveAll}>
              把 {pending} 位待審核的人都設為一般成員
            </button>
          </div>
        )}
      </div>
      <div className="seg members-filter">
        {(['all', 'pending', 'guest', 'member', 'admin'] as RoleFilter[]).map((r) => (
          <button key={r} className={filter === r ? 'on' : ''} onClick={() => setFilter(r)}>
            {r === 'all' ? `全部 ${rows.length}` : `${roleLabel[r]} ${count(r)}`}
          </button>
        ))}
      </div>
      <div className="table-panel">
        <table className="members rtable">
          <colgroup>
            <col />
            <col style={{ width: '180px' }} />
            <col style={{ width: '140px' }} />
          </colgroup>
          <thead>
            <tr>
              <th>成員</th>
              <th>角色</th>
              <th>加入時間</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => (
              <tr key={p.id} className={p.role === 'pending' ? 'row-pending' : ''}>
                <td>
                  <div className="who">
                    {p.avatar_url ? (
                      <img src={p.avatar_url} alt="" />
                    ) : (
                      <span className="avatar-fallback">{(p.display_name ?? '?').slice(0, 1)}</span>
                    )}
                    <span>{p.display_name ?? '未命名'}</span>
                    {p.id === me?.id && <span className="badge">你</span>}
                  </div>
                </td>
                <td>
                  <select
                    className={`role-select role-${p.role}`}
                    value={p.role}
                    disabled={p.id === me?.id}
                    title={p.id === me?.id ? '不能修改自己的角色' : undefined}
                    onChange={(e) => setRole(p.id, e.target.value as Role)}
                  >
                    {(Object.keys(roleLabel) as Role[]).map((r) => (
                      <option key={r} value={r} title={roleHint[r]}>
                        {roleLabel[r]}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="muted">{new Date(p.created_at).toLocaleDateString('zh-TW')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
