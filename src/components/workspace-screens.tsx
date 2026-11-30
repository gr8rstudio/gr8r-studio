import { useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { Link } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  getInbox,
  getMeetings,
  extractMeetingActions,
  getMyIssues,
  getOverview,
  saveMeeting,
  sendDraft,
  triageEmail,
  updateMeeting,
} from '../lib/api'
import type { Email, Issue, Meeting } from '../lib/api'
import { AppShell } from './app-shell'
import { Icon } from './icon'
import { IssueDrawer } from './issue-drawer'
import { Avatar, Badge, Button, EmptyState, ErrorMessage, formatDate, LoadingRows, PageHeader, Panel, PriorityBadge, StatusBadge } from './primitives'

function useRefresh() {
  const client = useQueryClient()
  return () => client.invalidateQueries()
}

function IssueRows({ issues, onPick }: { issues: Issue[]; onPick: (issue: Issue) => void }) {
  if (!issues.length) return <EmptyState title="No tasks to show" description="Assigned work and due dates will appear here as the team adds tasks." icon="tasks" />
  return <div className="zyt-list">{issues.map(issue => <button className="zyt-list-row" style={{ width: '100%', border: 0, borderBottom: '1px solid #eff0eb', background: 'transparent', textAlign: 'left', cursor: 'pointer' }} key={issue.id} onClick={() => onPick(issue)}>
    <span className="zyt-board-id" style={{ minWidth: 74 }}>{issue.identifier}</span>
    <span style={{ flex: 1, minWidth: 0 }}><span className="zyt-list-title" style={{ display: 'block' }}>{issue.title}</span><span className="zyt-list-sub">{issue.assigneeName || 'Unassigned'} · Due {formatDate(issue.dueDate)}</span></span>
    <StatusBadge status={issue.status} /><PriorityBadge priority={issue.priority} />
  </button>)}</div>
}

export function DashboardScreen() {
  const query = useQuery({ queryKey: ['overview'], queryFn: getOverview })
  const [selected, setSelected] = useState<Issue | null>(null)
  const refresh = useRefresh()
  if (query.isPending) return <AppShell><PageHeader eyebrow="Workspace" title="Home" /><LoadingRows rows={5} /></AppShell>
  if (query.isError || !query.data) return <AppShell><PageHeader eyebrow="Workspace" title="Home" /><ErrorMessage message="Workspace overview is unavailable." retry={refresh} /></AppShell>
  const { workspace, projects, myIssues, upcomingEvents, counts } = query.data
  const firstName = 'there'
  return <AppShell>
    <PageHeader eyebrow={workspace.name} title={`Good morning, ${firstName}`} description={`${new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date())} · Your work, projects, and upcoming conversations.`} actions={<><Link className="zyt-button" to="/projects">All projects <Icon name="arrow" size={13} /></Link><Link className="zyt-button zyt-button-primary" to="/my-tasks"><Icon name="plus" size={14} />Open my tasks</Link></>} />
    <div className="zyt-grid zyt-grid-4" style={{ marginBottom: 17 }}>
      <article className="zyt-stat"><div className="zyt-stat-label">Active projects</div><div className="zyt-stat-value">{projects.filter(project => !['complete', 'done'].includes(project.status)).length}</div><div className="zyt-stat-note">Across your workspace</div></article>
      <article className="zyt-stat"><div className="zyt-stat-label">Open issues</div><div className="zyt-stat-value">{counts.openIssues}</div><div className="zyt-stat-note">Not yet completed</div></article>
      <article className="zyt-stat"><div className="zyt-stat-label">Due soon</div><div className="zyt-stat-value">{counts.overdue}</div><div className="zyt-stat-note">Past their due date</div></article>
      <article className="zyt-stat"><div className="zyt-stat-label">Completed this week</div><div className="zyt-stat-value">{counts.completedThisWeek}</div><div className="zyt-stat-note">A little forward motion</div></article>
    </div>
    <div className="zyt-grid zyt-grid-2">
      <Panel title="Your next tasks" meta={`${myIssues.length} assigned`} actions={<Link to="/my-tasks" className="zyt-button zyt-button-quiet zyt-button-small">View all</Link>}><IssueRows issues={myIssues.slice(0, 6)} onPick={setSelected} /></Panel>
      <div className="zyt-stack">
        <Panel title="Coming up" meta="Calendar and meeting items">
          {upcomingEvents.length ? <div className="zyt-list">{upcomingEvents.slice(0, 5).map(event => <div key={event.id} className="zyt-list-row"><span className="zyt-meeting-time">{formatDate(event.startTime, { month: 'short', day: 'numeric' })}</span><span style={{ flex: 1, minWidth: 0 }}><span className="zyt-list-title" style={{ display: 'block' }}>{event.title}</span><span className="zyt-list-sub">{event.kind.replaceAll('_', ' ')}</span></span><Icon name="chevron" size={13} /></div>)}</div> : <div className="zyt-panel-body"><p className="zyt-muted zyt-small">No meetings or deadlines are scheduled soon.</p><Link to="/calendar" className="zyt-button zyt-button-small">Open calendar</Link></div>}
        </Panel>
        <Panel title="Projects in motion" actions={<Link to="/projects" className="zyt-button zyt-button-quiet zyt-button-small">Browse</Link>}>
          <div className="zyt-list">{projects.slice(0, 4).map((project, index) => <Link to="/projects/$projectId" params={{ projectId: project.id }} search={{ view: 'board' }} key={project.id} className="zyt-list-row"><span className="zyt-project-dot" style={{ '--dot': ['#6b8d75', '#ad815d', '#6a8393', '#897a9c'][index % 4] } as CSSProperties} /><span style={{ flex: 1, minWidth: 0 }}><span className="zyt-list-title" style={{ display: 'block' }}>{project.name}</span><span className="zyt-list-sub">{project.key} · {project.issueCount ?? 0} issues</span></span><StatusBadge status={project.status} /></Link>)}</div>
        </Panel>
      </div>
    </div>
    <IssueDrawer issue={selected} onClose={() => setSelected(null)} />
  </AppShell>
}

export function MyTasksScreen() {
  const query = useQuery({ queryKey: ['my-issues'], queryFn: getMyIssues })
  const [selected, setSelected] = useState<Issue | null>(null)
  const [filter, setFilter] = useState<'open' | 'all' | 'done'>('open')
  const [search, setSearch] = useState('')
  const refresh = useRefresh()
  const issues = useMemo(() => (query.data || []).filter(issue => (filter === 'open' ? issue.status !== 'done' : filter === 'done' ? issue.status === 'done' : true)).filter(issue => `${issue.title} ${issue.identifier}`.toLowerCase().includes(search.toLowerCase())), [query.data, filter, search])
  return <AppShell>
    <PageHeader eyebrow="Assigned to you" title="My tasks" description="Keep the next action visible and the rest within reach." />
    <div className="zyt-view-tabs" role="tablist" aria-label="Task status"><button className="zyt-view-tab" aria-current={filter === 'open' ? 'page' : undefined} onClick={() => setFilter('open')}>Open</button><button className="zyt-view-tab" aria-current={filter === 'all' ? 'page' : undefined} onClick={() => setFilter('all')}>All</button><button className="zyt-view-tab" aria-current={filter === 'done' ? 'page' : undefined} onClick={() => setFilter('done')}>Completed</button></div>
    <div className="zyt-filterbar"><input className="zyt-input zyt-filter-input" value={search} onChange={event => setSearch(event.target.value)} placeholder="Find a task" aria-label="Find a task" /><span className="zyt-muted zyt-small">{issues.length} shown</span></div>
    <Panel>{query.isPending ? <LoadingRows /> : query.isError ? <div className="zyt-panel-body"><ErrorMessage retry={refresh} /></div> : <IssueRows issues={issues} onPick={setSelected} />}</Panel>
    <IssueDrawer issue={selected} onClose={() => setSelected(null)} />
  </AppShell>
}

export function InboxScreen() {
  const query = useQuery({ queryKey: ['inbox'], queryFn: getInbox })
  const queryClient = useQueryClient()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [category, setCategory] = useState('all')
  const [notice, setNotice] = useState('')
  const selected = query.data?.find(email => email.id === selectedId) || query.data?.[0] || null
  const filtered = useMemo(() => (query.data || []).filter(email => category === 'all' || (category === 'meetings' ? email.hasIcsInvite : category === 'drafts' ? Boolean(email.draftReply) : category === 'action' ? ['actionable_task', 'reply_needed', 'unprocessed'].includes(email.triageCategory || '') : true)), [query.data, category])
  const triage = useMutation({ mutationFn: ({ emailId, action }: { emailId: string; action: 'create_issue' | 'draft_reply' | 'dismiss' }) => triageEmail(emailId, action), onSuccess: async (_result, variables) => { setNotice(variables.action === 'dismiss' ? 'Message dismissed.' : variables.action === 'create_issue' ? 'Issue created from this message.' : 'Reply draft prepared.'); await queryClient.invalidateQueries({ queryKey: ['inbox'] }) } })
  const send = useMutation({ mutationFn: sendDraft, onSuccess: async () => { setNotice('Reply sent.'); await queryClient.invalidateQueries({ queryKey: ['inbox'] }) } })
  const refresh = useRefresh()
  const categories = [['all', 'All mail'], ['action', 'Needs attention'], ['meetings', 'Invitations'], ['drafts', 'Drafts']]
  return <AppShell wide>
    <PageHeader eyebrow="Triage" title="Inbox" description="Email, invitations, and suggested follow-ups in one place." actions={<Link to="/mailboxes" className="zyt-button"><Icon name="settings" size={13} />Mailbox settings</Link>} />
    {notice && <div className="zyt-row zyt-badge zyt-badge-green" role="status" style={{ marginBottom: 10, minHeight: 28 }}>{notice}<button className="zyt-icon-button" style={{ marginLeft: 'auto', width: 22, height: 22 }} onClick={() => setNotice('')} aria-label="Dismiss message"><Icon name="close" size={12} /></button></div>}
    <div className="zyt-view-tabs" role="tablist" aria-label="Inbox filter">{categories.map(([key, label]) => <button key={key} className="zyt-view-tab" aria-current={category === key ? 'page' : undefined} onClick={() => setCategory(key)}>{label}{key === 'all' && query.data?.length ? <span className="zyt-muted">{query.data.length}</span> : null}</button>)}</div>
    <section className="zyt-panel zyt-mail-layout">
      <div className="zyt-mail-list" aria-label="Email messages">
        {query.isPending ? <LoadingRows /> : query.isError ? <div className="zyt-panel-body"><ErrorMessage message="Inbox could not be loaded." retry={refresh} /></div> : filtered.length ? filtered.map(email => <button key={email.id} className={`zyt-mail-item ${selected?.id === email.id ? 'is-selected' : ''}`} onClick={() => setSelectedId(email.id)}>
          <div className="zyt-row zyt-row-between"><span style={{ overflow: 'hidden', fontSize: 10, fontWeight: 700, textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{email.fromAddress}</span><span className="zyt-muted" style={{ flex: '0 0 auto', fontSize: 9 }}>{formatDate(email.receivedAt)}</span></div>
          <span className="zyt-list-title">{email.subject || '(No subject)'}</span>
          <span className="zyt-list-sub">{email.bodyText?.slice(0, 125) || 'No message preview available.'}</span>
          <span className="zyt-row" style={{ marginTop: 3 }}>{email.hasIcsInvite && <Badge tone="blue">Calendar invite</Badge>}<Badge>{(email.triageCategory || 'unprocessed').replaceAll('_', ' ')}</Badge>{email.draftReply && <Badge tone="green">Draft ready</Badge>}</span>
        </button>) : <EmptyState title="Inbox is clear" description="New email and meeting invitations will appear here after a mailbox sync." icon="inbox" />}
      </div>
      <div style={{ minWidth: 0, padding: 20 }}>
        {selected ? <EmailPreview email={selected} triagePending={triage.isPending} sendPending={send.isPending} onTriage={action => triage.mutate({ emailId: selected.id, action })} onSend={() => send.mutate(selected.id)} /> : <EmptyState title="Select a message" description="Choose a message to review its contents and available actions." icon="mail" />}
      </div>
    </section>
  </AppShell>
}

function EmailPreview({ email, triagePending, sendPending, onTriage, onSend }: { email: Email; triagePending: boolean; sendPending: boolean; onTriage: (action: 'create_issue' | 'draft_reply' | 'dismiss') => void; onSend: () => void }) {
  return <article>
    <div className="zyt-row zyt-row-between" style={{ alignItems: 'flex-start', marginBottom: 14 }}><div><div className="zyt-eyebrow">{email.mailboxLabel}</div><h2 style={{ margin: '6px 0', fontFamily: 'Manrope, sans-serif', fontSize: 19, letterSpacing: '-.04em' }}>{email.subject || '(No subject)'}</h2><div className="zyt-muted zyt-small">From {email.fromAddress} · {formatDate(email.receivedAt, { month: 'long', day: 'numeric', year: 'numeric' })}</div></div><Badge>{(email.triageCategory || 'unprocessed').replaceAll('_', ' ')}</Badge></div>
    {email.hasIcsInvite && <div className="zyt-row" style={{ padding: 12, marginBottom: 16, border: '1px solid var(--zyt-line)', borderRadius: 7, background: '#f2f5ef' }}><Icon name="calendar" /><span style={{ flex: 1 }}><b style={{ display: 'block', fontSize: 10 }}>Calendar invitation</b><span className="zyt-muted zyt-small">Review this meeting in the unified calendar.</span></span><Link className="zyt-button zyt-button-small" to="/calendar">Calendar</Link></div>}
    <div className="zyt-divider" />
    <div className="zyt-mail-body" style={{ padding: '16px 0', minHeight: 170 }}>{email.bodyText || 'No text content was saved for this message.'}</div>
    {email.draftReply && <div style={{ padding: 12, margin: '4px 0 15px', border: '1px solid #dbe5d9', borderRadius: 7, background: '#f2f6ef' }}><div className="zyt-eyebrow">Draft reply</div><p className="zyt-mail-body" style={{ margin: '7px 0 12px' }}>{email.draftReply}</p><Button variant="primary" size="small" disabled={sendPending} onClick={onSend}><Icon name="send" size={13} />{sendPending ? 'Sending…' : 'Send draft'}</Button></div>}
    <div className="zyt-row" style={{ flexWrap: 'wrap', paddingTop: 13, borderTop: '1px solid var(--zyt-line)' }}>
      <Button size="small" disabled={triagePending} onClick={() => onTriage('create_issue')}><Icon name="plus" size={13} />Create issue</Button>
      <Button size="small" disabled={triagePending} onClick={() => onTriage('draft_reply')}><Icon name="send" size={13} />Draft reply</Button>
      <Button variant="quiet" size="small" disabled={triagePending} onClick={() => onTriage('dismiss')}>Dismiss</Button>
      {email.linkedIssueId && <span className="zyt-muted zyt-small" style={{ marginLeft: 'auto' }}>Linked to an issue</span>}
    </div>
  </article>
}

export function MeetingsScreen() {
  const query = useQuery({ queryKey: ['meetings'], queryFn: getMeetings })
  const queryClient = useQueryClient()
  const [createOpen, setCreateOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const create = useMutation({ mutationFn: saveMeeting, onSuccess: async () => { setCreateOpen(false); setNotice('Meeting added.'); await queryClient.invalidateQueries({ queryKey: ['meetings'] }) } })
  const transcript = useMutation({ mutationFn: ({ id, transcriptText }: { id: string; transcriptText: string }) => updateMeeting(id, { transcriptText }), onSuccess: async () => { setNotice('Transcript saved to the meeting.'); await queryClient.invalidateQueries({ queryKey: ['meetings'] }) } })
  const extract = useMutation({ mutationFn: extractMeetingActions, onSuccess: async (_result, meetingId) => { setNotice('Meeting actions were added to project issues.'); await queryClient.invalidateQueries({ queryKey: ['meetings'] }); await queryClient.invalidateQueries({ queryKey: ['project-issues'] }); await queryClient.invalidateQueries({ queryKey: ['my-issues'] }) } })
  const meetings = query.data || []
  const upcoming = meetings.filter(meeting => new Date(meeting.endTime).getTime() >= Date.now()).sort((a, b) => a.startTime.localeCompare(b.startTime))
  const past = meetings.filter(meeting => new Date(meeting.endTime).getTime() < Date.now()).sort((a, b) => b.startTime.localeCompare(a.startTime))
  return <AppShell>
    <PageHeader eyebrow="Team intelligence" title="Meetings" description="Agendas, pre-meeting briefs, notes, and decisions connected to project work." actions={<Button variant="primary" onClick={() => setCreateOpen(true)}><Icon name="calendarPlus" size={14} />New meeting</Button>} />
    {notice && <p className="zyt-badge zyt-badge-green" role="status">{notice}</p>}
    {query.isPending ? <LoadingRows rows={4} /> : query.isError ? <ErrorMessage message="Meeting data could not be loaded." retry={() => queryClient.invalidateQueries({ queryKey: ['meetings'] })} /> : <div className="zyt-grid zyt-grid-2">
      <div className="zyt-stack"><Panel title="Upcoming" meta={`${upcoming.length} scheduled`}>{upcoming.length ? <div className="zyt-list">{upcoming.map(meeting => <MeetingRow meeting={meeting} key={meeting.id} />)}</div> : <EmptyState title="No upcoming meetings" description="Add a meeting or let an email invitation create one for you." icon="meeting" />}</Panel><Panel title="Meeting briefs" meta="Prepared 15 minutes before each meeting">{upcoming.filter(meeting => meeting.preBriefMarkdown).length ? upcoming.filter(meeting => meeting.preBriefMarkdown).map(meeting => <article key={meeting.id} className="zyt-panel-body" style={{ borderBottom: '1px solid var(--zyt-line)' }}><div className="zyt-row zyt-row-between"><h3 className="zyt-panel-title">{meeting.title}</h3><Badge tone="green">Brief ready</Badge></div><p style={{ margin: '8px 0 0', whiteSpace: 'pre-wrap', color: '#555d53', fontSize: 11, lineHeight: 1.65 }}>{meeting.preBriefMarkdown}</p></article>) : <div className="zyt-panel-body zyt-muted zyt-small">Briefs appear here when the meeting worker prepares them.</div>}</Panel></div>
      <div className="zyt-stack"><Panel title="Meeting notes" meta="Notes and transcripts">{past.length ? <div className="zyt-list">{past.slice(0, 8).map(meeting => <MeetingTranscriptCard key={meeting.id} meeting={meeting} savePending={transcript.isPending && transcript.variables?.id === meeting.id} extractPending={extract.isPending && extract.variables === meeting.id} onSave={transcriptText => transcript.mutate({ id: meeting.id, transcriptText })} onExtract={() => extract.mutate(meeting.id)} />)}</div> : <EmptyState title="No past meetings yet" description="Notes and transcripts will be connected to their project and follow-up issues." icon="meeting" />}</Panel><Panel title="Follow-through" meta="Transcript actions become linked issues"><div className="zyt-panel-body"><p className="zyt-muted zyt-small" style={{ marginTop: 0 }}>Meeting actions are checked before they become work. The meeting remains the source for summaries and extracted tasks.</p><Link to="/my-tasks" className="zyt-button zyt-button-small">Go to my tasks</Link></div></Panel></div>
    </div>}
    {createOpen && <MeetingDialog pending={create.isPending} onClose={() => setCreateOpen(false)} onSubmit={input => create.mutate(input)} />}
  </AppShell>
}

function MeetingRow({ meeting }: { meeting: Meeting }) {
  return <div className="zyt-list-row"><span className="zyt-meeting-time">{formatDate(meeting.startTime, { month: 'short', day: 'numeric' })}<br />{new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(meeting.startTime))}</span><span style={{ flex: 1, minWidth: 0 }}><span className="zyt-list-title" style={{ display: 'block' }}>{meeting.title}</span><span className="zyt-list-sub">{meeting.attendees.join(', ') || 'No attendees listed'}</span></span>{meeting.preBriefMarkdown ? <Badge tone="green">Brief ready</Badge> : <Badge>Upcoming</Badge>}</div>
}

function MeetingTranscriptCard({ meeting, savePending, extractPending, onSave, onExtract }: { meeting: Meeting; savePending: boolean; extractPending: boolean; onSave: (transcriptText: string) => void; onExtract: () => void }) {
  const [transcript, setTranscript] = useState(meeting.transcriptText || '')
  const [editing, setEditing] = useState(false)
  return <article className="zyt-panel-body" style={{ borderBottom: '1px solid var(--zyt-line)' }}>
    <div className="zyt-row zyt-row-between"><div><h3 className="zyt-panel-title">{meeting.title}</h3><div className="zyt-list-sub">{formatDate(meeting.startTime, { month: 'short', day: 'numeric', year: 'numeric' })} · {meeting.attendees.length} attendees</div></div><Badge>{meeting.transcriptText ? 'Transcript saved' : 'Notes'}</Badge></div>
    {meeting.summaryMarkdown && <p className="zyt-mail-body" style={{ margin: '9px 0 0' }}>{meeting.summaryMarkdown}</p>}
    {editing ? <><label className="zyt-field" style={{ marginTop: 10 }}>Transcript<textarea className="zyt-textarea" value={transcript} onChange={event => setTranscript(event.target.value)} placeholder="Paste meeting transcript…" /></label><div className="zyt-row" style={{ justifyContent: 'flex-end', marginTop: 8 }}><Button variant="quiet" size="small" onClick={() => setEditing(false)}>Cancel</Button><Button size="small" variant="primary" disabled={savePending || !transcript.trim()} onClick={() => onSave(transcript)}>{savePending ? 'Saving…' : 'Save transcript'}</Button></div></> : <div className="zyt-row" style={{ marginTop: 11 }}><Button size="small" onClick={() => setEditing(true)}>{meeting.transcriptText ? 'Edit transcript' : 'Add transcript'}</Button>{meeting.transcriptText && <Button size="small" variant="primary" disabled={extractPending} onClick={onExtract}>{extractPending ? 'Extracting…' : 'Extract actions'}</Button>}</div>}
  </article>
}

function MeetingDialog({ pending, onClose, onSubmit }: { pending: boolean; onClose: () => void; onSubmit: (input: { title: string; agenda: string; meetingUrl: string; startTime: string; endTime: string }) => void }) {
  const [title, setTitle] = useState('')
  const [agenda, setAgenda] = useState('')
  const [meetingUrl, setMeetingUrl] = useState('')
  const [startTime, setStartTime] = useState('')
  const [endTime, setEndTime] = useState('')
  return <div className="zyt-modal-backdrop" role="presentation" onMouseDown={event => { if (event.currentTarget === event.target) onClose() }}><form className="zyt-modal" role="dialog" aria-modal="true" aria-labelledby="meeting-create-title" onSubmit={event => { event.preventDefault(); if (title && startTime && endTime) onSubmit({ title, agenda, meetingUrl, startTime: new Date(startTime).toISOString(), endTime: new Date(endTime).toISOString() }) }}>
    <div className="zyt-row zyt-row-between" style={{ marginBottom: 17 }}><div><div className="zyt-eyebrow">Add to calendar</div><h2 id="meeting-create-title" className="zyt-panel-title" style={{ fontSize: 17 }}>New meeting</h2></div><button type="button" className="zyt-icon-button" onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
    <div className="zyt-stack"><label className="zyt-field">Meeting title<input className="zyt-input" required value={title} onChange={event => setTitle(event.target.value)} /></label><label className="zyt-field">Agenda<textarea className="zyt-textarea" value={agenda} onChange={event => setAgenda(event.target.value)} /></label><label className="zyt-field">Meeting link<input className="zyt-input" type="url" value={meetingUrl} onChange={event => setMeetingUrl(event.target.value)} placeholder="https://" /></label><div className="zyt-grid" style={{ gridTemplateColumns: '1fr 1fr' }}><label className="zyt-field">Starts<input className="zyt-input" type="datetime-local" required value={startTime} onChange={event => setStartTime(event.target.value)} /></label><label className="zyt-field">Ends<input className="zyt-input" type="datetime-local" required value={endTime} onChange={event => setEndTime(event.target.value)} /></label></div></div>
    <div className="zyt-row" style={{ justifyContent: 'flex-end', marginTop: 18 }}><Button type="button" variant="quiet" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={pending || !title || !startTime || !endTime}>{pending ? 'Saving…' : 'Add meeting'}</Button></div>
  </form></div>
}
