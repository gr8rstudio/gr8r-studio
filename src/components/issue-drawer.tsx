import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Issue } from '../lib/api'
import { createIssueComment, getIssueComments, updateIssue } from '../lib/api'
import { Avatar, Badge, Button, formatDate, PriorityBadge, StatusBadge } from './primitives'
import { Icon } from './icon'

const statuses = ['backlog', 'todo', 'in_progress', 'review', 'done']
const priorities = ['urgent', 'high', 'medium', 'low', 'none']

export function IssueDrawer({ issue, onClose }: { issue: Issue | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [comment, setComment] = useState('')
  const comments = useQuery({ queryKey: ['issue-comments', issue?.id], queryFn: () => getIssueComments(issue!.id), enabled: Boolean(issue) })
  const update = useMutation({ mutationFn: (patch: Partial<Issue>) => updateIssue(issue!.id, patch), onSuccess: async () => { await queryClient.invalidateQueries() } })
  const addComment = useMutation({ mutationFn: (body: string) => createIssueComment(issue!.id, body), onSuccess: async () => { setComment(''); await queryClient.invalidateQueries({ queryKey: ['issue-comments', issue?.id] }) } })

  useEffect(() => {
    if (!issue) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [issue, onClose])

  if (!issue) return null
  return <div className="zyt-drawer-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <aside className="zyt-drawer" role="dialog" aria-modal="true" aria-labelledby="issue-drawer-title">
      <div className="zyt-row zyt-row-between" style={{ marginBottom: 25 }}>
        <div className="zyt-row"><Badge>{issue.identifier}</Badge>{issue.projectId && <span className="zyt-muted zyt-small">Project issue</span>}</div>
        <button className="zyt-icon-button" aria-label="Close task details" onClick={onClose}><Icon name="close" /></button>
      </div>
      <h2 id="issue-drawer-title" style={{ margin: '0 0 18px', fontFamily: 'Manrope, sans-serif', fontSize: 21, letterSpacing: '-.04em', lineHeight: 1.25 }}>{issue.title}</h2>
      <div className="zyt-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0,1fr))', marginBottom: 20 }}>
        <label className="zyt-field">Status<select className="zyt-select" value={issue.status} onChange={event => update.mutate({ status: event.target.value })}>{statuses.map(status => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}</select></label>
        <label className="zyt-field">Priority<select className="zyt-select" value={issue.priority} onChange={event => update.mutate({ priority: event.target.value })}>{priorities.map(priority => <option key={priority} value={priority}>{priority}</option>)}</select></label>
        <div className="zyt-field">Assignee<span className="zyt-row" style={{ minHeight: 34 }}><Avatar name={issue.assigneeName} small />{issue.assigneeName || 'Unassigned'}</span></div>
        <label className="zyt-field">Due date<input className="zyt-input" type="date" value={issue.dueDate?.slice(0, 10) || ''} onChange={event => update.mutate({ dueDate: event.target.value || null })} /></label>
      </div>
      <section style={{ margin: '20px 0 24px' }}>
        <div className="zyt-eyebrow">Description</div>
        <p style={{ minHeight: 48, margin: '7px 0 0', color: issue.description ? '#535b51' : 'var(--zyt-muted)', whiteSpace: 'pre-wrap', fontSize: 12, lineHeight: 1.7 }}>{issue.description || 'Add context so the team knows what needs to happen.'}</p>
      </section>
      <div className="zyt-divider" />
      <section style={{ marginTop: 20 }}>
        <div className="zyt-row zyt-row-between" style={{ marginBottom: 10 }}><div className="zyt-eyebrow" style={{ margin: 0 }}>Conversation</div><span className="zyt-muted zyt-small">Updated {formatDate(issue.updatedAt, { month: 'short', day: 'numeric', year: 'numeric' })}</span></div>
        {comments.isLoading ? <p className="zyt-muted zyt-small">Loading comments…</p> : comments.data?.length ? <div className="zyt-stack" style={{ marginBottom: 12 }}>{comments.data.map(item => <article key={item.id} className="zyt-row" style={{ alignItems: 'flex-start', gap: 9 }}><Avatar name={item.authorName} small /><div style={{ minWidth: 0, flex: 1, padding: '8px 10px', border: '1px solid var(--zyt-line)', borderRadius: 7, background: 'white' }}><div className="zyt-row zyt-row-between"><b style={{ fontSize: 10 }}>{item.authorName}</b><time className="zyt-muted" style={{ fontSize: 9 }}>{formatDate(item.createdAt)}</time></div><p style={{ margin: '5px 0 0', whiteSpace: 'pre-wrap', fontSize: 11 }}>{item.body}</p></div></article>)}</div> : <p className="zyt-muted zyt-small">No comments yet. Add the first update.</p>}
        <form onSubmit={event => { event.preventDefault(); const value = comment.trim(); if (value) addComment.mutate(value) }}>
          <textarea className="zyt-textarea" value={comment} onChange={event => setComment(event.target.value)} placeholder="Write an update…" aria-label="Comment" />
          <div className="zyt-row" style={{ justifyContent: 'flex-end', marginTop: 8 }}><Button variant="primary" size="small" disabled={!comment.trim() || addComment.isPending}><Icon name="send" size={13} />{addComment.isPending ? 'Sending…' : 'Comment'}</Button></div>
        </form>
      </section>
    </aside>
  </div>
}
