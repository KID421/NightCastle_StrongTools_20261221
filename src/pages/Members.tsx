import { useCallback, useEffect, useState } from 'react'
import { Coins, ImageOff, RotateCcw } from 'lucide-react'
import { supabase, type Profile, type Role } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'
import { roleLabel } from '../lib/members'
import { coinText } from '../lib/coins'
import { useUI } from '../lib/ui'
import { useRealtime } from '../lib/realtime'
import CoinDialog from '../components/CoinDialog'
import CoinDefaults from '../components/CoinDefaults'

const roleHint: Record<Role, string> = {
  pending: '還不能使用',
  guest: '報名活動、看自己的票券',
  member: '使用所有內部工具',
  admin: '另外可管理成員與設定',
}
type RoleFilter = Role | 'all'

export default function Members() {
  const { profile: me } = useAuth()
  const { confirm, toast } = useUI()
  const [rows, setRows] = useState<Profile[]>([])
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<RoleFilter>('all')
  const [defaultRole, setDefaultRole] = useState<'pending' | 'guest' | null>(null)

  // 一般成員能不能用報名以外的功能；null＝讀取中或還沒執行 0066
  const [guestOpen, setGuestOpen] = useState<boolean | null>(null)

  // 夜幣餘額；null＝還沒執行 0028，不顯示夜幣欄位
  const [coins, setCoins] = useState<Map<string, number> | null>(null)
  const [coinFor, setCoinFor] = useState<Profile | null>(null)

  const loadCoins = useCallback(async () => {
    const { data, error } = await supabase.from('coin_wallets').select('user_id, balance')
    if (!error) setCoins(new Map((data as { user_id: string; balance: number }[]).map((w) => [w.user_id, w.balance])))
  }, [])
  useEffect(() => {
    void loadCoins()
  }, [loadCoins])
  useRealtime('coin_wallets', loadCoins)

  const load = async () => {
    const { data, error } = await supabase.from('profiles').select('*').order('created_at', { ascending: true })
    if (error) setError(error.message)
    else setRows(data as Profile[])
  }

  useEffect(() => {
    load()
    void loadGuestOpen()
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

  const loadGuestOpen = async () => {
    const { data } = await supabase.from('app_settings').select('guest_features').maybeSingle()
    setGuestOpen((data as { guest_features: boolean } | null)?.guest_features ?? null)
  }
  const saveGuestOpen = async (v: boolean) => {
    setGuestOpen(v)
    const { error } = await supabase
      .from('app_settings')
      .update({ guest_features: v, updated_at: new Date().toISOString() })
      .eq('id', true)
    if (!error) return
    setError(error.message)
    void loadGuestOpen()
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

  /** 頭像換成預設圖，或恢復成 Discord 頭像（0096） */
  const setAvatarHidden = async (p: Profile, hide: boolean) => {
    const name = p.display_name ?? '未命名'
    const ok = await confirm(
      hide
        ? {
            title: `把「${name}」的頭像換成預設圖？`,
            body: '網站上會改成顯示名字的第一個字。對方重新登入或換 Discord 頭像都不會變回來，要由管理員恢復。',
            okLabel: '換成預設圖',
            danger: true,
          }
        : {
            title: `恢復「${name}」的 Discord 頭像？`,
            body: '請先確認對方已經換掉有問題的圖。對方下次開啟網站後，就會顯示他目前的 Discord 頭像。',
            okLabel: '恢復',
          },
    )
    if (!ok) return
    const { error } = await supabase.from('profiles').update({ avatar_hidden: hide }).eq('id', p.id)
    if (error) return toast(error.message, 'error')
    toast(hide ? `已把 ${name} 的頭像換成預設圖` : `已恢復，${name} 下次開啟網站後會顯示 Discord 頭像`)
    void load()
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
              登入的人不用等審核，直接成為一般成員。要使用內部工具，仍需管理員改成「夥伴」。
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
        <div className="settings-row">
          <div className="settings-text">
            <strong>對一般成員開放其他功能</strong>
            <small className="muted">
              關閉時，一般成員登入後只能報名活動、看自己的報名和票券。開啟後，還能用最新消息、工具人
              AI、投票、問卷、作品牆、夜城街道和夜幣。對方重新整理後生效，夥伴和管理員不受影響。
              {guestOpen === null && '（這個開關要先執行 0066 的 SQL）'}
            </small>
          </div>
          <label className="switch">
            <input
              type="checkbox"
              aria-label="對一般成員開放其他功能"
              disabled={guestOpen === null}
              checked={guestOpen === true}
              onChange={(e) => saveGuestOpen(e.target.checked)}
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
      {coins && <CoinDefaults onSaved={loadCoins} />}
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
            {coins && <col style={{ width: '130px' }} />}
            <col style={{ width: '140px' }} />
          </colgroup>
          <thead>
            <tr>
              <th>成員</th>
              <th>角色</th>
              {coins && <th>夜幣</th>}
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
                    {/* 沒有這個欄位＝還沒執行 0096 */}
                    {p.avatar_hidden !== undefined && (p.avatar_hidden || p.avatar_url) && (
                      <button
                        className="icon-btn avatar-toggle"
                        title={p.avatar_hidden ? '恢復 Discord 頭像' : '頭像換成預設圖（例如盜圖檢舉）'}
                        aria-label={`${p.avatar_hidden ? '恢復' : '換掉'} ${p.display_name ?? '成員'} 的頭像`}
                        onClick={() => void setAvatarHidden(p, !p.avatar_hidden)}
                      >
                        {p.avatar_hidden ? <RotateCcw size={15} /> : <ImageOff size={15} />}
                      </button>
                    )}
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
                {coins && (
                  <td className="coin-cell">
                    {p.role !== 'pending' && (
                      <button
                        className="ghost small"
                        title="發放、扣除或查看明細"
                        aria-label={`調整 ${p.display_name ?? '成員'} 的夜幣`}
                        onClick={() => setCoinFor(p)}
                      >
                        <Coins size={14} /> {coinText(coins.get(p.id) ?? 0)}
                      </button>
                    )}
                  </td>
                )}
                <td className="muted joined-cell">{new Date(p.created_at).toLocaleDateString('zh-TW')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {coinFor && coins && (
        <CoinDialog
          member={coinFor}
          balance={coins.get(coinFor.id) ?? 0}
          onChanged={(b) => setCoins((m) => new Map(m).set(coinFor.id, b))}
          onClose={() => setCoinFor(null)}
        />
      )}
    </section>
  )
}
