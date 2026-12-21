import { useEffect, useState } from 'react'
import { supabase, type Profile, type Role } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'

const roleLabel: Record<Role, string> = { pending: '待審核', member: '夥伴', admin: '管理員' }

export default function Members() {
  const { profile: me } = useAuth()
  const [rows, setRows] = useState<Profile[]>([])
  const [error, setError] = useState<string | null>(null)

  const load = async () => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: true })
    if (error) setError(error.message)
    else setRows(data as Profile[])
  }

  useEffect(() => {
    load()
  }, [])

  const setRole = async (id: string, role: Role) => {
    const { error } = await supabase.from('profiles').update({ role }).eq('id', id)
    if (error) setError(error.message)
    else load()
  }

  const pending = rows.filter((p) => p.role === 'pending').length

  return (
    <section>
      <div className="page-head">
        <h1>成員管理</h1>
        <span className="muted">
          共 {rows.length} 人{pending > 0 && <span className="badge pending"> {pending} 人待審核</span>}
        </span>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="table-panel">
        <table className="members">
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
            {rows.map((p) => (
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
                      <option key={r} value={r}>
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
