import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Maximize, X } from 'lucide-react'
import { supabase, type Project } from '../lib/supabase'
import { useRealtime } from '../lib/realtime'
import { jamPhase, pad, splitDuration, useNow } from '../lib/jam'

/** Game Jam 倒數大螢幕：投影用，主題揭曉、時間設定都會即時更新 */
export default function JamScreen() {
  const { id = '' } = useParams()
  const [p, setP] = useState<Project | null>(null)
  const [teams, setTeams] = useState({ all: 0, done: 0 })
  const now = useNow(250)

  const load = useCallback(async () => {
    const [pr, te] = await Promise.all([
      supabase.from('projects').select('*').eq('id', id).maybeSingle(),
      supabase.from('jam_teams').select('submitted_at').eq('project_id', id),
    ])
    if (pr.data) setP(pr.data as Project)
    const rows = (te.data as { submitted_at: string | null }[]) ?? []
    setTeams({ all: rows.length, done: rows.filter((r) => r.submitted_at).length })
  }, [id])

  useEffect(() => {
    void load()
  }, [load])
  useRealtime('projects', load)
  useRealtime('jam_teams', load)

  useEffect(() => {
    document.title = p ? `${p.name}｜倒數` : 'Game Jam 倒數'
  }, [p])

  if (!p) return <div className="jam-screen" />

  const ph = jamPhase(p, now)
  const t = ph.target ? splitDuration(ph.target - now) : null
  const s = p.jam_starts_at ? new Date(p.jam_starts_at).getTime() : null
  const e = p.jam_ends_at ? new Date(p.jam_ends_at).getTime() : null
  const progress = s && e && ph.phase === 'running' ? (now - s) / (e - s) : ph.phase === 'ended' ? 1 : 0
  const urgent = ph.phase === 'running' && ph.target! - now < 3600_000

  return (
    <div className={`jam-screen ${urgent ? 'urgent' : ''} ${ph.phase}`}>
      <div className="jam-screen-tools">
        <button
          className="icon-btn"
          aria-label="全螢幕"
          onClick={() => void document.documentElement.requestFullscreen?.()}
        >
          <Maximize size={18} />
        </button>
        <Link className="icon-btn" aria-label="離開" to={`/projects/${p.id}?tab=jam`}>
          <X size={18} />
        </Link>
      </div>
      <div className="jam-screen-brand">
        <img src="./icons/logo-64.png" alt="" /> {p.name}
      </div>
      <div className="jam-screen-theme">
        <small>THEME</small>
        <div>{p.jam_theme && p.jam_theme_revealed ? p.jam_theme : '主題即將揭曉'}</div>
      </div>
      <div className="jam-screen-label">{ph.label}</div>
      <div className="jam-screen-clock">
        {ph.phase === 'ended' ? (
          <span>時間到！</span>
        ) : t ? (
          <>
            {t.d > 0 && <span className="d">{t.d}天 </span>}
            {pad(t.h)}:{pad(t.m)}
            <span className="sec">:{pad(t.s)}</span>
          </>
        ) : (
          '--:--'
        )}
      </div>
      <div className="jam-screen-bar">
        <div style={{ width: `${Math.min(1, Math.max(0, progress)) * 100}%` }} />
      </div>
      <div className="jam-screen-foot">
        {teams.all > 0 && `${teams.all} 隊參賽・已提交 ${teams.done} 件`}
        {e &&
          ` ・ 截止 ${new Date(e).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}`}
      </div>
    </div>
  )
}
