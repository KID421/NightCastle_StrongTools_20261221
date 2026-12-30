import { useEffect, useState, type CSSProperties, type PointerEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Volume2, VolumeX, X } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider'
import { supabase } from '../lib/supabase'
import { siteBase } from '../lib/registration'
import { siteLinks } from '../lib/siteLinks'
import { bootSound, isCardQuiet, setCardQuiet, switchSound } from '../lib/cardSound'
import { useUI } from '../lib/ui'
import Avatar from '../components/Avatar'
import BrandIcon from '../components/BrandIcon'
import DecodeQr from '../components/DecodeQr'
import './card.css'

interface Channel {
  key: string
  label: string
  hint: string
  url: string
}

/** 每個平台的霓虹燈顏色 */
const neon: Record<string, string> = {
  discord: '#8f98ff',
  site: '#5fe9ff',
  youtube: '#ff5d5d',
  instagram: '#ff6cb4',
  threads: '#f1efff',
  bahamut: '#3fd9c4',
  facebook: '#5aa2ff',
}

/** Discord 排第一，接著是工具人官網，再來是其他社群；沒填網址的不顯示 */
function channelsFrom(links: Record<string, string>): Channel[] {
  const list = siteLinks
    .filter((l) => l.social && links[l.key])
    .map((l) => ({ key: l.key, label: l.label, hint: l.hint, url: links[l.key] }))
  const site = { key: 'site', label: '工具人官網', hint: '夜城的活動、消息和作品', url: `${siteBase()}#/site` }
  const at = list[0]?.key === 'discord' ? 1 : 0
  return [...list.slice(0, at), site, ...list.slice(at)]
}

/** 夜城名片（只有管理員）：全螢幕，給現場的人掃 QR Code */
export default function Card() {
  const { profile } = useAuth()
  const { toast } = useUI()
  const navigate = useNavigate()
  const [channels, setChannels] = useState<Channel[] | null>(null)
  const [noDiscord, setNoDiscord] = useState(false)
  const [current, setCurrent] = useState(0)
  const [quiet, setQuiet] = useState(isCardQuiet)

  useEffect(() => {
    let alive = true
    void supabase
      .from('app_settings')
      .select('site_links')
      .maybeSingle()
      .then(({ data, error }) => {
        if (!alive) return
        const links = (data as { site_links: Record<string, string> | null } | null)?.site_links ?? {}
        setChannels(channelsFrom(links))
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
    if (!channels || i === current) return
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
      if (move && channels) pick((current + move + channels.length) % channels.length)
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
  const name = profile.display_name ?? '未命名'

  return (
    <main className="nc-card-page" style={{ '--c': neon[channel?.key ?? 'discord'] } as CSSProperties}>
      <div className="nc-wall" aria-hidden />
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
          {quiet ? <VolumeX size={20} /> : <Volume2 size={20} />}
        </button>
        <button type="button" aria-label="關閉名片" title="關閉名片" onClick={close}>
          <X size={20} />
        </button>
      </div>

      <div className="nc-stage" onPointerMove={tilt} onPointerLeave={flat}>
        <article className="nc-card" aria-label={`${name}的夜城名片`}>
          <div className="nc-face">
            <div className="nc-gate">
              <span className="nc-sign pink" aria-hidden>
                夜
              </span>
              <img src="./street/logo.png" alt="夜城 LOGO" />
              <span className="nc-sign cyan" aria-hidden>
                城
              </span>
            </div>
            <div className="nc-who">
              <Avatar profile={profile} size={64} />
              <div>
                <h1 className={name.length > 8 ? 'long' : undefined}>{name}</h1>
                <p>{profile.card_title || '管理員'}</p>
              </div>
            </div>
            <div className="nc-scan">
              <div className="nc-qr-box">
                {channel && <DecodeQr url={channel.url} label={`${channel.label}的 QR Code`} />}
              </div>
              <div className="nc-what" aria-live="polite">
                {channel && (
                  <span key={channel.key}>
                    <strong>
                      <BrandIcon name={channel.key} size={18} /> {channel.label}
                    </strong>
                    <small>{channel.hint}</small>
                  </span>
                )}
              </div>
            </div>
          </div>
        </article>
      </div>

      <div className="nc-channels" role="group" aria-label="切換 QR Code">
        {channels?.map((c, i) => (
          <button
            key={c.key}
            type="button"
            aria-pressed={i === current}
            aria-label={c.label}
            title={c.label}
            style={{ '--b': neon[c.key] } as CSSProperties}
            onClick={() => pick(i)}
          >
            <BrandIcon name={c.key} size={22} />
          </button>
        ))}
      </div>
      {noDiscord && (
        <p className="nc-note">
          還沒有 Discord 邀請連結，請到<Link to="/settings">通知設定</Link>的「公開官網」填寫。
        </p>
      )}
    </main>
  )
}
