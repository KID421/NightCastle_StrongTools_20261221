import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Copy, ExternalLink, Flag, RefreshCw, TriangleAlert, Undo2, XCircle } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { callDiscordSync } from '../lib/discordSync'
import { formatDateTime } from '../lib/date'
import { useUI } from '../lib/ui'
import { Face } from '../components/InviteRows'

type Status = 'open' | 'action' | 'ok'
interface Newcomer {
  discord_id: string
  name: string
  username: string
  avatar_url: string | null
  created_on: string
  joined_at: string
  reasons: { k: string; n?: number }[]
  status: Status
  reviewer: string | null
  reviewed_at: string | null
}
interface List {
  enabled: boolean | null
  sync_enabled: boolean | null
  state: { run_at: string | null; checked: number; error: string | null } | null
  people: Newcomer[]
}

const tabs: { id: Status; label: string; empty: string }[] = [
  { id: 'open', label: '待確認', empty: '沒有需要確認的新成員' },
  { id: 'action', label: '要處理', empty: '沒有標記要處理的人' },
  { id: 'ok', label: '沒問題', empty: '還沒有標記沒問題的人' },
]

const reasonText = ({ k, n = 0 }: { k: string; n?: number }) =>
  ({
    young: n < 1 ? '帳號建立當天就加入' : `加入時帳號才建立 ${n} 天`,
    noavatar: '沒有頭像',
    burst: `10 分鐘內 ${n} 人一起加入`,
    similar: `和另外 ${n} 位新成員名字很像`,
    norole: `加入 ${n} 天還沒領身分組`,
  })[k] ?? k

const needSql = (e: { code?: string; message: string }) =>
  e.code === 'PGRST202' ? '請先在 Supabase 執行 0095_newcomers 的 SQL。' : e.message

const day = (iso: string) => new Date(iso).toLocaleDateString('zh-TW', { year: 'numeric', month: 'numeric', day: 'numeric' })

/** 可疑新成員名單（0095）。只有管理員看得到；只列線索，踢人仍在 Discord 裡做 */
export default function Newcomers() {
  const { toast, confirm } = useUI()
  const [data, setData] = useState<List | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<Status>('open')
  const [checking, setChecking] = useState(false)
  const [saving, setSaving] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('newcomers_list')
    if (error) return setError(needSql(error))
    setError('')
    setData(data as List)
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const check = async () => {
    setChecking(true)
    try {
      const r = await callDiscordSync<{ newcomers?: { found: number; added: number } }>('newcomers')
      if (!r.newcomers) throw new Error('請重新部署 discord-sync Edge Function，才能檢查新成員')
      toast(r.newcomers.added ? `檢查完成，名單多了 ${r.newcomers.added} 位` : '檢查完成，沒有新增的人')
    } catch (e) {
      toast((e as Error).message, 'error')
    }
    await load()
    setChecking(false)
  }

  const mark = async (p: Newcomer, status: Status) => {
    setSaving(p.discord_id)
    const { error } = await supabase.rpc('newcomer_mark', { p_discord: p.discord_id, p_status: status })
    if (error) toast(needSql(error), 'error')
    else toast(`「${p.name}」已移到「${tabs.find((t) => t.id === status)!.label}」`)
    await load()
    setSaving(null)
  }

  const copyId = (p: Newcomer) =>
    navigator.clipboard.writeText(p.discord_id).then(
      () => toast('已複製 Discord ID'),
      () => toast('複製失敗，請手動複製：' + p.discord_id, 'error'),
    )

  const enable = async (on: boolean) => {
    if (
      !on &&
      !(await confirm({
        title: '停用新成員檢查？',
        body: '會刪除整份名單和標記，並停止每天的檢查。',
        danger: true,
        okLabel: '停用並刪除',
      }))
    )
      return
    const { error } = await supabase.rpc('newcomers_enable', { p_enabled: on })
    if (error) return toast(needSql(error), 'error')
    toast(on ? '已開啟，按「立即檢查」開始' : '已停用並刪除名單')
    void load()
  }

  const st = data?.state
  const people = (data?.people ?? []).filter((p) => p.status === tab)

  return (
    <section className="engage">
      <div className="page-head">
        <div>
          <h1>可疑新成員</h1>
          <p className="muted page-sub">最近 30 天加入、值得看一下的人。只有管理員看得到。</p>
        </div>
        {data?.enabled !== false && (
          <button className="ghost" disabled={!data || checking} onClick={() => void check()}>
            <RefreshCw size={15} className={checking ? 'spin' : ''} /> {checking ? '檢查中…' : '立即檢查'}
          </button>
        )}
      </div>

      {error && <div className="empty-state">{error}</div>}
      {!data && !error && <div className="skeleton" style={{ height: 320 }} />}

      {data && !error && (
        <>
          {data.enabled === false ? (
            <p className="warn-text small-text dc-status">
              <TriangleAlert size={15} /> 新成員檢查已停用。
              <button className="link-button" onClick={() => void enable(true)}>
                開啟檢查
              </button>
            </p>
          ) : (
            <>
              {st?.error ? (
                <p className="error small-text dc-status">
                  <XCircle size={15} /> {st.error}
                </p>
              ) : !st?.run_at ? (
                <p className="warn-text small-text dc-status">
                  <TriangleAlert size={15} /> 還沒檢查過，按「立即檢查」開始。
                </p>
              ) : (
                <p className="muted small-text dc-status">
                  {formatDateTime(st.run_at)} 檢查，看了最近 30 天加入的 {st.checked.toLocaleString('zh-TW')} 位成員
                </p>
              )}
              {data.sync_enabled === false && (
                <p className="warn-text small-text dc-status">
                  <TriangleAlert size={15} />
                  <span>
                    Discord 同步沒有打開，不會每天自動檢查。到{' '}
                    <Link className="link" to="/settings">
                      通知設定
                    </Link>{' '}
                    打開。
                  </span>
                </p>
              )}
            </>
          )}

          <div className="seg newcomer-tabs">
            {tabs.map((t) => (
              <button key={t.id} className={tab === t.id ? 'on' : ''} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
                {t.label} {data.people.filter((p) => p.status === t.id).length}
              </button>
            ))}
          </div>

          {people.length === 0 ? (
            <div className="empty-state">{tabs.find((t) => t.id === tab)!.empty}</div>
          ) : (
            <ul className="newcomers">
              {people.map((p) => (
                <li key={p.discord_id} className="panel">
                  <Face name={p.name} url={p.avatar_url} size={40} />
                  <div className="newcomer-text">
                    <strong>{p.name}</strong>
                    <small className="muted">
                      @{p.username}．{formatDateTime(p.joined_at)} 加入．帳號建立於 {day(p.created_on)}
                    </small>
                    <div className="chips">
                      {p.reasons.map((r) => (
                        <span key={r.k} className="tag warn">
                          {reasonText(r)}
                        </span>
                      ))}
                    </div>
                    {p.status !== 'open' && p.reviewed_at && (
                      <small className="muted">
                        {p.reviewer ?? '管理員'} 在 {formatDateTime(p.reviewed_at)} 標記
                      </small>
                    )}
                  </div>
                  <div className="newcomer-acts">
                    <a
                      className="icon-btn"
                      href={`https://discord.com/users/${p.discord_id}`}
                      target="_blank"
                      rel="noreferrer noopener"
                      title="在 Discord 看這個人"
                      aria-label={`在 Discord 看 ${p.name}`}
                    >
                      <ExternalLink size={15} />
                    </a>
                    <button className="icon-btn" title="複製 Discord ID" aria-label={`複製 ${p.name} 的 Discord ID`} onClick={() => void copyId(p)}>
                      <Copy size={15} />
                    </button>
                    {p.status === 'open' ? (
                      <>
                        <button className="ghost small" disabled={saving !== null} onClick={() => void mark(p, 'ok')}>
                          <Check size={14} /> 沒問題
                        </button>
                        <button className="ghost danger small" disabled={saving !== null} onClick={() => void mark(p, 'action')}>
                          <Flag size={14} /> 要處理
                        </button>
                      </>
                    ) : (
                      <button className="ghost small" disabled={saving !== null} onClick={() => void mark(p, 'open')}>
                        <Undo2 size={14} /> 改回待確認
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <details className="howto">
            <summary>怎麼挑出來的？要怎麼處理？</summary>
            <ul>
              <li>符合兩項以上線索才會列出；加入時帳號建立不到 7 天的，單獨一項就列出。</li>
              <li>線索有五種：加入時帳號建立不到 30 天、沒有頭像、10 分鐘內至少 5 人一起加入、名字和其他新成員很像、加入滿 3 天還沒領身分組。</li>
              <li>這些線索不能證明對方是 AI 或機器人，真人也可能符合，請看過再決定。</li>
              <li>要踢人或封鎖，請在 Discord 裡操作。對方離開後，下次檢查會從名單移除。</li>
              <li>每天晚上 8 點自動檢查，有新的人會通知管理員。當下的洗版要靠 Discord 的 AutoMod 擋。</li>
              <li>不看發言，也不保存完整成員名單。加入滿 30 天後自動刪除，標記「要處理」的保留到 90 天。</li>
            </ul>
            {data.enabled !== false && (
              <button className="ghost danger small" onClick={() => void enable(false)}>
                停用檢查並刪除名單
              </button>
            )}
          </details>
        </>
      )}
    </section>
  )
}
