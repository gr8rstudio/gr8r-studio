import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createTeam, getActivity, getMailboxes, getMembers, getTeams, removeMember, saveMailbox, syncMailbox, updateMemberRole } from '../lib/api'
import type { Mailbox } from '../lib/api'
import { AppShell } from './app-shell'
import { Icon } from './icon'
import { Avatar, Badge, Button, EmptyState, ErrorMessage, formatDate, LoadingRows, PageHeader, Panel, StatusBadge } from './primitives'

export function MembersScreen() {
  const client = useQueryClient()
  const members = useQuery({ queryKey: ['members'], queryFn: getMembers })
  const changeRole = useMutation({ mutationFn: ({ userId, role }: { userId: string; role: 'admin' | 'member' | 'guest' }) => updateMemberRole(userId, role), onSuccess: () => client.invalidateQueries({ queryKey: ['members'] }) })
  const remove = useMutation({ mutationFn: removeMember, onSuccess: () => client.invalidateQueries({ queryKey: ['members'] }) })
  const [notice, setNotice] = useState('')
  const doRemove = (userId: string, name: string) => {
    if (window.confirm(`Remove ${name} from this workspace?`)) remove.mutate(userId, { onSuccess: () => setNotice(`${name} was removed from the workspace.`) })
  }
  return <AppShell>
    <PageHeader eyebrow="People" title="Members" description="Manage workspace access and keep teams connected." actions={<Button variant="primary" onClick={() => setNotice('Invite links are managed by your workspace administrator.')}>Invite member <Icon name="plus" size={14} /></Button>} />
    {notice && <div className="zyt-row zyt-badge zyt-badge-green" role="status" style={{ marginBottom: 12, minHeight: 30 }}>{notice}<button className="zyt-icon-button" style={{ marginLeft: 'auto' }} onClick={() => setNotice('')} aria-label="Dismiss"><Icon name="close" size={13} /></button></div>}
    <Panel title="Workspace access" meta={members.data ? `${members.data.length} people` : undefined}>
      {members.isPending ? <LoadingRows rows={5} /> : members.isError ? <div className="zyt-panel-body"><ErrorMessage message="Members could not be loaded." retry={() => client.invalidateQueries({ queryKey: ['members'] })} /></div> : members.data.length ? <div className="zyt-table-wrap"><table className="zyt-table"><thead><tr><th>Member</th><th>Team</th><th>Role</th><th>Access</th><th><span className="zyt-sr-only">Actions</span></th></tr></thead><tbody>{members.data.map(member => <tr key={member.userId}>
        <td><span className="zyt-row"><Avatar name={member.name} small /><span><b style={{ display: 'block', fontSize: 11 }}>{member.name}</b><span className="zyt-list-sub">{member.email}</span></span></span></td>
        <td className="zyt-muted">{member.teamId || '—'}</td>
        <td><select className="zyt-select" style={{ width: 112, minHeight: 28 }} value={member.role.toLowerCase()} disabled={changeRole.isPending} onChange={event => changeRole.mutate({ userId: member.userId, role: event.target.value as 'admin' | 'member' | 'guest' })} aria-label={`Role for ${member.name}`}><option value="admin">Admin</option><option value="member">Member</option><option value="guest">Guest</option></select></td>
        <td><Badge tone="green">Active</Badge></td>
        <td style={{ textAlign: 'right' }}><Button variant="quiet" size="small" disabled={remove.isPending} onClick={() => doRemove(member.userId, member.name)}>Remove</Button></td>
      </tr>)}</tbody></table></div> : <EmptyState title="No members yet" description="Invite your collaborators to work together in this workspace." icon="members" />}
    </Panel>
  </AppShell>
}

export function TeamsScreen() {
  const client = useQueryClient()
  const teams = useQuery({ queryKey: ['teams'], queryFn: getTeams })
  const [createOpen, setCreateOpen] = useState(false)
  const create = useMutation({ mutationFn: createTeam, onSuccess: async () => { setCreateOpen(false); await client.invalidateQueries({ queryKey: ['teams'] }) } })
  return <AppShell>
    <PageHeader eyebrow="People" title="Teams" description="A directory for the groups doing the work." actions={<Button variant="primary" onClick={() => setCreateOpen(value => !value)}><Icon name="plus" size={14} />New team</Button>} />
    {teams.isPending ? <LoadingRows rows={4} /> : teams.isError ? <ErrorMessage message="Teams could not be loaded." retry={() => client.invalidateQueries({ queryKey: ['teams'] })} /> : <div className="zyt-grid zyt-grid-3">{teams.data.map((team, index) => <Panel key={team.id}>
      <div className="zyt-panel-body"><div className="zyt-row zyt-row-between"><span className="zyt-workspace-mark" style={{ background: ['#e1e9df', '#f1e8dd', '#e4ebee', '#e9e5ef'][index % 4], color: ['#35543d', '#8a6036', '#476276', '#695b7b'][index % 4] }}>{team.key.slice(0, 2).toUpperCase()}</span><Badge>{team.key}</Badge></div><h2 style={{ margin: '17px 0 5px', fontFamily: 'Manrope, sans-serif', fontSize: 16, letterSpacing: '-.04em' }}>{team.name}</h2><p className="zyt-muted zyt-small" style={{ minHeight: 30, margin: 0 }}>{team.description || 'A workspace team.'}</p><div className="zyt-divider" style={{ margin: '14px 0' }} /><div className="zyt-row zyt-row-between"><span className="zyt-muted zyt-small">Workspace group</span><Icon name="arrow" size={13} /></div></div>
    </Panel>)}{!teams.data.length && <Panel><EmptyState title="No teams yet" description="Create a team to group projects and members." icon="team" /></Panel>}</div>}
    {createOpen && <TeamForm pending={create.isPending} onClose={() => setCreateOpen(false)} onSubmit={input => create.mutate(input)} />}
  </AppShell>
}

function TeamForm({ pending, onClose, onSubmit }: { pending: boolean; onClose: () => void; onSubmit: (input: { name: string; key: string; description?: string }) => void }) {
  const [name, setName] = useState('')
  const [key, setKey] = useState('')
  const [description, setDescription] = useState('')
  return <div className="zyt-modal-backdrop" role="presentation" onMouseDown={event => { if (event.currentTarget === event.target) onClose() }}><form className="zyt-modal" role="dialog" aria-modal="true" aria-labelledby="team-form-title" onSubmit={event => { event.preventDefault(); if (name.trim() && key.trim()) onSubmit({ name: name.trim(), key: key.trim().toUpperCase(), description }) }}>
    <div className="zyt-row zyt-row-between" style={{ marginBottom: 16 }}><h2 id="team-form-title" className="zyt-panel-title" style={{ fontSize: 16 }}>Create team</h2><button type="button" className="zyt-icon-button" onClick={onClose} aria-label="Close"><Icon name="close" /></button></div>
    <div className="zyt-stack"><label className="zyt-field">Team name<input className="zyt-input" required value={name} onChange={event => { setName(event.target.value); if (!key) setKey(event.target.value.replace(/[^a-z0-9]/gi, '').slice(0, 5).toUpperCase()) }} /></label><label className="zyt-field">Team key<input className="zyt-input" required maxLength={8} value={key} onChange={event => setKey(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} /></label><label className="zyt-field">Description<textarea className="zyt-textarea" value={description} onChange={event => setDescription(event.target.value)} /></label></div>
    <div className="zyt-row" style={{ justifyContent: 'flex-end', marginTop: 17 }}><Button type="button" variant="quiet" onClick={onClose}>Cancel</Button><Button variant="primary" disabled={pending || !name.trim() || !key.trim()}>{pending ? 'Saving…' : 'Create team'}</Button></div>
  </form></div>
}

export function ActivityScreen() {
  const client = useQueryClient()
  const query = useQuery({ queryKey: ['activity'], queryFn: getActivity })
  const [kind, setKind] = useState('all')
  const runs = (query.data || []).filter(run => kind === 'all' || run.runKind === kind).sort((a, b) => b.startedAt.localeCompare(a.startedAt))
  const kinds = [...new Set((query.data || []).map(run => run.runKind))]
  return <AppShell>
    <PageHeader eyebrow="Operations" title="Activity" description="A clear record of workspace changes and autonomous jobs." />
    <div className="zyt-view-tabs" role="tablist" aria-label="Filter activity"><button className="zyt-view-tab" aria-current={kind === 'all' ? 'page' : undefined} onClick={() => setKind('all')}>All activity</button>{kinds.map(value => <button key={value} className="zyt-view-tab" aria-current={kind === value ? 'page' : undefined} onClick={() => setKind(value)}>{value.replaceAll('_', ' ')}</button>)}</div>
    <Panel title="Recent runs" meta={`${runs.length} entries`}>
      {query.isPending ? <LoadingRows /> : query.isError ? <div className="zyt-panel-body"><ErrorMessage message="Activity could not be loaded." retry={() => client.invalidateQueries({ queryKey: ['activity'] })} /></div> : runs.length ? <div className="zyt-list">{runs.map(run => <article key={run.id} className="zyt-list-row" style={{ minHeight: 68 }}><span className={`zyt-workspace-mark`} style={{ width: 29, height: 29, borderRadius: 8, background: run.status === 'success' ? '#e5eee3' : '#f5e9e6', color: run.status === 'success' ? 'var(--zyt-green)' : 'var(--zyt-red)' }}><Icon name={run.status === 'success' ? 'check' : 'warning'} size={14} /></span><span style={{ minWidth: 0, flex: 1 }}><span className="zyt-row"><b className="zyt-list-title">{run.summary}</b><StatusBadge status={run.status} /></span><span className="zyt-list-sub">{run.runKind.replaceAll('_', ' ')} · Started {formatDate(run.startedAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span></span><span className="zyt-muted zyt-small">{run.finishedAt ? `Finished ${formatDate(run.finishedAt, { hour: 'numeric', minute: '2-digit' })}` : 'In progress'}</span></article>)}</div> : <EmptyState title="No activity yet" description="Agent runs and workspace changes will be recorded here." icon="activity" />}
    </Panel>
  </AppShell>
}

export function MailboxesScreen() {
  const client = useQueryClient()
  const mailboxes = useQuery({ queryKey: ['mailboxes'], queryFn: getMailboxes })
  const [formOpen, setFormOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const save = useMutation({ mutationFn: saveMailbox, onSuccess: async () => { setFormOpen(false); setNotice('Mailbox saved.'); await client.invalidateQueries({ queryKey: ['mailboxes'] }) } })
  const sync = useMutation({ mutationFn: syncMailbox, onSuccess: async (_result, mailboxId) => { setNotice('Mailbox sync finished.'); await client.invalidateQueries({ queryKey: ['mailboxes'] }); await client.invalidateQueries({ queryKey: ['inbox'] }) } })
  return <AppShell>
    <PageHeader eyebrow="Email monitoring" title="Mailboxes" description="Connect custom-domain or Lark-hosted mail through standard IMAP and SMTP." actions={<Button variant="primary" onClick={() => setFormOpen(value => !value)}><Icon name="plus" size={14} />Add mailbox</Button>} />
    {notice && <div className="zyt-row zyt-badge zyt-badge-green" role="status" style={{ marginBottom: 12, minHeight: 30 }}>{notice}<button className="zyt-icon-button" style={{ marginLeft: 'auto' }} onClick={() => setNotice('')} aria-label="Dismiss"><Icon name="close" size={13} /></button></div>}
    {formOpen && <MailboxForm pending={save.isPending} onCancel={() => setFormOpen(false)} onSubmit={input => save.mutate(input)} />}
    {mailboxes.isPending ? <LoadingRows rows={3} /> : mailboxes.isError ? <ErrorMessage message="Mailbox settings could not be loaded." retry={() => client.invalidateQueries({ queryKey: ['mailboxes'] })} /> : mailboxes.data.length ? <div className="zyt-stack">{mailboxes.data.map(mailbox => <MailboxCard key={mailbox.id} mailbox={mailbox} syncing={sync.isPending && sync.variables === mailbox.id} onSync={() => sync.mutate(mailbox.id)} />)}</div> : <Panel><EmptyState title="No mailboxes connected" description="Connect an IMAP and SMTP mailbox to start email triage and calendar invitation sync." icon="mail" action={<Button variant="primary" size="small" onClick={() => setFormOpen(true)}>Add mailbox</Button>} /></Panel>}
    <div className="zyt-row" style={{ marginTop: 15, alignItems: 'flex-start', color: 'var(--zyt-muted)', fontSize: 10 }}><Icon name="settings" size={14} /><span>Passwords are encrypted before storage. ZYT uses standard IMAP and SMTP connections and does not require a provider platform API.</span></div>
  </AppShell>
}

function MailboxCard({ mailbox, syncing, onSync }: { mailbox: Mailbox; syncing: boolean; onSync: () => void }) {
  return <Panel>
    <div className="zyt-panel-body">
      <div className="zyt-row zyt-row-between" style={{ alignItems: 'flex-start' }}><div className="zyt-row" style={{ alignItems: 'flex-start' }}><span className="zyt-workspace-mark" style={{ width: 38, height: 38, borderRadius: 10, background: '#e7eee4' }}><Icon name="mail" /></span><span><b style={{ display: 'block', fontFamily: 'Manrope, sans-serif', fontSize: 14 }}>{mailbox.label}</b><span className="zyt-list-sub">{mailbox.emailAddress}</span></span></div><div className="zyt-row"><Badge tone={mailbox.isActive ? 'green' : 'neutral'}>{mailbox.isActive ? 'Active' : 'Paused'}</Badge><Button size="small" disabled={syncing || !mailbox.isActive} onClick={onSync}>{syncing ? 'Syncing…' : 'Sync now'}</Button></div></div>
      <div className="zyt-divider" style={{ margin: '15px 0' }} /><div className="zyt-row" style={{ flexWrap: 'wrap', gap: 7 }}><Badge tone={mailbox.autoCreateIssue ? 'blue' : 'neutral'}>Auto-create issues {mailbox.autoCreateIssue ? 'on' : 'off'}</Badge><Badge tone={mailbox.autoSyncSchedule ? 'blue' : 'neutral'}>Calendar sync {mailbox.autoSyncSchedule ? 'on' : 'off'}</Badge><Badge tone={mailbox.autoDraftReply ? 'blue' : 'neutral'}>Draft replies {mailbox.autoDraftReply ? 'on' : 'off'}</Badge><span className="zyt-muted zyt-small" style={{ marginLeft: 'auto' }}>Last sync {formatDate(mailbox.lastSyncedAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span></div>
    </div>
  </Panel>
}

function MailboxForm({ pending, onCancel, onSubmit }: { pending: boolean; onCancel: () => void; onSubmit: (input: Parameters<typeof saveMailbox>[0]) => void }) {
  const [label, setLabel] = useState('')
  const [emailAddress, setEmailAddress] = useState('')
  const [imapHost, setImapHost] = useState('imap.example.com')
  const [imapPort, setImapPort] = useState('993')
  const [imapSecure, setImapSecure] = useState(true)
  const [smtpHost, setSmtpHost] = useState('smtp.example.com')
  const [smtpPort, setSmtpPort] = useState('465')
  const [smtpSecure, setSmtpSecure] = useState(true)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [autoCreateIssue, setAutoCreateIssue] = useState(true)
  const [autoSyncSchedule, setAutoSyncSchedule] = useState(true)
  const [autoDraftReply, setAutoDraftReply] = useState(true)
  return <Panel title="Connect a mailbox" meta="Credentials are encrypted before they are stored">
    <form className="zyt-panel-body zyt-stack" onSubmit={event => { event.preventDefault(); onSubmit({ label, emailAddress, imapHost, imapPort: Number(imapPort), imapSecure, smtpHost, smtpPort: Number(smtpPort), smtpSecure, username, password, autoCreateIssue, autoSyncSchedule, autoDraftReply }) }}>
      <div className="zyt-grid" style={{ gridTemplateColumns: '1fr 1fr' }}><label className="zyt-field">Mailbox label<input className="zyt-input" required value={label} onChange={event => setLabel(event.target.value)} placeholder="Operations inbox" /></label><label className="zyt-field">Email address<input className="zyt-input" type="email" required value={emailAddress} onChange={event => setEmailAddress(event.target.value)} placeholder="ops@example.com" /></label></div>
      <div className="zyt-divider" />
      <div className="zyt-grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) 90px auto' }}><label className="zyt-field">IMAP host<input className="zyt-input" required value={imapHost} onChange={event => setImapHost(event.target.value)} /></label><label className="zyt-field">Port<input className="zyt-input" type="number" min="1" max="65535" required value={imapPort} onChange={event => setImapPort(event.target.value)} /></label><label className="zyt-checkbox" style={{ alignSelf: 'end', paddingBottom: 10 }}><input type="checkbox" checked={imapSecure} onChange={event => setImapSecure(event.target.checked)} />TLS</label></div>
      <div className="zyt-grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) 90px auto' }}><label className="zyt-field">SMTP host<input className="zyt-input" required value={smtpHost} onChange={event => setSmtpHost(event.target.value)} /></label><label className="zyt-field">Port<input className="zyt-input" type="number" min="1" max="65535" required value={smtpPort} onChange={event => setSmtpPort(event.target.value)} /></label><label className="zyt-checkbox" style={{ alignSelf: 'end', paddingBottom: 10 }}><input type="checkbox" checked={smtpSecure} onChange={event => setSmtpSecure(event.target.checked)} />TLS</label></div>
      <div className="zyt-grid" style={{ gridTemplateColumns: '1fr 1fr' }}><label className="zyt-field">Username<input className="zyt-input" required value={username} onChange={event => setUsername(event.target.value)} /></label><label className="zyt-field">App password<input className="zyt-input" type="password" required autoComplete="new-password" value={password} onChange={event => setPassword(event.target.value)} /></label></div>
      <div className="zyt-divider" />
      <div className="zyt-grid zyt-grid-3"><label className="zyt-checkbox"><input type="checkbox" checked={autoCreateIssue} onChange={event => setAutoCreateIssue(event.target.checked)} />Create issues from actionable email</label><label className="zyt-checkbox"><input type="checkbox" checked={autoSyncSchedule} onChange={event => setAutoSyncSchedule(event.target.checked)} />Import meeting invitations</label><label className="zyt-checkbox"><input type="checkbox" checked={autoDraftReply} onChange={event => setAutoDraftReply(event.target.checked)} />Prepare reply drafts</label></div>
      <p className="zyt-muted zyt-small" style={{ margin: 0 }}>Reply drafts are never sent automatically. A workspace member confirms each send.</p>
      <div className="zyt-row" style={{ justifyContent: 'flex-end' }}><Button type="button" variant="quiet" onClick={onCancel}>Cancel</Button><Button variant="primary" disabled={pending || !label || !emailAddress || !username || !password}>{pending ? 'Saving…' : 'Save mailbox'}</Button></div>
    </form>
  </Panel>
}

export function SettingsScreen() {
  return <AppShell>
    <PageHeader eyebrow="Workspace" title="Settings" description="The configuration behind your workspace and automations." />
    <div className="zyt-grid zyt-grid-2">
      <Panel title="Workspace profile"><div className="zyt-panel-body zyt-stack"><label className="zyt-field">Workspace name<input className="zyt-input" value="ZYT Workspace" readOnly /></label><label className="zyt-field">Application<input className="zyt-input" value="ZYT Autopilot" readOnly /></label><div className="zyt-row"><Badge tone="green">PostgreSQL backed</Badge><Badge>Workspace-scoped access</Badge></div></div></Panel>
      <Panel title="Email and AI"><div className="zyt-panel-body zyt-stack"><div className="zyt-row"><span className="zyt-workspace-mark"><Icon name="mail" /></span><span><b style={{ display: 'block', fontSize: 11 }}>Mailbox monitoring</b><span className="zyt-list-sub">Configure protocol access from mailbox settings.</span></span></div><div className="zyt-divider" /><div className="zyt-row"><span className="zyt-workspace-mark" style={{ background: '#f0ebdf', color: 'var(--zyt-amber)' }}><Icon name="spark" /></span><span><b style={{ display: 'block', fontSize: 11 }}>Agent provider</b><span className="zyt-list-sub">OpenAI-compatible model settings are managed in server environment.</span></span></div></div></Panel>
      <Panel title="Connected services"><div className="zyt-panel-body zyt-stack"><div className="zyt-row zyt-row-between"><span className="zyt-muted zyt-small">Job storage</span><b style={{ fontSize: 11 }}>PostgreSQL · pg-boss</b></div><div className="zyt-row zyt-row-between"><span className="zyt-muted zyt-small">Email protocol</span><b style={{ fontSize: 11 }}>IMAP / SMTP</b></div><div className="zyt-row zyt-row-between"><span className="zyt-muted zyt-small">Calendar format</span><b style={{ fontSize: 11 }}>iCalendar (ICS)</b></div></div></Panel>
      <Panel title="Security"><div className="zyt-panel-body"><p className="zyt-muted zyt-small" style={{ marginTop: 0, lineHeight: 1.7 }}>Mailbox credentials are stored encrypted. Access to workspace records is limited by membership and role. Reply drafts require a member action before sending.</p><Badge tone="green">Protected by workspace membership</Badge></div></Panel>
    </div>
  </AppShell>
}
