import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Crown,
  ExternalLink,
  Code2,
  Monitor,
  Play,
  Plus,
  Settings2,
  Star,
  ThumbsUp,
  Trash2,
  Trophy,
  Users,
  Video,
} from 'lucide-react'
import { supabase, type JamScore, type JamTeam, type JamTheme, type Profile, type Project } from '../../lib/supabase'
import { useRealtime } from '../../lib/realtime'
import { jamPhase, leaderboard, pad, splitDuration, useNow } from '../../lib/jam'
import { PHOTO_BUCKET, useSignedUrls } from '../../lib/receipts'
import { useUI } from '../../lib/ui'
import Drawer from '../../components/Drawer'
import MemberPicker, { AvatarStack } from '../../components/MemberPicker'
import CoverPicker from '../../components/CoverPicker'
import MentionText from '../../components/MentionText'
import MdPreview from '../../components/MdPreview'

const toLocalInput = (iso: string | null | undefined) => {
  if (!iso) return ''
  const d = new Date(iso)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function JamTab({
  project,
  members,
  meId,
  onProjectSaved,
}: {
  project: Project
  members: Profile[]
  meId: string
  onProjectSaved: () => void
}) {
  const { toast, confirm } = useUI()
  const [themes, setThemes] = useState<JamTheme[]>([])
  const [votes, setVotes] = useState<{ theme_id: string; user_id: string }[]>([])
  const [teams, setTeams] = useState<JamTeam[]>([])
  const [scores, setScores] = useState<JamScore[]>([])
  const [missing, setMissing] = useState(false)
  const [newTheme, setNewTheme] = useState('')
  const [settings, setSettings] = useState(false)
  const [editingTeam, setEditingTeam] = useState<Partial<JamTeam> | null>(null)
  const [judging, setJudging] = useState<JamTeam | null>(null)
  const now = useNow()
  const criteria = useMemo(
    () => (project.jam_criteria?.length ? project.jam_criteria : ['創意', '趣味', '美術', '音效', '主題契合']),
    [project.jam_criteria],
  )

  const load = useCallback(async () => {
    const [th, te] = await Promise.all([
      supabase.from('jam_themes').select('*').eq('project_id', project.id).order('created_at'),
      supabase.from('jam_teams').select('*').eq('project_id', project.id).order('created_at'),
    ])
    if (th.error) return setMissing(true)
    const themeRows = (th.data as JamTheme[]) ?? []
    const teamRows = (te.data as JamTeam[]) ?? []
    setThemes(themeRows)
    setTeams(teamRows)
    const [v, s] = await Promise.all([
      themeRows.length
        ? supabase
            .from('jam_theme_votes')
            .select('theme_id,user_id')
            .in(
              'theme_id',
              themeRows.map((t) => t.id),
            )
        : Promise.resolve({ data: [] }),
      teamRows.length
        ? supabase
            .from('jam_scores')
            .select('*')
            .in(
              'team_id',
              teamRows.map((t) => t.id),
            )
        : Promise.resolve({ data: [] }),
    ])
    setVotes((v.data as { theme_id: string; user_id: string }[]) ?? [])
    setScores((s.data as JamScore[]) ?? [])
  }, [project.id])

  useEffect(() => {
    void load()
  }, [load])
  useRealtime('jam_themes', load)
  useRealtime('jam_theme_votes', load)
  useRealtime('jam_teams', load)
  useRealtime('jam_scores', load)

  const ph = jamPhase(project, now)
  const left = ph.target ? splitDuration(ph.target - now) : null
  const voteCount = (id: string) => votes.filter((v) => v.theme_id === id).length
  const myVote = (id: string) => votes.some((v) => v.theme_id === id && v.user_id === meId)
  const ranked = useMemo(() => [...themes].sort((a, b) => voteCount(b.id) - voteCount(a.id)), [themes, votes]) // eslint-disable-line react-hooks/exhaustive-deps
  const maxVotes = Math.max(1, ...themes.map((t) => voteCount(t.id)))
  const board = useMemo(() => leaderboard(teams, scores, criteria), [teams, scores, criteria])
  const submitted = teams.filter((t) => t.submitted_at).length

  if (missing) {
    return (
      <div className="empty-state">
        <strong>Game Jam 工具還沒啟用</strong>
        <p>請管理員先在 Supabase SQL Editor 執行 0018_game_jam.sql。</p>
      </div>
    )
  }

  const patchProject = async (patch: Partial<Project>, msg?: string) => {
    const { error } = await supabase.from('projects').update(patch).eq('id', project.id)
    if (error) return toast(error.message, 'error')
    if (msg) toast(msg)
    onProjectSaved()
  }

  const addTheme = async () => {
    const title = newTheme.trim()
    if (!title) return
    const { error } = await supabase.from('jam_themes').insert({ project_id: project.id, title })
    if (error) return toast(error.code === '23505' ? '這個主題已經有人提過了' : error.message, 'error')
    setNewTheme('')
    void load()
  }

  const toggleVote = async (t: JamTheme) => {
    if (!project.jam_voting_open) return toast('主題投票還沒開放', 'error')
    const { error } = myVote(t.id)
      ? await supabase.from('jam_theme_votes').delete().eq('theme_id', t.id).eq('user_id', meId)
      : await supabase.from('jam_theme_votes').insert({ theme_id: t.id, user_id: meId })
    if (error) return toast(error.message, 'error')
    void load()
  }

  const removeTheme = async (t: JamTheme) => {
    const ok = await confirm({ title: `刪除主題「${t.title}」？`, danger: true, okLabel: '刪除' })
    if (!ok) return
    const { error } = await supabase.from('jam_themes').delete().eq('id', t.id)
    if (error) return toast(error.message, 'error')
    void load()
  }

  const screenUrl = `${location.origin}${location.pathname}#/jam/${project.id}`

  return (
    <div className="jam-tab">
      <div className="jam-hero panel">
        <div className="jam-hero-main">
          <small className="muted">本屆主題</small>
          <div className={`jam-theme ${project.jam_theme && project.jam_theme_revealed ? '' : 'hidden'}`}>
            {project.jam_theme
              ? project.jam_theme_revealed
                ? project.jam_theme
                : `🔒 ${project.jam_theme}`
              : '尚未決定'}
          </div>
          {project.jam_theme && !project.jam_theme_revealed && (
            <small className="muted">只有夥伴看得到，揭曉後才會出現在大螢幕與官網</small>
          )}
        </div>
        <div className="jam-countdown">
          <small className="muted">{ph.label}</small>
          {left && ph.phase !== 'ended' ? (
            <div className="jam-clock">
              {left.d > 0 && <span>{left.d}天</span>}
              {pad(left.h)}:{pad(left.m)}:{pad(left.s)}
            </div>
          ) : (
            <div className="jam-clock dim">{ph.phase === 'ended' ? '時間到！' : '--:--:--'}</div>
          )}
          <small className="muted">
            {teams.length} 隊・已提交 {submitted} 件
          </small>
        </div>
        <div className="jam-hero-actions">
          <a className="button-like" href={screenUrl} target="_blank" rel="noreferrer">
            <Monitor size={15} /> 大螢幕
          </a>
          <button className="ghost" onClick={() => setSettings(true)}>
            <Settings2 size={15} /> 設定
          </button>
        </div>
      </div>

      <div className="jam-flags">
        {(
          [
            ['jam_voting_open', '主題投票'],
            ['jam_theme_revealed', '揭曉主題'],
            ['jam_judging_open', '開放評分'],
            ['jam_results_public', '官網公布成績'],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="flag-chip">
            <span className="switch">
              <input
                type="checkbox"
                checked={Boolean(project[k])}
                onChange={(e) => patchProject({ [k]: e.target.checked })}
              />
              <span />
            </span>
            {label}
          </label>
        ))}
      </div>

      <div className="project-cols">
        <div className="panel">
          <div className="panel-head">
            <h3>主題投票</h3>
            <small className="muted">{project.jam_voting_open ? '投票中，可以投多個' : '投票未開放'}</small>
          </div>
          <form
            className="row-left"
            onSubmit={(e) => {
              e.preventDefault()
              void addTheme()
            }}
          >
            <input
              placeholder="提一個主題，例：只有一個按鈕"
              value={newTheme}
              maxLength={60}
              onChange={(e) => setNewTheme(e.target.value)}
            />
            <button type="submit" className="small" disabled={!newTheme.trim()}>
              <Plus size={14} /> 提案
            </button>
          </form>
          {themes.length === 0 && <div className="empty-state small">還沒有主題提案</div>}
          <ul className="theme-list">
            {ranked.map((t, i) => (
              <li key={t.id}>
                <div className="theme-bar" style={{ width: `${(voteCount(t.id) / maxVotes) * 100}%` }} />
                <span className="theme-rank">{i + 1}</span>
                <span className="theme-title">{t.title}</span>
                {project.jam_theme === t.title && <Crown size={14} className="warn-text" aria-label="已選為主題" />}
                <span className="theme-votes">{voteCount(t.id)} 票</span>
                <button
                  className={`icon-btn ${myVote(t.id) ? 'on' : ''}`}
                  title={myVote(t.id) ? '收回投票' : '投這個'}
                  aria-pressed={myVote(t.id)}
                  onClick={() => toggleVote(t)}
                  disabled={!project.jam_voting_open}
                >
                  <ThumbsUp size={14} />
                </button>
                <button
                  className="ghost small"
                  onClick={() => patchProject({ jam_theme: t.title }, `已選定主題「${t.title}」`)}
                >
                  選定
                </button>
                <button className="icon-btn" aria-label="刪除主題" onClick={() => removeTheme(t)}>
                  <Trash2 size={13} />
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h3>
              <Trophy size={16} /> 排行榜
            </h3>
            <small className="muted">{project.jam_judging_open ? '評分進行中' : '評分未開放'}</small>
          </div>
          {board.every((b) => b.judges === 0) && (
            <div className="empty-state small">還沒有評分。開放評分後，每隊卡片上會出現「評分」。</div>
          )}
          <ol className="leaderboard">
            {board
              .filter((b) => b.judges > 0)
              .map((b, i) => (
                <li key={b.team.id}>
                  <span className={`lb-rank r${i + 1}`}>{i + 1}</span>
                  <div className="lb-text">
                    <strong>{b.team.game_title || b.team.name}</strong>
                    <small className="muted">
                      {b.team.name}・{b.judges} 位評審・
                      {criteria
                        .map((c) => (b.per[c] ? `${c} ${b.per[c].toFixed(1)}` : null))
                        .filter(Boolean)
                        .join('、')}
                    </small>
                  </div>
                  <strong className="lb-total">{b.total.toFixed(1)}</strong>
                </li>
              ))}
          </ol>
        </div>
      </div>

      <div className="section-head">
        <h3>
          <Users size={16} /> 隊伍與作品
        </h3>
        <button className="small" onClick={() => setEditingTeam({ member_ids: [] })}>
          <Plus size={14} /> 新增隊伍
        </button>
      </div>
      {teams.length === 0 && (
        <div className="empty-state small">還沒有隊伍。現場組好隊後在這裡登記，結束前填上作品連結並按「提交」。</div>
      )}
      <div className="team-grid">
        {teams.map((t) => (
          <TeamCard
            key={t.id}
            team={t}
            members={members}
            judgingOpen={Boolean(project.jam_judging_open)}
            myScore={scores.find((s) => s.team_id === t.id && s.judge_id === meId)}
            onEdit={() => setEditingTeam(t)}
            onJudge={() => setJudging(t)}
          />
        ))}
      </div>

      {settings && (
        <JamSettings
          project={project}
          onClose={() => setSettings(false)}
          onSave={async (patch) => {
            await patchProject(patch, '已儲存 Game Jam 設定')
            setSettings(false)
          }}
        />
      )}
      {editingTeam && (
        <TeamDrawer
          team={editingTeam}
          projectId={project.id}
          members={members}
          onClose={() => setEditingTeam(null)}
          onSaved={(msg) => {
            setEditingTeam(null)
            toast(msg)
            void load()
          }}
        />
      )}
      {judging && (
        <JudgeDrawer
          team={judging}
          criteria={criteria}
          existing={scores.find((s) => s.team_id === judging.id && s.judge_id === meId)}
          meId={meId}
          onClose={() => setJudging(null)}
          onSaved={() => {
            setJudging(null)
            toast('已送出評分')
            void load()
          }}
        />
      )}
    </div>
  )
}

function TeamCard({
  team,
  members,
  judgingOpen,
  myScore,
  onEdit,
  onJudge,
}: {
  team: JamTeam
  members: Profile[]
  judgingOpen: boolean
  myScore?: JamScore
  onEdit: () => void
  onJudge: () => void
}) {
  const urls = useSignedUrls(team.cover ? [team.cover] : [], PHOTO_BUCKET, true)
  const people = team.member_ids.map((id) => members.find((m) => m.id === id)).filter((m) => m !== undefined)
  return (
    <div className="team-card panel">
      <div className="team-cover" onClick={onEdit}>
        {team.cover && urls[team.cover] ? <img src={urls[team.cover]} alt="" /> : <span>🎮</span>}
        {team.submitted_at ? <span className="tag pos">已提交</span> : <span className="tag">製作中</span>}
      </div>
      <div className="team-body">
        <strong className="team-game" onClick={onEdit}>
          {team.game_title || '（作品名稱未定）'}
        </strong>
        <small className="muted">{team.name}</small>
        <div className="team-people">
          <AvatarStack people={people} size={20} max={5} />
          <small className="muted">
            {[...people.map((p) => p.display_name), team.guests].filter(Boolean).join('、') || '還沒有隊員'}
          </small>
        </div>
        {team.description && <MentionText className="team-desc" text={team.description} onTagClick={null} />}
        <div className="row-left wrap">
          {team.play_url && (
            <a className="ghost small button-like" href={team.play_url} target="_blank" rel="noreferrer">
              <Play size={13} /> 試玩
            </a>
          )}
          {team.video_url && (
            <a className="ghost small button-like" href={team.video_url} target="_blank" rel="noreferrer">
              <Video size={13} /> 影片
            </a>
          )}
          {team.repo_url && (
            <a className="ghost small button-like" href={team.repo_url} target="_blank" rel="noreferrer">
              <Code2 size={13} /> 原始碼
            </a>
          )}
          <span style={{ flex: 1 }} />
          {judgingOpen && (
            <button className={`small ${myScore ? 'ghost' : ''}`} onClick={onJudge}>
              <Star size={13} /> {myScore ? '修改評分' : '評分'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function JamSettings({
  project,
  onClose,
  onSave,
}: {
  project: Project
  onClose: () => void
  onSave: (patch: Partial<Project>) => Promise<void>
}) {
  const [start, setStart] = useState(toLocalInput(project.jam_starts_at))
  const [end, setEnd] = useState(toLocalInput(project.jam_ends_at))
  const [theme, setTheme] = useState(project.jam_theme ?? '')
  const [criteria, setCriteria] = useState((project.jam_criteria ?? []).join('、'))
  const [error, setError] = useState<string | null>(null)

  const save = () => {
    if (start && end && end <= start) return setError('結束時間要晚於開始時間')
    const list = criteria
      .split(/[,，、\n]/)
      .map((c) => c.trim())
      .filter(Boolean)
    if (!list.length) return setError('請至少填一個評分項目')
    void onSave({
      jam_starts_at: start ? new Date(start).toISOString() : null,
      jam_ends_at: end ? new Date(end).toISOString() : null,
      jam_theme: theme.trim() || null,
      jam_criteria: [...new Set(list)].slice(0, 8),
    })
  }

  return (
    <Drawer
      title="Game Jam 設定"
      onClose={onClose}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <button className="ghost" onClick={onClose}>
            取消
          </button>
          <button onClick={save}>儲存</button>
        </>
      }
    >
      <div className="props">
        <span className="prop-label">開始</span>
        <input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} />
        <span className="prop-label">結束（提交截止）</span>
        <input type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} />
        <span className="prop-label">主題</span>
        <input placeholder="可以從投票選定，也可以直接輸入" value={theme} onChange={(e) => setTheme(e.target.value)} />
      </div>
      <span className="prop-label">評分項目（用頓號或逗號分開，最多 8 項，每項 1–5 分）</span>
      <input value={criteria} onChange={(e) => setCriteria(e.target.value)} />
      <p className="muted small-text">大螢幕會顯示倒數與主題（揭曉後）。比賽開始前記得把「揭曉主題」打開。</p>
      {error && <p className="error">{error}</p>}
    </Drawer>
  )
}

function TeamDrawer({
  team,
  projectId,
  members,
  onClose,
  onSaved,
}: {
  team: Partial<JamTeam>
  projectId: string
  members: Profile[]
  onClose: () => void
  onSaved: (msg: string) => void
}) {
  const { confirm } = useUI()
  const [id] = useState(() => team.id ?? crypto.randomUUID())
  const [name, setName] = useState(team.name ?? '')
  const [memberIds, setMemberIds] = useState<string[]>(team.member_ids ?? [])
  const [guests, setGuests] = useState(team.guests ?? '')
  const [game, setGame] = useState(team.game_title ?? '')
  const [desc, setDesc] = useState(team.description ?? '')
  const [play, setPlay] = useState(team.play_url ?? '')
  const [repo, setRepo] = useState(team.repo_url ?? '')
  const [video, setVideo] = useState(team.video_url ?? '')
  const [cover, setCover] = useState<string | null>(team.cover ?? null)
  const [submitted, setSubmitted] = useState(Boolean(team.submitted_at))
  const [error, setError] = useState<string | null>(null)

  const url = (s: string) => {
    const t = s.trim()
    if (!t) return null
    return /^https?:\/\//.test(t) ? t : `https://${t}`
  }

  const save = async () => {
    if (!name.trim()) return setError('請輸入隊名')
    if (submitted && !play.trim() && !video.trim()) return setError('提交作品前請至少填試玩或影片連結')
    const row = {
      project_id: projectId,
      name: name.trim(),
      member_ids: memberIds,
      guests: guests.trim() || null,
      game_title: game.trim() || null,
      description: desc.trim() || null,
      play_url: url(play),
      repo_url: url(repo),
      video_url: url(video),
      cover,
      submitted_at: submitted ? (team.submitted_at ?? new Date().toISOString()) : null,
    }
    const { error } = team.id
      ? await supabase.from('jam_teams').update(row).eq('id', team.id)
      : await supabase.from('jam_teams').insert({ ...row, id })
    if (error) return setError(error.message)
    onSaved(team.id ? '已更新隊伍' : '已新增隊伍')
  }

  const remove = async () => {
    const ok = await confirm({
      title: `刪除「${team.name}」？`,
      body: '評分也會一起刪除。',
      danger: true,
      okLabel: '刪除',
    })
    if (!ok || !team.id) return
    const { error } = await supabase.from('jam_teams').delete().eq('id', team.id)
    if (error) return setError(error.message)
    onSaved('已刪除隊伍')
  }

  return (
    <Drawer
      title={team.id ? '編輯隊伍' : '新增隊伍'}
      onClose={onClose}
      footer={
        <>
          {team.id && (
            <button className="ghost danger" onClick={remove}>
              刪除
            </button>
          )}
          <span style={{ flex: 1 }} />
          <button className="ghost" onClick={onClose}>
            取消
          </button>
          <button onClick={save}>儲存</button>
        </>
      }
    >
      <div className="props">
        <span className="prop-label">隊名</span>
        <input autoFocus placeholder="例：咖啡因不足隊" value={name} onChange={(e) => setName(e.target.value)} />
        <span className="prop-label">夥伴隊員</span>
        <MemberPicker members={members} value={memberIds} onChange={setMemberIds} placeholder="選擇夥伴" />
        <span className="prop-label">其他隊員</span>
        <input placeholder="不是夥伴的隊員，用頓號分開" value={guests} onChange={(e) => setGuests(e.target.value)} />
        <span className="prop-label">作品名稱</span>
        <input placeholder="例：循環勇者" value={game} onChange={(e) => setGame(e.target.value)} />
        <span className="prop-label">試玩連結</span>
        <input placeholder="itch.io 或網頁版連結" value={play} onChange={(e) => setPlay(e.target.value)} />
        <span className="prop-label">影片</span>
        <input placeholder="YouTube 等" value={video} onChange={(e) => setVideo(e.target.value)} />
        <span className="prop-label">原始碼</span>
        <input placeholder="GitHub（選填）" value={repo} onChange={(e) => setRepo(e.target.value)} />
        <span className="prop-label">已提交</span>
        <label className="switch">
          <input type="checkbox" checked={submitted} onChange={(e) => setSubmitted(e.target.checked)} />
          <span />
        </label>
      </div>
      <span className="prop-label">作品介紹</span>
      <textarea
        rows={4}
        maxLength={3000}
        placeholder="玩法、操作方式、怎麼呼應主題…"
        value={desc}
        onChange={(e) => setDesc(e.target.value)}
      />
      <MdPreview text={desc} />
      <span className="prop-label">作品截圖</span>
      <CoverPicker value={cover} folder={`${projectId}/jam/${id}`} onChange={setCover} label="上傳截圖" />
      {error && <p className="error">{error}</p>}
    </Drawer>
  )
}

function JudgeDrawer({
  team,
  criteria,
  existing,
  meId,
  onClose,
  onSaved,
}: {
  team: JamTeam
  criteria: string[]
  existing?: JamScore
  meId: string
  onClose: () => void
  onSaved: () => void
}) {
  const [scores, setScores] = useState<Record<string, number>>(existing?.scores ?? {})
  const [comment, setComment] = useState(existing?.comment ?? '')
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    if (criteria.some((c) => !scores[c])) return setError('每個項目都要評分')
    const { error } = await supabase
      .from('jam_scores')
      .upsert(
        { team_id: team.id, judge_id: meId, scores, comment: comment.trim() || null },
        { onConflict: 'team_id,judge_id' },
      )
    if (error) return setError(error.message)
    onSaved()
  }

  return (
    <Drawer
      title={`評分：${team.game_title || team.name}`}
      onClose={onClose}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <button className="ghost" onClick={onClose}>
            取消
          </button>
          <button onClick={save}>送出評分</button>
        </>
      }
    >
      {team.play_url && (
        <a className="link" href={team.play_url} target="_blank" rel="noreferrer">
          <ExternalLink size={13} /> 開啟試玩
        </a>
      )}
      <div className="judge-rows">
        {criteria.map((c) => (
          <div key={c} className="judge-row">
            <span>{c}</span>
            <div className="stars" role="radiogroup" aria-label={c}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={scores[c] === n}
                  aria-label={`${n} 分`}
                  className={`star ${(scores[c] ?? 0) >= n ? 'on' : ''}`}
                  onClick={() => setScores((s) => ({ ...s, [c]: n }))}
                >
                  <Star size={22} />
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <span className="prop-label">講評（選填，夥伴都看得到）</span>
      <textarea rows={4} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />
      <MdPreview text={comment} />
      {error && <p className="error">{error}</p>}
    </Drawer>
  )
}
