import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, Copy, Link2, Search, Share2 } from 'lucide-react'
import { supabase, type Project } from '../../lib/supabase'
import { findPeople, knownPeople, rank, type DcPerson } from '../../lib/dcMatch'
import { eventUrl, ticketUrl } from '../../lib/registration'
import { useMembers } from '../../lib/members'
import { useUI } from '../../lib/ui'
import { formatDateTime } from '../../lib/date'
import Drawer from '../../components/Drawer'
import { Face } from '../../components/InviteRows'

interface LinkResult {
  registered: boolean
  token: string
  slug?: string
  expires_at?: string
  full?: boolean
  waitlist?: boolean
}

const SHOWN = 12

/** 夥伴選一位夜城成員，產生對方本人的報名連結（0100），再用 LINE 等方式傳給對方 */
export default function RegLinkDrawer({ project, onClose }: { project: Project; onClose: () => void }) {
  const { toast } = useUI()
  const members = useMembers(true)
  /** 沒有 Discord 的人：只填名字（0101） */
  const [guest, setGuest] = useState(false)
  const [word, setWord] = useState('')
  const [people, setPeople] = useState<DcPerson[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [pick, setPick] = useState<DcPerson | null>(null)
  const [result, setResult] = useState<LinkResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // 換了人或重新搜尋後，較晚回來的舊結果不能蓋上去，免得把別人的連結傳出去
  const turn = useRef(0)
  useEffect(
    () => () => {
      turn.current = -1
    },
    [],
  )

  const reset = () => {
    setPick(null)
    setResult(null)
    setError('')
    setBusy(false)
    return ++turn.current
  }

  const search = async (e: FormEvent) => {
    e.preventDefault()
    const q = word.trim()
    if (!q) return
    const mine = reset()
    setPeople(null)
    setSearching(true)
    try {
      const known = await knownPeople(members)
      await findPeople(
        [q],
        members,
        (found) => mine === turn.current && setPeople(rank(q, [...(found.get(q) ?? []), ...known]).map((o) => o.person)),
        () => mine !== turn.current,
      )
    } catch (err) {
      if (mine === turn.current) setError((err as Error).message)
    }
    if (mine === turn.current) setSearching(false)
  }

  const makeGuest = async (e: FormEvent) => {
    e.preventDefault()
    const name = word.trim()
    if (!name) return
    const mine = reset()
    setBusy(true)
    const { data, error } = await supabase.rpc('staff_guest_link', { p_project: project.id, p_name: name })
    if (mine !== turn.current) return
    setBusy(false)
    if (error) return setError(error.code === 'PGRST202' ? '請先在 Supabase 執行 0101_guest_reg 的 SQL。' : error.message)
    setPick({ id: '', name, username: null, global_name: null, avatar_url: null })
    setResult(data as LinkResult)
  }
  const switchTo = (to: boolean) => {
    if (to === guest) return
    reset()
    setPeople(null)
    setSearching(false)
    setWord('')
    setGuest(to)
  }

  const choose = async (p: DcPerson) => {
    const mine = reset()
    setPick(p)
    setBusy(true)
    const { data, error } = await supabase.rpc('staff_reg_link', { p_project: project.id, p_discord: p.id, p_name: p.name })
    if (mine !== turn.current) return
    setBusy(false)
    if (error) return setError(error.code === 'PGRST202' ? '請先在 Supabase 執行 0100_staff_reg_link 的 SQL。' : error.message)
    setResult(data as LinkResult)
  }

  const url = result ? (result.registered ? ticketUrl(result.token) : `${eventUrl(result.slug!)}?k=${result.token}`) : ''
  const message =
    result && pick
      ? result.registered
        ? `${pick.name} 你好，這是你在「${project.name}」的票券，打開就能看票和點餐，不用登入。請不要傳給別人：\n${url}`
        : `${pick.name} 你好，這是你報名「${project.name}」的專用連結，打開就能填資料，不用登入。${formatDateTime(result.expires_at!)} 前有效，請不要傳給別人：\n${url}`
      : ''
  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast(done)
    } catch {
      toast('無法自動複製，請長按連結複製', 'error')
    }
  }
  const share = async () => {
    try {
      await navigator.share({ text: message })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast('無法打開分享選單，請改用複製', 'error')
    }
  }

  return (
    <Drawer title="幫成員產生報名連結" onClose={onClose}>
      <div className="reg-link">
        <p className="muted small-text">給手機上不能用 Discord，或沒有 Discord 的人。把連結用 LINE 等方式傳給對方，打開就能報名，不用登入。</p>
        <div className="seg" role="group" aria-label="對方有沒有 Discord">
          <button type="button" className={guest ? '' : 'on'} aria-pressed={!guest} onClick={() => switchTo(false)}>
            夜城成員
          </button>
          <button type="button" className={guest ? 'on' : ''} aria-pressed={guest} onClick={() => switchTo(true)}>
            沒有 DC
          </button>
        </div>
        <form key={String(guest)} className="row-left" onSubmit={(e) => void (guest ? makeGuest(e) : search(e))}>
          <input
            autoFocus
            aria-label={guest ? '對方的名字' : '成員的 Discord 名稱'}
            placeholder={guest ? '對方的名字或暱稱' : '夜城暱稱或 Discord 名稱的開頭'}
            maxLength={50}
            value={word}
            onChange={(e) => setWord(e.target.value)}
          />
          <button disabled={searching || busy || !word.trim()}>
            {guest ? <Link2 size={15} /> : <Search size={15} />} {guest ? '產生連結' : searching ? '找人中…' : '找人'}
          </button>
        </form>

        {people &&
          (people.length ? (
            <div className="match-options" role="group" aria-label="選擇成員">
              {people.slice(0, SHOWN).map((p) => (
                <button key={p.id} type="button" className={`match-option ${pick?.id === p.id ? 'on' : ''}`} aria-pressed={pick?.id === p.id} onClick={() => void choose(p)}>
                  <Face name={p.name} url={p.avatar_url} size={24} />
                  <span>{p.name}</span>
                  {p.username && <small className="muted">@{p.username}</small>}
                  {pick?.id === p.id && <Check size={13} />}
                </button>
              ))}
              {people.length > SHOWN && <small className="muted">還有 {people.length - SHOWN} 位，請輸入更完整的名字</small>}
            </div>
          ) : (
            <p className="muted small-text">找不到這個名字，請改用對方在夜城的暱稱或 Discord 名稱的開頭。</p>
          ))}

        {busy && <p className="muted small-text">正在產生連結…</p>}
        {error && <p className="error small-text">{error}</p>}

        {result && pick && (
          <div className="panel reg-link-result">
            <strong>{result.registered ? `${pick.name} 已經報名了，這是對方的票券連結` : `${pick.name} 的報名連結`}</strong>
            {!result.registered && result.full && (
              <p className="warn-text small-text">
                {result.waitlist ? '名額已滿，對方用這個連結只能加入候補。' : '名額已滿，而且沒有開放候補，對方現在打開連結也不能報名。'}
              </p>
            )}
            <code className="reg-link-url">{url}</code>
            <div className="row-left wrap">
              {typeof navigator.share === 'function' && (
                <button type="button" onClick={() => void share()}>
                  <Share2 size={15} /> 分享
                </button>
              )}
              <button type="button" className={typeof navigator.share === 'function' ? 'ghost' : ''} onClick={() => void copy(message, '已複製訊息和連結')}>
                <Copy size={15} /> 複製訊息和連結
              </button>
              <button type="button" className="ghost" onClick={() => void copy(url, '已複製連結')}>
                <Link2 size={15} /> 只複製連結
              </button>
            </div>
            <small className="muted">
              {result.registered
                ? '拿到連結的人可以看票和改點餐，請只傳給本人。'
                : guest
                  ? `只能報名這一場、一個人，${formatDateTime(result.expires_at!)} 前有效，報名成功就失效。再按一次會產生另一個連結，請一個人給一個。`
                  : `只能用 ${pick.name} 的名義報名這一場，${formatDateTime(result.expires_at!)} 前有效，報名成功就失效。請確認選對人，並只傳給本人。`}
            </small>
          </div>
        )}
      </div>
    </Drawer>
  )
}
