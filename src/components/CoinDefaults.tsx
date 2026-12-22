import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useUI } from '../lib/ui'

interface Defaults {
  coin_admin: number
  coin_member: number
  coin_guest: number
}
const fields: [keyof Defaults, string][] = [
  ['coin_admin', '管理員'],
  ['coin_member', '夥伴'],
  ['coin_guest', '一般成員'],
]

/** 各身份的預設夜幣（管理員可改） */
export default function CoinDefaults({ onSaved }: { onSaved: () => void }) {
  const { toast } = useUI()
  const [saved, setSaved] = useState<Defaults | null>(null)
  const [v, setV] = useState<Defaults | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    supabase
      .from('app_settings')
      .select('coin_admin, coin_member, coin_guest')
      .maybeSingle()
      .then(({ data }) => {
        setSaved(data as Defaults | null)
        setV(data as Defaults | null)
      })
  }, [])

  if (!v || !saved) return null
  const dirty = fields.some(([k]) => v[k] !== saved[k])

  const save = async () => {
    setSaving(true)
    const { error } = await supabase.rpc('coin_set_defaults', {
      p_admin: v.coin_admin,
      p_member: v.coin_member,
      p_guest: v.coin_guest,
    })
    setSaving(false)
    if (error) return toast(error.message, 'error')
    setSaved(v)
    toast('已更新預設夜幣')
    onSaved()
  }

  return (
    <div className="panel settings-block members-policy">
      <div className="settings-text">
        <strong>各身份的預設夜幣</strong>
        <small className="muted">
          開通或升級身份時自動發放。調高後，現有成員會立刻補到差額，發出後不會自動收回；調低只影響之後加入的人。
        </small>
      </div>
      <div className="coin-defaults">
        {fields.map(([k, label]) => (
          <label key={k}>
            <span className="muted">{label}</span>
            <input
              inputMode="numeric"
              value={v[k]}
              onChange={(e) =>
                setV({ ...v, [k]: Math.min(1_000_000, Number(e.target.value.replace(/\D/g, '').slice(0, 7))) })
              }
            />
          </label>
        ))}
        <button onClick={save} disabled={!dirty || saving}>
          {saving ? '儲存中…' : '儲存'}
        </button>
      </div>
    </div>
  )
}
