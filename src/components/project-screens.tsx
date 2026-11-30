import { useMemo, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createIssue,
  createProject,
  exportCalendarIcs,
  getCalendarEvents,
  getProject,
  getProjectIssues,
  getProjects,
  importCalendarIcs,
  updateIssue,
} from '../lib/api'
import type { CalendarEvent, Issue, Project } from '../lib/api'
import { AppShell } from './app-shell'
import { Icon } from './icon'
import { IssueDrawer } from './issue-drawer'
import { Avatar, Badge, Button, EmptyState, ErrorMessage, formatDate, LoadingRows, PageHeader, Panel, PriorityBadge, StatusBadge } from './primitives'

export type ProjectView = 'board' | 'list' | 'table' | 'calendar' | 'timeline'
const views: { key: ProjectView; label: string; icon: string }[] = [
  { key: 'board', label: 'Board', icon: 'projects' },
  { key: 'list', label: 'List', icon: 'tasks' },
  { key: 'table', label: 'Table', icon: 'team' },
  { key: 'calendar', label: 'Calendar', icon: 'calendar' },
  { key: 'timeline', label: 'Timeline', icon: 'activity' },
]
const issueStatuses = ['backlog', 'todo', 'in_progress', 'review', 'done']

export function ProjectsScreen() {
  const client = useQueryClient()
  const projects = useQuery({ queryKey: ['projects'], queryFn: getProjects })
  const [createOpen, setCreateOpen] = useState(false)
  const create = useMutation({ mutationFn: createProject, onSuccess: async () => { setCreateOpen(false); await client.invalidateQueries({ queryKey: ['projects'] }); await client.invalidateQueries({ queryKey: ['overview'] }) } })
  return <AppShell>
    <PageHeader eyebrow="Workspace" title="Projects" description="Keep the work organized by outcome, team, and timeline." actions={<Button variant="primary" onClick={() => setCreateOpen(true)}><Icon name="plus" size={14} />New project</Button>} />
    {projects.isPending ? <LoadingRows rows={5} /> : projects.isError ? <ErrorMessage message="Projects could not be loaded." retry={() => client.invalidateQueries({ queryKey: ['projects'] })} /> : projects.data.length ? <div className="zyt-grid zyt-grid-3">{projects.data.map((project, index) => <ProjectCard project={project} key={project.id} index={index} />)}</div> : <Panel><EmptyState title="A clear space to start" description="Create a project, then use a board, list, table, calendar, or timeline to organize the work." icon="projects" action={<Button variant="primary" size="small" onClick={() => setCreateOpen(true)}>Create project</Button>} /></Panel>}
    {createOpen && <ProjectForm pending={create.isPending} onClose={() => setCreateOpen(false)} onSubmit={input => create.mutate(input)} />}
  </AppShell>
}

function ProjectCard({ project, index }: { project: Project; index: number }) {
  const colors = ['#72927a', '#b48c66', '#6e8b9c', '#8c7e9c']
  return <Link to="/projects/$projectId" params={{ projectId: project.id }} search={{ view: 'board' }} className="zyt-panel" style={{ display: 'block', padding: 17, transition: 'border-color .16s ease', borderTop: `2px solid ${colors[index % colors.length]}` }}>
    <div className="zyt-row zyt-row-between"><Badge>{project.key}</Badge><StatusBadge status={project.status} /></div>
    <h2 style={{ margin: '18px 0 6px', fontFamily: 'Manrope, sans-serif', fontSize: 17, letterSpacing: '-.045em' }}>{project.name}</h2>
    <p className="zyt-muted zyt-small" style={{ minHeight: 34, margin: 0, lineHeight: 1.65 }}>{project.description || 'Keep this team’s work, conversations, and dates connected.'}</p>
    <div className="zyt-divider" style={{ margin: '15px 0 12px' }} />
    <div className="zyt-row zyt-row-between"><span className="zyt-muted zyt-small">{project.issueCount ?? 0} issues</span><span className="zyt-muted zyt-small">Target {formatDate(project.targetDate)}</span><Icon name="arrow" size={13} /></div>
  </Link>
}

function ProjectForm({ pending, onClose, onSubmit }: { pending: boolean; onClose: () => void; onSubmit: (input: { name: string; key: string; description?: string; defaultView?: string }) => void }) {
  const [name, setName] = useState('')
  const [key, setKey] = useState('')
  const [description, setDescription] = useState('')
  const [defaultView, setDefaultView] = useState('board')
  return <div className="zyt-modal-backdrop" role="presentation" onMouseDown={event => { if (event.currentTarget === event.target) onClose() }}><form className="zyt-modal" role="dialog" aria-modal="true" aria-labelledby="project-form-title" onSubmit={event => { event.preventDefault(); if (name.trim() && key.trim()) onSubmit({ name: name.trim(), key: key.trim().toUpperCase(), description, defaultView }) }}>
    <div className="zyt-row zyt-row-between" style={{ marginBottom: 16 }}><div><div className="zyt-eyebrow">Workspace structure</div><h2 id="project-form-title" className="zyt-panel-title" style={{ fontSize: 17 }}>Create project</h2></div><button className="zyt-icon-button" type="button" onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
    <div className="zyt-stack"><label className="zyt-field">Project name<input className="zyt-input" required value={name} onChange={event => { setName(event.target.value); if (!key) setKey(event.target.value.replace(/[^a-z0-9]/gi, '').slice(0, 4).toUpperCase()) }} placeholder="Developer portal" /></label><label className="zyt-field">Issue key<input className="zyt-input" required maxLength={8} value={key} onChange={event => setKey(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} placeholder="DEV" /></label><label className="zyt-field">Description<textarea className="zyt-textarea" value={description} onChange={event => setDescription(event.target.value)} /></label><label className="zyt-field">Default view<select className="zyt-select" value={defaultView} onChange={event => setDefaultView(event.target.value)}>{views.map(view => <option key={view.key} value={view.key}>{view.label}</option>)}</select></label></div>
    <div className="zyt-row" style={{ justifyContent: 'flex-end', marginTop: 17 }}><Button type="button" variant="quiet" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={pending || !name.trim() || !key.trim()}>{pending ? 'Saving…' : 'Create project'}</Button></div>
  </form></div>
}

export function ProjectDetailScreen({ projectId, view, onViewChange }: { projectId: string; view: ProjectView; onViewChange: (view: ProjectView) => void }) {
  const client = useQueryClient()
  const project = useQuery({ queryKey: ['project', projectId], queryFn: () => getProject(projectId) })
  const issues = useQuery({ queryKey: ['project-issues', projectId], queryFn: () => getProjectIssues(projectId) })
  const events = useQuery({ queryKey: ['calendar-events', projectId], queryFn: () => getCalendarEvents(projectId), enabled: view === 'calendar' || view === 'timeline' })
  const [selected, setSelected] = useState<Issue | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [notice, setNotice] = useState('')
  const create = useMutation({ mutationFn: createIssue, onSuccess: async () => { setCreateOpen(false); setNotice('Issue created.'); await client.invalidateQueries({ queryKey: ['project-issues', projectId] }); await client.invalidateQueries({ queryKey: ['overview'] }) } })
  const move = useMutation({ mutationFn: ({ id, status }: { id: string; status: string }) => updateIssue(id, { status }), onSuccess: async () => { await client.invalidateQueries({ queryKey: ['project-issues', projectId] }) } })
  const filtered = (issues.data || []).filter(issue => `${issue.identifier} ${issue.title} ${issue.assigneeName || ''}`.toLowerCase().includes(search.toLowerCase()))
  if (project.isPending || issues.isPending) return <AppShell wide><LoadingRows rows={5} /></AppShell>
  if (project.isError || issues.isError || !project.data) return <AppShell><ErrorMessage message="This project could not be loaded." retry={() => client.invalidateQueries({ queryKey: ['project', projectId] })} /></AppShell>
  const item = project.data
  return <AppShell wide>
      <PageHeader eyebrow={`Project ${item.key}`} title={item.name} description={item.description || 'Project issues and dates, collected in one workspace.'} actions={<><Button onClick={() => setCreateOpen(true)} variant="primary"><Icon name="plus" size={14} />New issue</Button><Link className="zyt-button" to="/projects">All projects</Link></>} />
      {notice && <p className="zyt-badge zyt-badge-green" role="status">{notice}</p>}
      <nav className="zyt-view-tabs" aria-label="Project views">{views.map(item => <button type="button" key={item.key} className="zyt-view-tab" aria-current={view === item.key ? 'page' : undefined} onClick={() => onViewChange(item.key)}><Icon name={item.icon} size={13} />{item.label}</button>)}</nav>
      <div className="zyt-filterbar"><label className="zyt-row" style={{ width: 'min(260px, 100%)', height: 32, padding: '0 9px', border: '1px solid var(--zyt-line-strong)', borderRadius: 6, background: '#fff' }}><Icon name="search" size={13} /><input style={{ width: '100%', border: 0, outline: 0, fontSize: 10 }} value={search} onChange={event => setSearch(event.target.value)} placeholder="Filter project issues" aria-label="Filter project issues" /></label><span className="zyt-muted zyt-small">{filtered.length} issues</span><span style={{ marginLeft: 'auto' }}><StatusBadge status={item.status} /></span></div>
      {view === 'board' && <BoardView issues={filtered} onPick={setSelected} onDrop={(issueId, status) => move.mutate({ id: issueId, status })} />}
      {(view === 'list' || view === 'table') && <IssueTable issues={filtered} onPick={setSelected} showDetails={view === 'table'} />}
      {view === 'calendar' && <CalendarCanvas events={events.data || []} issues={filtered} loading={events.isPending} onPickIssue={setSelected} />}
      {view === 'timeline' && <TimelineView issues={filtered} events={events.data || []} />}
    <IssueDrawer issue={selected} onClose={() => setSelected(null)} />
    {createOpen && <CreateIssueDialog projectId={projectId} pending={create.isPending} onClose={() => setCreateOpen(false)} onSubmit={input => create.mutate(input)} />}
  </AppShell>
}

function BoardView({ issues, onPick, onDrop }: { issues: Issue[]; onPick: (issue: Issue) => void; onDrop: (issueId: string, status: string) => void }) {
  const [dragged, setDragged] = useState<string | null>(null)
  return <div className="zyt-board-scroll"><div className="zyt-board">{issueStatuses.map(status => {
    const rows = issues.filter(issue => issue.status === status)
    return <section className="zyt-board-column" key={status} onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); const issueId = event.dataTransfer.getData('text/plain') || dragged; if (issueId) onDrop(issueId, status); setDragged(null) }}>
      <div className="zyt-board-column-head"><span className="zyt-dot" style={{ color: status === 'done' ? '#58805f' : status === 'in_progress' ? '#bd8a45' : '#8f968d' }} />{status.replaceAll('_', ' ')}<span className="zyt-nav-count">{rows.length}</span></div>
      {rows.map(issue => <article key={issue.id} className="zyt-board-card" draggable onDragStart={event => { setDragged(issue.id); event.dataTransfer.setData('text/plain', issue.id); event.dataTransfer.effectAllowed = 'move' }} onClick={() => onPick(issue)}>
        <div className="zyt-row zyt-row-between"><span className="zyt-board-id">{issue.identifier}</span><Icon name="more" size={14} /></div><b style={{ fontSize: 11, lineHeight: 1.45 }}>{issue.title}</b><div className="zyt-row zyt-row-between"><PriorityBadge priority={issue.priority} /><span className="zyt-row"><span className="zyt-muted" style={{ fontSize: 9 }}>{formatDate(issue.dueDate)}</span><Avatar name={issue.assigneeName} small /></span></div>
      </article>)}
      {!rows.length && <div className="zyt-muted zyt-small" style={{ padding: '15px 4px' }}>Drop an issue here</div>}
    </section>
  })}</div></div>
}

function IssueTable({ issues, onPick, showDetails }: { issues: Issue[]; onPick: (issue: Issue) => void; showDetails?: boolean }) {
  return <Panel>
    {issues.length ? <div className="zyt-table-wrap"><table className="zyt-table"><thead><tr><th>Issue</th><th>Status</th><th>Priority</th><th>Assignee</th><th>Due</th>{showDetails && <th>Description</th>}</tr></thead><tbody>{issues.map(issue => <tr key={issue.id} onClick={() => onPick(issue)} style={{ cursor: 'pointer' }}><td><span className="zyt-row"><span className="zyt-board-id">{issue.identifier}</span><b>{issue.title}</b></span></td><td><StatusBadge status={issue.status} /></td><td><PriorityBadge priority={issue.priority} /></td><td><span className="zyt-row"><Avatar name={issue.assigneeName} small />{issue.assigneeName || 'Unassigned'}</span></td><td>{formatDate(issue.dueDate)}</td>{showDetails && <td className="zyt-muted">{issue.description || '—'}</td>}</tr>)}</tbody></table></div> : <EmptyState title="No matching issues" description="Try a different filter or add an issue to this project." icon="tasks" />}
  </Panel>
}

function CreateIssueDialog({ projectId, pending, onClose, onSubmit }: { projectId: string; pending: boolean; onClose: () => void; onSubmit: (input: { projectId: string; title: string; description?: string; priority?: string; dueDate?: string | null }) => void }) {
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState('medium')
  const [dueDate, setDueDate] = useState('')
  return <div className="zyt-modal-backdrop" role="presentation" onMouseDown={event => { if (event.currentTarget === event.target) onClose() }}><form className="zyt-modal" role="dialog" aria-modal="true" aria-labelledby="issue-form-title" onSubmit={event => { event.preventDefault(); if (title.trim()) onSubmit({ projectId, title: title.trim(), description, priority, dueDate: dueDate || null }) }}>
    <div className="zyt-row zyt-row-between" style={{ marginBottom: 16 }}><div><div className="zyt-eyebrow">Project issue</div><h2 className="zyt-panel-title" id="issue-form-title" style={{ fontSize: 17 }}>New issue</h2></div><button type="button" className="zyt-icon-button" onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
    <div className="zyt-stack"><label className="zyt-field">Title<input className="zyt-input" required autoFocus value={title} onChange={event => setTitle(event.target.value)} /></label><label className="zyt-field">Description<textarea className="zyt-textarea" value={description} onChange={event => setDescription(event.target.value)} /></label><div className="zyt-grid" style={{ gridTemplateColumns: '1fr 1fr' }}><label className="zyt-field">Priority<select className="zyt-select" value={priority} onChange={event => setPriority(event.target.value)}>{['urgent', 'high', 'medium', 'low', 'none'].map(value => <option value={value} key={value}>{value}</option>)}</select></label><label className="zyt-field">Due date<input className="zyt-input" type="date" value={dueDate} onChange={event => setDueDate(event.target.value)} /></label></div></div>
    <div className="zyt-row" style={{ justifyContent: 'flex-end', marginTop: 18 }}><Button type="button" variant="quiet" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!title.trim() || pending}>{pending ? 'Creating…' : 'Create issue'}</Button></div>
  </form></div>
}

export function CalendarScreen({ projectId }: { projectId?: string }) {
  const client = useQueryClient()
  const events = useQuery({ queryKey: ['calendar-events', projectId || 'all'], queryFn: () => getCalendarEvents(projectId) })
  const issues = useQuery({ queryKey: ['calendar-issues', projectId || 'all'], queryFn: async () => {
    if (projectId) return getProjectIssues(projectId)
    const projectList = await getProjects()
    const rows = await Promise.all(projectList.map(project => getProjectIssues(project.id)))
    return rows.flat()
  } })
  const [notice, setNotice] = useState('')
  const [selectedIssue, setSelectedIssue] = useState<Issue | null>(null)
  const [importing, setImporting] = useState(false)
  const download = useMutation({ mutationFn: () => exportCalendarIcs(projectId), onSuccess: source => {
    const file = new Blob([source], { type: 'text/calendar;charset=utf-8' })
    const url = URL.createObjectURL(file)
    const link = document.createElement('a')
    link.href = url
    link.download = 'zyt-calendar.ics'
    link.click()
    URL.revokeObjectURL(url)
    setNotice('Calendar export downloaded.')
  } })
  const upload = useMutation({ mutationFn: (source: string) => importCalendarIcs(source, projectId), onSuccess: async () => { setNotice('Calendar invitations imported.'); await client.invalidateQueries({ queryKey: ['calendar-events'] }); await client.invalidateQueries({ queryKey: ['meetings'] }) } })
  const timelineIssues = (issues.data || []).filter(issue => !projectId || issue.projectId === projectId)
  if (events.isPending || issues.isPending) return <AppShell wide><PageHeader eyebrow="Planning" title="Calendar" /><LoadingRows rows={5} /></AppShell>
  if (events.isError || issues.isError) return <AppShell><ErrorMessage message="Calendar information could not be loaded." retry={() => client.invalidateQueries({ queryKey: ['calendar-events'] })} /></AppShell>
  return <AppShell wide>
    <PageHeader eyebrow={projectId ? 'Project planning' : 'Workspace planning'} title="Calendar" description="Meetings, email invitations, and due dates on one shared schedule." actions={<><label className="zyt-button" style={{ cursor: 'pointer' }}><Icon name="calendarPlus" size={13} />Import ICS<input type="file" accept=".ics,text/calendar" hidden onChange={async event => { const file = event.target.files?.[0]; if (!file) return; setImporting(true); try { await upload.mutateAsync(await file.text()) } catch { setNotice('This calendar file could not be imported.') } finally { setImporting(false); event.target.value = '' } }} /></label><Button disabled={download.isPending} onClick={() => download.mutate()}><Icon name="arrow" size={13} />{download.isPending ? 'Exporting…' : 'Export ICS'}</Button></>} />
    {notice && <p className="zyt-badge zyt-badge-green" role="status">{importing ? 'Importing calendar…' : notice}</p>}
    {upload.isError && <ErrorMessage message="The ICS file could not be imported. Check its format and try again." />}
    <CalendarCanvas events={events.data} issues={timelineIssues} onPickIssue={setSelectedIssue} />
    <IssueDrawer issue={selectedIssue} onClose={() => setSelectedIssue(null)} />
  </AppShell>
}

function CalendarCanvas({ events, issues, loading, onPickIssue }: { events: CalendarEvent[]; issues: Issue[]; loading?: boolean; onPickIssue?: (issue: Issue) => void }) {
  const [month, setMonth] = useState(() => new Date())
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const start = new Date(first)
  start.setDate(1 - first.getDay())
  const days = Array.from({ length: 42 }, (_, index) => { const date = new Date(start); date.setDate(start.getDate() + index); return date })
  const eventItems = events.map(event => ({ date: event.startTime.slice(0, 10), title: event.title, kind: event.kind, id: event.id }))
  const issueItems = issues.filter(issue => issue.dueDate).map(issue => ({ date: issue.dueDate!.slice(0, 10), title: issue.title, kind: 'issue', id: issue.id }))
  const today = new Date().toISOString().slice(0, 10)
  return <Panel>
    <div className="zyt-panel-head"><Button size="small" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}><Icon name="chevron" size={12} /></Button><h2 className="zyt-panel-title" style={{ fontSize: 13 }}>{new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(month)}</h2><Button size="small" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}><Icon name="chevron" size={12} /></Button><span style={{ marginLeft: 'auto' }} className="zyt-row"><Badge tone="green">Meetings</Badge><Badge tone="amber">Due date</Badge></span></div>
    <div className="zyt-table-wrap"><div className="zyt-calendar">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => <div key={day} className="zyt-calendar-day" style={{ minHeight: 31, background: '#f4f5f0', color: 'var(--zyt-muted)', fontSize: 9, fontWeight: 700, textTransform: 'uppercase' }}>{day}</div>)}{days.map(date => {
      const iso = date.toISOString().slice(0, 10)
      const items = [...eventItems.filter(item => item.date === iso), ...issueItems.filter(item => item.date === iso)]
      return <div key={iso} className={`zyt-calendar-day ${date.getMonth() !== month.getMonth() ? 'is-muted' : ''} ${iso === today ? 'is-today' : ''}`}><span style={{ fontSize: 10, fontWeight: iso === today ? 700 : 500 }}>{date.getDate()}</span>{items.slice(0, 3).map(item => item.kind === 'issue' ? <button type="button" className="zyt-calendar-chip" key={item.id} onClick={() => { const issue = issues.find(row => row.id === item.id); if (issue) onPickIssue?.(issue) }} style={{ width: '100%', border: 0, textAlign: 'left', cursor: onPickIssue ? 'pointer' : 'default', background: '#f4eee0', color: 'var(--zyt-amber)' }}>{item.title}</button> : <span key={item.id} className="zyt-calendar-chip">{item.title}</span>)}{items.length > 3 && <span className="zyt-muted" style={{ fontSize: 8 }}>+{items.length - 3} more</span>}</div>
    })}</div></div>
    {loading && <div className="zyt-panel-body zyt-muted zyt-small">Loading calendar items…</div>}
  </Panel>
}

export function TimelineScreen() {
  const client = useQueryClient()
  const events = useQuery({ queryKey: ['calendar-events', 'all'], queryFn: () => getCalendarEvents() })
  const issues = useQuery({ queryKey: ['calendar-issues', 'all'], queryFn: async () => {
    const projectList = await getProjects()
    const rows = await Promise.all(projectList.map(project => getProjectIssues(project.id)))
    return rows.flat()
  } })
  if (events.isPending || issues.isPending) return <AppShell><PageHeader eyebrow="Planning" title="Timeline" /><LoadingRows rows={5} /></AppShell>
  if (events.isError || issues.isError) return <AppShell><ErrorMessage message="Timeline information could not be loaded." retry={() => client.invalidateQueries({ queryKey: ['calendar-events'] })} /></AppShell>
  return <AppShell>
    <PageHeader eyebrow="Planning" title="Timeline" description="See upcoming work and meetings in chronological order." actions={<Link to="/calendar" className="zyt-button"><Icon name="calendar" size={13} />Calendar</Link>} />
    <TimelineView issues={issues.data} events={events.data} />
  </AppShell>
}

function TimelineView({ issues, events }: { issues: Issue[]; events: CalendarEvent[] }) {
  const now = Date.now()
  const horizon = now + 90 * 24 * 60 * 60 * 1000
  const datedIssues = issues.filter(issue => issue.dueDate).map(issue => ({ id: issue.id, label: issue.title, date: new Date(issue.dueDate!), start: new Date(issue.createdAt), kind: 'issue' }))
  const datedEvents = events.map(event => ({ id: event.id, label: event.title, date: new Date(event.startTime), start: new Date(event.startTime), kind: event.kind }))
  const rows = [...datedIssues, ...datedEvents].filter(row => row.date.getTime() >= now - 7 * 864e5 && row.date.getTime() <= horizon).sort((a, b) => a.date.getTime() - b.date.getTime())
  if (!rows.length) return <Panel><EmptyState title="No dates on the timeline" description="Add due dates or connect a calendar to see the next 90 days of work." icon="activity" /></Panel>
  const min = Math.min(now - 7 * 864e5, ...rows.map(row => row.start.getTime()))
  const max = Math.max(horizon, ...rows.map(row => row.date.getTime()))
  return <Panel title="Next 90 days" meta={`${rows.length} scheduled items`}><div className="zyt-panel-body zyt-timeline">{rows.map(row => {
    const left = Math.max(0, ((row.start.getTime() - min) / (max - min)) * 100)
    const width = Math.max(2, ((row.date.getTime() - row.start.getTime()) / (max - min)) * 100)
    return <div className="zyt-timeline-row" key={`${row.kind}-${row.id}`}><div style={{ minWidth: 0 }}><span className="zyt-list-title" style={{ display: 'block' }}>{row.label}</span><span className="zyt-list-sub">{formatDate(row.date.toISOString(), { month: 'short', day: 'numeric' })} · {row.kind.replaceAll('_', ' ')}</span></div><div className="zyt-timeline-track"><span className="zyt-timeline-bar" style={{ left: `${Math.min(left, 98)}%`, width: `${Math.min(width, 100 - left)}%`, background: row.kind === 'issue' ? '#bd9b64' : '#78917b' }} /></div></div>
  })}</div></Panel>
}
