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

  return (
    <section>
      <h1>成員管理</h1>
      {error && <p className="error">{error}</p>}
      <table>
        <thead>
          <tr>
            <th>成員</th>
            <th>角色</th>
            <th>加入時間</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => (
            <tr key={p.id}>
              <td className="who">
                {p.avatar_url && <img src={p.avatar_url} alt="" />}
                {p.display_name ?? '未命名'}
              </td>
              <td>
                <select
                  value={p.role}
                  disabled={p.id === me?.id}
                  onChange={(e) => setRole(p.id, e.target.value as Role)}
                >
                  {(Object.keys(roleLabel) as Role[]).map((r) => (
                    <option key={r} value={r}>
                      {roleLabel[r]}
                    </option>
                  ))}
                </select>
              </td>
              <td>{new Date(p.created_at).toLocaleDateString('zh-TW')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
