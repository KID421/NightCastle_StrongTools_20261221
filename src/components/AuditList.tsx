import { useMemo } from 'react'
import { ArrowRight } from 'lucide-react'
import type { AuditEntry } from '../lib/supabase'
import { auditActions, auditTables, describeChanges, describeRecord, type AuditContext } from '../lib/audit'
import Avatar from './Avatar'

/** 依日期分組的操作紀錄（記帳與全站編輯紀錄共用） */
export default function AuditList({
  rows,
  ctx,
  canOpen,
  onOpen,
}: {
  rows: AuditEntry[]
  ctx: AuditContext
  canOpen: (e: AuditEntry) => boolean
  onOpen: (e: AuditEntry) => void
}) {
  const groups = useMemo(() => {
    const m = new Map<string, AuditEntry[]>()
    const thisYear = new Date().getFullYear()
    for (const r of rows) {
      const d = new Date(r.at)
      const day = d.toLocaleDateString('zh-TW', {
        year: d.getFullYear() === thisYear ? undefined : 'numeric',
        month: 'long',
        day: 'numeric',
        weekday: 'short',
      })
      m.set(day, [...(m.get(day) ?? []), r])
    }
    return [...m.entries()]
  }, [rows])

  return groups.map(([day, list]) => (
    <div key={day} className="audit-day">
      <div className="audit-day-head">{day}</div>
      <ul className="audit-list">
        {list.map((e) => {
          const actor = ctx.members.find((m) => m.id === e.actor)
          const act = auditActions[e.action]
          const changes = describeChanges(e, ctx)
          const open = canOpen(e)
          const joined = e.table_name === 'profiles' && e.action === 'insert'
          return (
            <li
              key={e.id}
              className={open ? 'clickable' : ''}
              tabIndex={open ? 0 : undefined}
              onClick={() => open && onOpen(e)}
              onKeyDown={(k) => open && k.key === 'Enter' && onOpen(e)}
            >
              <Avatar profile={actor} size={28} />
              <div className="audit-body">
                <div className="audit-line">
                  <strong>{actor?.display_name ?? (e.actor ? '已離開的成員' : '系統')}</strong>
                  <span className={`tag ${act.tone}`}>
                    {joined ? '加入平台' : `${act.label}${auditTables[e.table_name] ?? e.table_name}`}
                  </span>
                  {!joined && <span className="audit-what">{describeRecord(e, ctx)}</span>}
                </div>
                {changes.length > 0 && (
                  <ul className="audit-changes">
                    {changes.map((c) => (
                      <li key={c.field}>
                        <span className="muted">{c.field}</span>
                        {c.from !== undefined && (
                          <>
                            <span className="audit-old">{c.from}</span>
                            <ArrowRight size={12} className="muted" />
                          </>
                        )}
                        <span>{c.to}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <time className="muted" dateTime={e.at}>
                {new Date(e.at).toLocaleTimeString('zh-TW', { hour12: false, hour: '2-digit', minute: '2-digit' })}
              </time>
            </li>
          )
        })}
      </ul>
    </div>
  ))
}
