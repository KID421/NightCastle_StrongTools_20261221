import { useEffect, useState, type CSSProperties, type PointerEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Volume2, VolumeX, X } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'
import { siteBase } from '../lib/registration'
import { siteLinks } from '../lib/siteLinks'
import { bootSound, isCardQuiet, setCardQuiet, switchSound } from '../lib/cardSound'
import { useUI } from '../lib/ui'
import BrandIcon from '../components/BrandIcon'
import { BahaIcon, CardFrame, MemberPlate } from '../components/CardArt'
import DecodeQr from '../components/DecodeQr'
import './card.css'

interface Channel {
  key: string
  label: string
  hint: string
  url: string
}

/** 圖示的品牌顏色 */
const tint: Record<string, string> = {
  discord: '#8f98ff',
  site: '#2ff3ff',
  youtube: '#ff5a5f',
  instagram: '#ff5fae',
  threads: '#ffffff',
  bahamut: '#26f0d0',
  facebook: '#4aa3ff',
}

/** Discord 排第一，接著是工具人官網，再來是其他社群；沒填網址的留著位置但不能按 */
function channelsFrom(links: Record<string, string>): Channel[] {
  const [discord, ...rest] = siteLinks
    .filter((l) => l.social)
    .map((l) => ({ key: l.key, label: l.label, hint: l.hint, url: links[l.key] ?? '' }))
  return [discord, { key: 'site', label: '工具人官網', hint: '夜城的活動、消息和作品', url: `${siteBase()}#/site` }, ...rest]
}

const Icon = ({ name }: { name: string }) => (name === 'bahamut' ? <BahaIcon /> : <BrandIcon name={name} />)

/** 直式照設計稿 853×1844，橫式用同一套素材延伸；要和 card.css 的 --bw、--bh 一致 */
const TALL = { w: 853, h: 1844, plate: 790 }
const WIDE = { w: 1600, h: 940, plate: 860 }

/** 夜城名片（只有管理員）：全螢幕，給現場的人掃 QR Code */
export default function Card() {
  const { profile } = useAuth()
  const { toast } = useUI()
  const navigate = useNavigate()
  const [channels, setChannels] = useState<Channel[] | null>(null)
  const [noDiscord, setNoDiscord] = useState(false)
  const [current, setCurrent] = useState(0)
  const [quiet, setQuiet] = useState(isCardQuiet)
  const [badAvatar, setBadAvatar] = useState(false)

  useEffect(() => {
    let alive = true
    void supabase
      .from('app_settings')
      .select('site_links')
      .maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return
        const links = (data as { site_links: Record<string, string> | null } | null)?.site_links ?? {}
        const list = channelsFrom(links)
        setChannels(list)
        setCurrent(list.findIndex((c) => c.url))
        setNoDiscord(!error && !links.discord)
        if (error) toast(`社群連結讀取失敗，請重新整理：${error.message}`, 'error')
      })
    return () => {
      alive = false
    }
  }, [toast])

  useEffect(() => {
    const timer = setTimeout(() => void bootSound(), 0)
    return () => clearTimeout(timer)
  }, [])

  // 給人掃描時螢幕不要自己變暗（瀏覽器不支援就算了）
  useEffect(() => {
    let lock: WakeLockSentinel | undefined
    let alive = true
    const keep = () => {
      if (document.hidden) return
      navigator.wakeLock?.request('screen').then(
        (l) => (alive ? (lock = l) : void l.release()),
        () => undefined,
      )
    }
    keep()
    document.addEventListener('visibilitychange', keep)
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', keep)
      void lock?.release()
    }
  }, [])

  const pick = (i: number) => {
    if (!channels?.[i].url || i === current) return
    setCurrent(i)
    void switchSound(i)
    if (channels[i].key === 'site')
      void supabase.rpc('site_is_open').then(({ data, error }) => {
        if (!error && data === false) toast('官網還沒對外開放，掃描的人只會看到登入頁', 'error')
      })
  }
  // 直接打開網址時沒有上一頁可以回
  const close = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/me', { replace: true }))

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
      const move = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
      if (!move || !channels) return
      // 跳過沒填網址的平台
      let next = current
      do next = (next + move + channels.length) % channels.length
      while (!channels[next].url)
      pick(next)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  /** 滑鼠移動時名片跟著微微傾斜；觸控不動，免得影響掃描 */
  const tilt = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return
    const box = e.currentTarget.getBoundingClientRect()
    e.currentTarget.style.setProperty('--ry', `${((e.clientX - box.left) / box.width - 0.5) * 7}deg`)
    e.currentTarget.style.setProperty('--rx', `${(0.5 - (e.clientY - box.top) / box.height) * 7}deg`)
  }
  const flat = (e: PointerEvent<HTMLElement>) => {
    e.currentTarget.style.removeProperty('--ry')
    e.currentTarget.style.removeProperty('--rx')
  }

  if (!profile) return null
  const channel = channels?.[current]
  const name = profile.display_name || '未命名'
  const title = profile.card_title || '管理員'

  return (
    <main className="nc-card-page">
      <div className="nc-stage" onPointerMove={tilt} onPointerLeave={flat}>
        <article className="nc-card" aria-label={`${name}的夜城名片`}>
          <div className="nc-city" aria-hidden />
          <CardFrame {...TALL} className="nc-frame tall" />
          <CardFrame {...WIDE} className="nc-frame wide" />

          <p className="nc-top">NIGHT CASTLE // MEMBER ID</p>
          <div className="nc-tools">
            <button
              type="button"
              aria-label={quiet ? '開啟音效' : '關閉音效'}
              title={quiet ? '開啟音效' : '關閉音效'}
              onClick={() => {
                setCardQuiet(!quiet)
                setQuiet(!quiet)
                if (quiet) void switchSound(current)
              }}
            >
              {quiet ? <VolumeX /> : <Volume2 />}
            </button>
            <button type="button" aria-label="關閉名片" title="關閉名片" onClick={close}>
              <X />
            </button>
          </div>

          <div className="nc-gate">
            <span className="nc-sign pink" aria-hidden>
              夜
            </span>
            <span className="nc-crest">
              <img src="./street/logo.png" alt="夜城 LOGO" />
            </span>
            <span className="nc-sign cyan" aria-hidden>
              城
            </span>
          </div>

          <div className="nc-who">
            <MemberPlate w={TALL.plate} className="nc-plate tall" />
            <MemberPlate w={WIDE.plate} className="nc-plate wide" />
            <div className="nc-avatar">
              {profile.avatar_url && !badAvatar ? (
                <img src={profile.avatar_url} alt="" onError={() => setBadAvatar(true)} />
              ) : (
                <span aria-hidden>{[...name][0]}</span>
              )}
            </div>
            <div className="nc-name">
              <h1 title={name} className={[...name].length > 7 ? 'long' : undefined}>
                {name}
              </h1>
              <p title={title} className={[...title].length > 10 ? 'long' : undefined}>
                {title}
              </p>
            </div>
          </div>

          <div className="nc-scan">
            {channel && <DecodeQr url={channel.url} label={`${channel.label}的 QR Code`} />}
          </div>
          <div className="nc-what" aria-live="polite">
            {channel && (
              <a key={channel.key} href={channel.url} target="_blank" rel="noreferrer noopener">
                <strong style={{ '--b': tint[channel.key] } as CSSProperties}>
                  <Icon name={channel.key} /> {channel.label}
                </strong>
                <small>{channel.hint}</small>
              </a>
            )}
          </div>

          <div className="nc-channels" role="group" aria-label="切換 QR Code">
            {channels?.map((c, i) => (
              <button
                key={c.key}
                type="button"
                aria-pressed={i === current}
                aria-label={c.label}
                title={c.url ? c.label : `${c.label}還沒填網址`}
                disabled={!c.url}
                style={{ '--b': tint[c.key] } as CSSProperties}
                onClick={() => pick(i)}
              >
                <Icon name={c.key} />
              </button>
            ))}
          </div>
        </article>
      </div>
      {noDiscord && (
        <p className="nc-note">
          還沒有 Discord 邀請連結，請到<Link to="/settings">通知設定</Link>的「公開官網」填寫。
        </p>
      )}
    </main>
  )
}
