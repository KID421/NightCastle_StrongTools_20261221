import { useEffect, useState } from 'react'
import { changeKinds, releases, type ChangeKind } from '../lib/changelog'
import { APP_BUILT_AT, APP_COMMIT, APP_VERSION, markVersionSeen } from '../lib/version'

const REPO = 'https://github.com/KID421/NightCastle_StrongTools_20261221'

/** 開發日誌：每一版加了什麼、改了什麼 */
export default function Changelog() {
  const [kind, setKind] = useState<ChangeKind | ''>('')
  useEffect(markVersionSeen, [])

  const list = releases
    .map((r) => ({ ...r, items: r.items.filter((i) => !kind || i.kind === kind) }))
    .filter((r) => r.items.length > 0)

  return (
    <section className="page changelog">
      <div className="page-head">
        <div>
          <h1>開發日誌</h1>
          <p className="muted page-sub">
            目前版本 v{APP_VERSION}，更新於{' '}
            {new Date(APP_BUILT_AT).toLocaleString('zh-TW', { hour12: false, dateStyle: 'medium', timeStyle: 'short' })}
            （
            <a href={`${REPO}/commit/${APP_COMMIT}`} target="_blank" rel="noreferrer noopener">
              {APP_COMMIT}
            </a>
            ）
          </p>
        </div>
        <div className="seg">
          <button className={kind === '' ? 'on' : ''} onClick={() => setKind('')}>
            全部
          </button>
          {(Object.keys(changeKinds) as ChangeKind[]).map((k) => (
            <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
              {changeKinds[k].label}
            </button>
          ))}
        </div>
      </div>

      <ol className="release-list">
        {list.map((r) => (
          <li key={r.version} className={r.version === APP_VERSION ? 'current' : ''}>
            <div className="release-meta">
              <strong>v{r.version}</strong>
              <time className="muted" dateTime={r.date}>
                {r.date.replaceAll('-', '/')}
              </time>
              {r.version === APP_VERSION && <span className="badge">目前版本</span>}
            </div>
            <article className="panel">
              <div className="panel-head">
                <h3>{r.title}</h3>
                {r.pr && (
                  <a className="link" href={`${REPO}/pull/${r.pr}`} target="_blank" rel="noreferrer noopener">
                    程式變更 #{r.pr}
                  </a>
                )}
              </div>
              <ul>
                {r.items.map((i) => (
                  <li key={i.text}>
                    <span className={`tag ${changeKinds[i.kind].tone}`}>{changeKinds[i.kind].label}</span>
                    <span>{i.text}</span>
                  </li>
                ))}
              </ul>
            </article>
          </li>
        ))}
      </ol>
    </section>
  )
}
