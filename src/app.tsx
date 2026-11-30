import { createContext, useContext, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createRootRoute, createRoute, createRouter, Link, Outlet, useLocation, useParams, useSearch } from '@tanstack/react-router';
import { createColumnHelper, flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { authClient } from './lib/auth-client';
import { Icon, type IconName } from './components/icon';
import {
  type AgentRun,
  type EmailMessage,
  type Issue,
  type IssuePriority,
  type IssueStatus,
  type Meeting,
  type Project,
  type ProjectView,
  type WorkspaceData,
} from './data/fixtures';
import { useWorkspace } from './workspace';

const IssueDrawerContext = createContext<(issueId: string) => void>(() => undefined);
const EmailDrawerContext = createContext<(emailId: string) => void>(() => undefined);
const SearchContext = createContext('');

const statusLabel: Record<IssueStatus, string> = {
  backlog: 'Backlog',
  todo: 'To do',
  in_progress: 'In progress',
  in_review: 'In review',
  done: 'Done',
};

const statusOrder: IssueStatus[] = ['todo', 'in_progress', 'in_review', 'done'];
type QuickCreateKind = 'project' | 'team' | 'member';
const viewOptions: { value: ProjectView; label: string; icon: IconName }[] = [
  { value: 'board', label: 'Board', icon: 'folder' },
  { value: 'list', label: 'List', icon: 'list' },
  { value: 'table', label: 'Table', icon: 'table' },
  { value: 'calendar', label: 'Calendar', icon: 'calendar' },
  { value: 'timeline', label: 'Timeline', icon: 'timeline' },
];

function useSearchTerm() {
  return useContext(SearchContext).trim().toLowerCase();
}

function useOpenIssue() {
  return useContext(IssueDrawerContext);
}

function useOpenEmail() {
  return useContext(EmailDrawerContext);
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0])
    .join('')
    .toUpperCase();
}

function dateLabel(value?: string | null, options?: Intl.DateTimeFormatOptions) {
  if (!value) return 'No date';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'No date';
  return new Intl.DateTimeFormat('en', options ?? { month: 'short', day: 'numeric' }).format(date);
}

function timeLabel(value: string) {
  return new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(new Date(value));
}

function Status({ status }: { status: IssueStatus }) {
  return (
    <span className={`status status-${status}`}>
      <span className="status-mark" />
      {statusLabel[status]}
    </span>
  );
}

function Priority({ priority }: { priority: IssuePriority }) {
  return (
    <span className={`priority priority-${priority}`}>
      <i />
      {priority}
    </span>
  );
}

function Avatar({ name, small = false }: { name: string; small?: boolean }) {
  const palette = ['avatar-sage', 'avatar-ochre', 'avatar-rose', 'avatar-slate', 'avatar-blue'];
  const index = [...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % palette.length;
  return (
    <span className={`avatar ${palette[index]} ${small ? 'avatar-small' : ''}`} title={name}>
      {initials(name)}
    </span>
  );
}

function MemberName({ memberId, compact = false }: { memberId?: string | null; compact?: boolean }) {
  const { data } = useWorkspace();
  const member = data.members.find(item => item.id === memberId);
  if (!member) return <span className="muted">Unassigned</span>;
  return (
    <span className="member-name">
      <Avatar name={member.name} small />
      {compact ? member.name.split(' ')[0] : member.name}
    </span>
  );
}

function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p className="page-description">{description}</p>}
      </div>
      {actions && <div className="header-actions">{actions}</div>}
    </header>
  );
}

function Button({
  children,
  onClick,
  kind = 'secondary',
  icon,
  type = 'button',
  disabled = false,
  className = '',
}: {
  children: ReactNode;
  onClick?: () => void;
  kind?: 'primary' | 'secondary' | 'ghost';
  icon?: IconName;
  type?: 'button' | 'submit';
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button className={`button button-${kind} ${className}`} onClick={onClick} type={type} disabled={disabled}>
      {icon && <Icon name={icon} size={16} />}
      {children}
    </button>
  );
}

function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`panel ${className}`}>{children}</section>;
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="empty-state">
      <span className="empty-orbit">
        <Icon name="spark" size={19} />
      </span>
      <h3>{title}</h3>
      <p>{detail}</p>
    </div>
  );
}

function RootFrame() {
  const pathname = useLocation({ select: location => location.pathname });
  if (pathname === '/login') return <Outlet />;
  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}

function AppShell({ children }: { children: ReactNode }) {
  const { data, source, connectionIssue, currentMemberId } = useWorkspace();
  const [search, setSearch] = useState('');
  const [newIssueOpen, setNewIssueOpen] = useState(false);
  const [quickCreate, setQuickCreate] = useState<QuickCreateKind | null>(null);
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const [selectedEmailId, setSelectedEmailId] = useState<string | null>(null);
  const pathname = useLocation({ select: location => location.pathname });
  const section = pathname.startsWith('/projects/') ? 'Projects' : pathname.slice(1).replaceAll('-', ' ') || 'Home';
  const selectedIssue = data.issues.find(issue => issue.id === selectedIssueId) ?? null;
  const selectedEmail = data.emails.find(email => email.id === selectedEmailId) ?? null;
  const openIssueCount = data.issues.filter(issue => issue.status !== 'done').length;
  const movingIssueCount = data.issues.filter(issue => issue.status === 'in_progress' || issue.status === 'in_review').length;
  const workspaceHealth = openIssueCount ? Math.round((movingIssueCount / openIssueCount) * 100) : 100;

  return (
    <IssueDrawerContext.Provider value={id => (id === 'new' ? setNewIssueOpen(true) : setSelectedIssueId(id))}>
      <EmailDrawerContext.Provider value={setSelectedEmailId}>
        <SearchContext.Provider value={search}>
          <div className="app-shell">
            <aside className="sidebar">
              <div className="sidebar-top">
                <Link to="/" className="brand-lockup" aria-label="ZYT Workspace home">
                  <span className="brand-mark">z</span>
                  <span className="brand-word">
                    zyt<span>.</span>
                  </span>
                </Link>
                <div className="workspace-switch" aria-label="Current workspace">
                  <span className="workspace-avatar">{data.workspace.name.slice(0, 1)}</span>
                  <span className="workspace-name">
                    <strong>{data.workspace.name}</strong>
                    <small>Workspace</small>
                  </span>
                  <span className="switch-chevron">⌄</span>
                </div>
              </div>

              <nav className="side-nav" aria-label="Workspace navigation">
                <div className="nav-section-label">Workspace</div>
                <SideLink to="/" label="Home" icon="home" />
                <SideLink to="/inbox" label="Inbox" icon="inbox" count={data.emails.filter(email => !email.readAt).length} />
                <SideLink to="/my-tasks" label="My tasks" icon="check" />
                <SideLink to="/meetings" label="Meetings" icon="calendar" />
                <SideLink to="/mailboxes" label="Mailboxes" icon="mail" />
                <div className="nav-section-heading">
                  <span className="nav-section-label">Projects</span>
                  <button type="button" className="icon-button" aria-label="Add a project" onClick={() => setQuickCreate('project')}>
                    <Icon name="plus" size={14} />
                  </button>
                </div>
                {data.projects.slice(0, 4).map(project => (
                  <Link
                    key={project.id}
                    to="/projects/$projectId"
                    params={{ projectId: project.id }}
                    search={{ view: project.defaultView }}
                    activeOptions={{ includeSearch: false }}
                    className="nav-item nav-project"
                    activeProps={{ className: 'nav-item nav-project is-active' }}
                  >
                    <span className={`project-dot project-dot-${project.key.toLowerCase()}`} />
                    <span className="nav-project-name">{project.name}</span>
                    <span className="project-count">{data.issues.filter(issue => issue.projectId === project.id && issue.status !== 'done').length}</span>
                  </Link>
                ))}
                <SideLink to="/members" label="Members" icon="users" />
                <SideLink to="/teams" label="Teams" icon="team" />
                <SideLink to="/activity" label="Activity" icon="activity" />
              </nav>

              <div className="sidebar-bottom">
                <div className="sidebar-progress">
                  <div className="progress-heading">
                    <span>Workspace health</span>
                    <strong>{workspaceHealth}%</strong>
                  </div>
                  <div className="progress-track">
                    <span style={{ width: `${workspaceHealth}%` }} />
                  </div>
                  <small>
                    {movingIssueCount} of {openIssueCount} open items moving
                  </small>
                </div>
                <button className="user-card" type="button" onClick={() => void authClient.signOut().then(() => window.location.reload())} title="Sign out">
                  <Avatar name={data.members.find(member => member.id === currentMemberId)?.name ?? 'Amina Rahman'} />
                  <span>
                    <strong>{data.members.find(member => member.id === currentMemberId)?.name ?? 'Amina Rahman'}</strong>
                    <small>Sign out</small>
                  </span>
                  <Icon name="more" size={17} />
                </button>
              </div>
            </aside>

            <main className="main-shell" id="main-content">
              <div className="topbar">
                <div className="breadcrumb">
                  <span>{data.workspace.name}</span>
                  <Icon name="chevron" size={13} />
                  <strong>{section.charAt(0).toUpperCase() + section.slice(1)}</strong>
                </div>
                <div className="topbar-actions">
                  <label className="search-box">
                    <Icon name="search" size={16} />
                    <input aria-label="Search workspace" placeholder="Search anything" value={search} onChange={event => setSearch(event.target.value)} />
                    <kbd>⌘ K</kbd>
                  </label>
                  <Link to="/activity" className="icon-button notification-button" aria-label="Automation activity">
                    <span className="notification-dot" />
                    <Icon name="activity" size={17} />
                  </Link>
                  <Button kind="primary" icon="plus" onClick={() => setNewIssueOpen(true)}>
                    New issue
                  </Button>
                </div>
              </div>

              {source === 'preview' && (
                <div className="preview-banner" role="status">
                  <span className="preview-indicator" />
                  <span>
                    <strong>Local preview</strong> · changes stay in this browser{connectionIssue ? ` · ${connectionIssue}` : ''}
                  </span>
                  <Link to="/login" className="banner-link">
                    Sign in to sync <Icon name="arrow" size={14} />
                  </Link>
                </div>
              )}

              <div className="page-content">{children}</div>
            </main>
            {newIssueOpen && <CreateIssueDialog onClose={() => setNewIssueOpen(false)} />}
            {quickCreate && <QuickCreateDialog kind={quickCreate} onClose={() => setQuickCreate(null)} />}
            {selectedIssue && <IssueDrawer issue={selectedIssue} onClose={() => setSelectedIssueId(null)} />}
            {selectedEmail && <EmailDrawer email={selectedEmail} onClose={() => setSelectedEmailId(null)} />}
          </div>
        </SearchContext.Provider>
      </EmailDrawerContext.Provider>
    </IssueDrawerContext.Provider>
  );
}

function SideLink({ to, label, icon, count }: { to: string; label: string; icon: IconName; count?: number }) {
  return (
    <Link to={to} className="nav-item" activeProps={{ className: 'nav-item is-active' }}>
      <Icon name={icon} size={16} />
      <span>{label}</span>
      {count ? <span className="nav-count">{count}</span> : null}
    </Link>
  );
}

function HomePage() {
  const { data, currentMemberId } = useWorkspace();
  const openIssue = useOpenIssue();
  const member = data.members.find(item => item.id === currentMemberId) ?? data.members[0];
  const openIssues = data.issues.filter(issue => issue.status !== 'done');
  const dueSoon = openIssues.filter(issue => issue.dueDate && new Date(issue.dueDate).getTime() < Date.now() + 7 * 86400000).slice(0, 5);
  const upcoming = [...data.meetings].sort((a, b) => a.startsAt.localeCompare(b.startsAt)).slice(0, 3);
  const unread = data.emails.filter(email => !email.readAt).length;

  return (
    <>
      <PageHeader
        eyebrow={new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date())}
        title={`Good morning${member ? `, ${member.name.split(' ')[0]}` : ''}.`}
        description="Here’s what needs your attention this week."
        actions={
          <Link to="/meetings" className="button button-secondary">
            <Icon name="calendar" size={16} />
            Open calendar
          </Link>
        }
      />
      <div className="metric-grid">
        <Metric label="Open issues" value={openIssues.length.toString()} note="Across your projects" icon="check" tone="sage" />
        <Metric label="Due this week" value={dueSoon.length.toString().padStart(2, '0')} note="A couple need a review" icon="clock" tone="amber" />
        <Metric label="Upcoming meetings" value={upcoming.length.toString().padStart(2, '0')} note="Next one in 3 hours" icon="calendar" tone="blue" />
        <Metric label="Unread mail" value={unread.toString().padStart(2, '0')} note="Triage is up to date" icon="inbox" tone="rose" />
      </div>
      <div className="home-grid">
        <Panel className="focus-panel">
          <PanelHeading
            eyebrow="Your focus"
            title="Due soon"
            action={
              <Link to="/my-tasks" className="text-link">
                View all <Icon name="arrow" size={14} />
              </Link>
            }
          />
          {dueSoon.length ? (
            <div className="issue-list">
              {dueSoon.map(issue => (
                <IssueRow key={issue.id} issue={issue} onClick={() => openIssue(issue.id)} />
              ))}
            </div>
          ) : (
            <EmptyState title="Nothing due soon" detail="Your current work is in good shape." />
          )}
        </Panel>
        <Panel className="next-panel">
          <PanelHeading
            eyebrow="On the calendar"
            title="Coming up"
            action={
              <Link to="/meetings" className="text-link">
                All meetings <Icon name="arrow" size={14} />
              </Link>
            }
          />
          <div className="meeting-list">
            {upcoming.map(meeting => (
              <MeetingRow key={meeting.id} meeting={meeting} />
            ))}
          </div>
          <div className="panel-divider" />
          <div className="mail-nudge">
            <span className="mail-nudge-icon">
              <Icon name="mail" size={17} />
            </span>
            <div>
              <strong>{unread} messages in your inbox</strong>
              <small>One draft is ready for your approval</small>
            </div>
            <Link to="/inbox" className="round-link" aria-label="Open inbox">
              <Icon name="arrow" size={15} />
            </Link>
          </div>
        </Panel>
      </div>
      <Panel className="project-strip">
        <PanelHeading
          eyebrow="Project pulse"
          title="Work in motion"
          action={
            <Link
              to="/projects/$projectId"
              params={{ projectId: data.projects[0]?.id ?? 'project-workspace' }}
              search={{ view: 'board' }}
              className="text-link"
            >
              Open project <Icon name="arrow" size={14} />
            </Link>
          }
        />
        <div className="project-pulse-grid">
          {data.projects.map(project => {
            const projectIssues = data.issues.filter(issue => issue.projectId === project.id);
            const done = projectIssues.filter(issue => issue.status === 'done').length;
            const pct = projectIssues.length ? Math.round((done / projectIssues.length) * 100) : 0;
            return (
              <article className="project-pulse" key={project.id}>
                <div className="project-pulse-title">
                  <span className={`project-dot project-dot-${project.key.toLowerCase()}`} />
                  <div>
                    <strong>{project.name}</strong>
                    <small>
                      {project.key} · {project.status}
                    </small>
                  </div>
                  <span className="pulse-percent">{pct}%</span>
                </div>
                <div className="progress-track">
                  <span style={{ width: `${pct || 12}%` }} />
                </div>
                <small>
                  {projectIssues.filter(issue => issue.status !== 'done').length} open issues · target {dateLabel(project.targetDate)}
                </small>
              </article>
            );
          })}
        </div>
      </Panel>
    </>
  );
}

function Metric({ label, value, note, icon, tone }: { label: string; value: string; note: string; icon: IconName; tone: string }) {
  return (
    <div className={`metric-card metric-${tone}`}>
      <div className="metric-top">
        <span>{label}</span>
        <span className="metric-icon">
          <Icon name={icon} size={16} />
        </span>
      </div>
      <strong className="metric-value">{value}</strong>
      <small>{note}</small>
    </div>
  );
}

function PanelHeading({ eyebrow, title, action }: { eyebrow?: string; title: string; action?: ReactNode }) {
  return (
    <div className="panel-heading">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h2>{title}</h2>
      </div>
      {action}
    </div>
  );
}

function IssueRow({ issue, onClick }: { issue: Issue; onClick: () => void }) {
  return (
    <button type="button" className="issue-row" onClick={onClick}>
      <span className="issue-id">{issue.identifier}</span>
      <span className="issue-row-title">{issue.title}</span>
      <Priority priority={issue.priority} />
      <span className="due-date">
        <Icon name="calendar" size={13} />
        {dateLabel(issue.dueDate)}
      </span>
      <MemberName memberId={issue.assigneeId} compact />
    </button>
  );
}

function MeetingRow({ meeting }: { meeting: Meeting }) {
  const { data } = useWorkspace();
  const project = data.projects.find(item => item.id === meeting.projectId);
  return (
    <article className="meeting-row">
      <div className="meeting-date">
        <strong>{new Date(meeting.startsAt).getDate()}</strong>
        <small>{new Intl.DateTimeFormat('en', { month: 'short' }).format(new Date(meeting.startsAt))}</small>
      </div>
      <div className="meeting-detail">
        <strong>{meeting.title}</strong>
        <small>
          {timeLabel(meeting.startsAt)} · {project?.name ?? 'Workspace'}
        </small>
      </div>
      <div className="attendee-stack">
        {meeting.attendees.slice(0, 3).map(name => (
          <Avatar key={name} name={name} small />
        ))}
      </div>
    </article>
  );
}

function InboxPage() {
  const { data, sendDraft, dismissDraft, source } = useWorkspace();
  const openEmail = useOpenEmail();
  const term = useSearchTerm();
  const [showAll, setShowAll] = useState(false);
  const messages = data.emails.filter(
    email => (showAll || !email.readAt) && `${email.subject} ${email.fromAddress} ${email.bodyText}`.toLowerCase().includes(term),
  );
  return (
    <>
      <PageHeader
        eyebrow="Mail monitor"
        title="Inbox"
        description="Email triage, meeting invitations, and drafts for your workspace."
        actions={
          <Link to="/mailboxes" className="button button-secondary">
            <Icon name="settings" size={16} />
            Mailbox settings
          </Link>
        }
      />
      <div className="inbox-toolbar">
        <div className="segmented">
          <button className={!showAll ? 'selected' : ''} type="button" onClick={() => setShowAll(false)}>
            Needs attention <span>{data.emails.filter(email => !email.readAt).length}</span>
          </button>
          <button className={showAll ? 'selected' : ''} type="button" onClick={() => setShowAll(true)}>
            All mail <span>{data.emails.length}</span>
          </button>
        </div>
      </div>
      <div className="mail-layout">
        <Panel className="message-list-panel">
          <div className="message-list-head">
            <span>Messages</span>
            <span>Newest first</span>
          </div>
          {messages.map(email => (
            <button type="button" key={email.id} className={`message-row ${email.readAt ? 'is-read' : ''}`} onClick={() => openEmail(email.id)}>
              <span className="message-avatar">{initials(email.fromAddress.split('@')[0].replace(/[._-]/g, ' '))}</span>
              <span className="message-main">
                <span className="message-sender">{email.fromAddress}</span>
                <strong>{email.subject}</strong>
                <small>{email.bodyText}</small>
              </span>
              <span className="message-meta">
                <small>{dateLabel(email.receivedAt, { hour: 'numeric', minute: '2-digit' })}</small>
                <span className={`mail-tag mail-tag-${email.triageCategory}`}>{email.triageCategory.replaceAll('_', ' ')}</span>
              </span>
            </button>
          ))}
        </Panel>
        <aside className="inbox-aside">
          <Panel>
            <PanelHeading eyebrow="Agent activity" title="Mailbox monitor" />
            <div className="monitor-state">
              <span className="live-dot" />
              <div>
                <strong>Checking every 5 minutes</strong>
                <small>Last sync {dateLabel(data.mailboxes[0]?.lastSyncedAt, { hour: 'numeric', minute: '2-digit' })}</small>
              </div>
            </div>
            <div className="panel-divider" />
            <div className="monitor-stat">
              <span>Auto-linked this week</span>
              <strong>{data.issues.filter(issue => issue.sourceType === 'email').length}</strong>
            </div>
            <div className="monitor-stat">
              <span>Drafts to review</span>
              <strong>{data.emails.filter(email => !!email.draftReply).length}</strong>
            </div>
          </Panel>
          <Panel className="draft-panel">
            <div className="eyebrow">Ready for review</div>
            {data.emails
              .filter(email => !!email.draftReply)
              .slice(0, 1)
              .map(email => (
                <div className="draft-preview" key={email.id}>
                  <div className="draft-title">
                    <span className="draft-icon">
                      <Icon name="reply" size={15} />
                    </span>
                    <div>
                      <strong>{email.subject}</strong>
                      <small>Draft reply · {email.fromAddress}</small>
                    </div>
                  </div>
                  <p>{email.draftReply}</p>
                  <div className="draft-actions">
                    <Button kind="secondary" disabled={source === 'preview'} onClick={() => sendDraft(email)}>
                      {source === 'preview' ? 'Sign in to send' : 'Approve & send'}
                    </Button>
                    <Button kind="ghost" icon="close" onClick={() => dismissDraft(email)}>
                      Dismiss
                    </Button>
                  </div>
                </div>
              ))}
            {!data.emails.some(email => email.draftReply) && <EmptyState title="All caught up" detail="New reply drafts will appear here." />}
          </Panel>
        </aside>
      </div>
    </>
  );
}

function MyTasksPage() {
  const { data, currentMemberId } = useWorkspace();
  const openIssue = useOpenIssue();
  const term = useSearchTerm();
  const tasks = data.issues.filter(
    issue => issue.assigneeId === currentMemberId && issue.status !== 'done' && `${issue.title} ${issue.identifier}`.toLowerCase().includes(term),
  );
  const grouped = statusOrder.slice(0, 3).map(status => ({ status, items: tasks.filter(issue => issue.status === status) }));
  return (
    <>
      <PageHeader eyebrow="Personal workspace" title="My tasks" description={`${tasks.length} open items assigned to you.`} />
      <div className="task-summary">
        <span>
          <i className="summary-mark summary-mark-progress" />
          In progress <strong>{tasks.filter(issue => issue.status === 'in_progress').length}</strong>
        </span>
        <span>
          <i className="summary-mark summary-mark-review" />
          In review <strong>{tasks.filter(issue => issue.status === 'in_review').length}</strong>
        </span>
        <span>
          <i className="summary-mark summary-mark-todo" />
          To do <strong>{tasks.filter(issue => issue.status === 'todo').length}</strong>
        </span>
      </div>
      <div className="personal-task-groups">
        {grouped.map(group => (
          <Panel key={group.status}>
            <div className="task-group-heading">
              <Status status={group.status} />
              <span>{group.items.length}</span>
            </div>
            {group.items.length ? (
              group.items.map(issue => <IssueRow key={issue.id} issue={issue} onClick={() => openIssue(issue.id)} />)
            ) : (
              <div className="quiet-empty">No items here right now.</div>
            )}
          </Panel>
        ))}
      </div>
    </>
  );
}

function MeetingsPage() {
  const { data, generateBrief, importCalendar, saveMeetingTranscript, extractMeetingActions } = useWorkspace();
  const calendarInput = useRef<HTMLInputElement>(null);
  const [importStatus, setImportStatus] = useState('');
  const meetings = [...data.meetings].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const upcoming = meetings.filter(meeting => new Date(meeting.endsAt).getTime() >= Date.now());
  const past = meetings
    .filter(meeting => new Date(meeting.endsAt).getTime() < Date.now())
    .slice(-3)
    .reverse();
  const onCalendarFile = async (event: FormEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    const result = await importCalendar(await file.text());
    setImportStatus(
      result.error ||
        (result.imported ? `Imported ${result.imported} calendar event${result.imported === 1 ? '' : 's'}.` : 'No valid calendar events were found.'),
    );
    input.value = '';
  };
  return (
    <>
      <PageHeader
        eyebrow="Calendar and notes"
        title="Meetings"
        description="Agendas, briefs, transcripts, and the actions that come out of them."
        actions={
          <>
            <Button kind="secondary" icon="calendar" onClick={() => calendarInput.current?.click()}>
              Import calendar
            </Button>
            <Button kind="ghost" onClick={() => downloadCalendar(data.calendarEvents)}>
              Export ICS
            </Button>
            <input ref={calendarInput} hidden type="file" accept=".ics,text/calendar" onChange={onCalendarFile} />
          </>
        }
      />
      {importStatus && (
        <div className={importStatus.startsWith('Imported ') ? 'inline-success' : 'inline-error'} role="status">
          {importStatus}
        </div>
      )}
      <div className="meeting-hub-grid">
        <Panel className="meeting-agenda-panel">
          <PanelHeading eyebrow="Next on the calendar" title="Upcoming" />
          {upcoming.length ? (
            upcoming.map(meeting => (
              <MeetingCard
                key={meeting.id}
                meeting={meeting}
                onBrief={() => generateBrief(meeting.id)}
                onSaveTranscript={transcript => saveMeetingTranscript(meeting.id, transcript)}
                onExtract={transcript => extractMeetingActions(meeting.id, transcript)}
              />
            ))
          ) : (
            <EmptyState title="No meetings scheduled" detail="Calendar invitations will appear here." />
          )}
        </Panel>
        <Panel className="meeting-tools-panel">
          <PanelHeading eyebrow="Meeting intelligence" title="Your meeting desk" />
          <div className="meeting-tool-stat">
            <span className="meeting-tool-number">{meetings.filter(item => !!item.preBriefMarkdown).length}</span>
            <div>
              <strong>Briefs prepared</strong>
              <small>15 minutes before each meeting</small>
            </div>
          </div>
          <div className="panel-divider" />
          <div className="meeting-tool-stat">
            <span className="meeting-tool-number">{meetings.filter(item => !!item.transcriptText).length}</span>
            <div>
              <strong>Transcripts ready</strong>
              <small>Action items can become issues</small>
            </div>
          </div>
          <div className="meeting-tool-note">
            <Icon name="spark" size={16} />
            <span>Agendas and calendar invites stay linked to their source email.</span>
          </div>
        </Panel>
      </div>
      <Panel className="past-meetings-panel">
        <PanelHeading eyebrow="History" title="Recent notes" />
        {past.length ? (
          past.map(meeting => (
            <MeetingCard
              key={meeting.id}
              meeting={meeting}
              onBrief={() => generateBrief(meeting.id)}
              onSaveTranscript={transcript => saveMeetingTranscript(meeting.id, transcript)}
              onExtract={transcript => extractMeetingActions(meeting.id, transcript)}
            />
          ))
        ) : (
          <EmptyState title="No past meetings yet" detail="Meeting notes and transcripts will appear here after your first event." />
        )}
      </Panel>
    </>
  );
}

function downloadCalendar(events: WorkspaceData['calendarEvents']) {
  const escape = (value: string) => value.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
  const date = (value: string) =>
    new Date(value)
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}Z$/, 'Z');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ZYT Workspace//Calendar//EN', 'CALSCALE:GREGORIAN'];
  for (const event of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${escape(`${event.id}@zyt`)}`,
      `DTSTAMP:${date(new Date().toISOString())}`,
      `DTSTART:${date(event.startsAt)}`,
      `DTEND:${date(event.endsAt)}`,
      `SUMMARY:${escape(event.title)}`,
    );
    if (event.description) lines.push(`DESCRIPTION:${escape(event.description)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  const url = URL.createObjectURL(new Blob([`${lines.join('\r\n')}\r\n`], { type: 'text/calendar;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'zyt-calendar.ics';
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function MeetingCard({
  meeting,
  onBrief,
  onSaveTranscript,
  onExtract,
}: {
  meeting: Meeting;
  onBrief: () => void;
  onSaveTranscript: (transcript: string) => void;
  onExtract: (transcript: string) => Promise<string | null>;
}) {
  const { data } = useWorkspace();
  const project = data.projects.find(item => item.id === meeting.projectId);
  const [transcript, setTranscript] = useState(meeting.transcriptText ?? '');
  const [extractMessage, setExtractMessage] = useState('');
  return (
    <article className="meeting-card">
      <div className="meeting-card-date">
        <span className="date-block">
          <strong>{new Date(meeting.startsAt).getDate()}</strong>
          <small>{new Intl.DateTimeFormat('en', { month: 'short' }).format(new Date(meeting.startsAt))}</small>
        </span>
        <span className="meeting-time">
          <strong>{timeLabel(meeting.startsAt)}</strong>
          <small>{project?.name ?? 'Workspace'}</small>
        </span>
        <span className="meeting-card-avatars">
          {meeting.attendees.slice(0, 4).map(name => (
            <Avatar key={name} name={name} small />
          ))}
        </span>
      </div>
      <h3>{meeting.title}</h3>
      <p>{meeting.agenda || 'No agenda added yet.'}</p>
      {meeting.preBriefMarkdown ? (
        <div className="brief-note">
          <span className="brief-spark">
            <Icon name="spark" size={15} />
          </span>
          <span>
            <strong>Pre-meeting brief ready</strong>
            <small>{meeting.preBriefMarkdown.split('\n').filter(Boolean).slice(-1)[0]}</small>
          </span>
        </div>
      ) : (
        <div className="meeting-card-footer">
          <span>
            <Icon name="clock" size={14} /> Brief generates 15 min before
          </span>
          <Button kind="ghost" onClick={onBrief}>
            Prepare now
          </Button>
        </div>
      )}
      <details className="meeting-transcript">
        <summary>Transcript and action items</summary>
        <textarea
          aria-label={`Transcript for ${meeting.title}`}
          value={transcript}
          onChange={event => setTranscript(event.target.value)}
          placeholder="Paste a meeting transcript to extract action items…"
        />
        <div className="meeting-card-footer">
          <Button kind="secondary" onClick={() => void onSaveTranscript(transcript)}>
            Save transcript
          </Button>
          <Button
            kind="ghost"
            disabled={!transcript.trim()}
            onClick={async () => setExtractMessage((await onExtract(transcript)) || 'Action extraction queued.')}
          >
            Extract actions
          </Button>
        </div>
        {extractMessage && (
          <p className="form-footnote" role="status">
            {extractMessage}
          </p>
        )}
        {meeting.summaryMarkdown && (
          <div className="brief-note">
            <span>
              <strong>Meeting summary</strong>
              <small>{meeting.summaryMarkdown}</small>
            </span>
          </div>
        )}
      </details>
    </article>
  );
}

function MailboxesPage() {
  const { data, addMailbox, syncMailbox, source } = useWorkspace();
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') ?? '');
    if (password.length < 8) {
      setError('Enter the mailbox password or app password.');
      return;
    }
    addMailbox({
      label: String(form.get('label') ?? 'Mailbox'),
      emailAddress: String(form.get('emailAddress') ?? ''),
      imapHost: String(form.get('imapHost') ?? ''),
      imapPort: Number(form.get('imapPort') ?? 993),
      smtpHost: String(form.get('smtpHost') ?? ''),
      smtpPort: Number(form.get('smtpPort') ?? 465),
      username: String(form.get('username') ?? ''),
      password,
    });
    event.currentTarget.reset();
    setError('');
    setSaved(true);
  };
  return (
    <>
      <PageHeader
        eyebrow="Email connections"
        title="Mailboxes"
        description="Connect standard IMAP and SMTP accounts, including custom domains and hosted mail."
      />
      {saved && (
        <div className="inline-success">
          {source === 'server'
            ? 'Mailbox saved. The server encrypted its credentials.'
            : 'Mailbox added to this preview. Sign in with a configured database to save encrypted credentials.'}
        </div>
      )}
      <div className="mailbox-grid">
        <Panel>
          <PanelHeading eyebrow="Connected" title="Your mailboxes" />
          {data.mailboxes.map(mailbox => (
            <div className="mailbox-card" key={mailbox.id}>
              <span className="mailbox-avatar">
                <Icon name="mail" size={18} />
              </span>
              <div className="mailbox-card-info">
                <strong>{mailbox.label}</strong>
                <small>{mailbox.emailAddress}</small>
              </div>
              <span className={`connection-pill ${mailbox.enabled ? 'connected' : 'paused'}`}>
                <i />
                {mailbox.enabled ? 'Connected' : 'Paused'}
              </span>
              <small className="mailbox-last-sync">Synced {dateLabel(mailbox.lastSyncedAt, { hour: 'numeric', minute: '2-digit' })}</small>
              <Button kind="ghost" disabled={source === 'preview'} onClick={() => syncMailbox(mailbox.id)}>
                Sync now
              </Button>
            </div>
          ))}
          <div className="mailbox-security">
            <Icon name="settings" size={16} />
            <span>Credentials are encrypted on the server with AES-256-GCM. ZYT never asks for a provider API token.</span>
          </div>
        </Panel>
        <Panel className="connect-mailbox-panel">
          <PanelHeading eyebrow="New connection" title="Add a mailbox" />
          <form className="form-stack" onSubmit={submit}>
            <label>
              Mailbox label
              <input name="label" placeholder="Support inbox" required />
            </label>
            <label>
              Email address
              <input type="email" name="emailAddress" placeholder="team@example.com" required />
            </label>
            <div className="form-two">
              <label>
                IMAP host
                <input name="imapHost" placeholder="imap.example.com" required />
              </label>
              <label>
                Port
                <input name="imapPort" type="number" defaultValue="993" min="1" max="65535" required />
              </label>
            </div>
            <div className="form-two">
              <label>
                SMTP host
                <input name="smtpHost" placeholder="smtp.example.com" required />
              </label>
              <label>
                Port
                <input name="smtpPort" type="number" defaultValue="465" min="1" max="65535" required />
              </label>
            </div>
            <label>
              Username
              <input name="username" autoComplete="username" required />
            </label>
            <label>
              App password
              <input name="password" type="password" autoComplete="new-password" required />
            </label>
            {error && <p className="form-error">{error}</p>}
            <Button type="submit" kind="primary" icon="plus">
              Save mailbox
            </Button>
            <small className="form-footnote">
              Use an app password where your provider supports one. It is sent directly to your ZYT server and is not stored in this browser.
            </small>
          </form>
        </Panel>
      </div>
    </>
  );
}

function MembersPage() {
  const { data } = useWorkspace();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageHeader
        eyebrow="People"
        title="Members"
        description="People and roles across your ZYT workspace."
        actions={
          <Button kind="primary" icon="plus" onClick={() => setAdding(true)}>
            Add member
          </Button>
        }
      />
      <Panel className="directory-panel">
        <div className="directory-heading">
          <span>Member</span>
          <span>Team</span>
          <span>Role</span>
          <span>Projects</span>
          <span />
        </div>
        {data.members.map(member => {
          const team = data.teams.find(item => item.id === member.teamId);
          const projectCount = data.projects.filter(project => project.teamId === member.teamId).length;
          return (
            <div className="directory-row" key={member.id}>
              <div className="directory-person">
                <Avatar name={member.name} />
                <span>
                  <strong>{member.name}</strong>
                  <small>{member.email}</small>
                </span>
              </div>
              <span className="team-label">{team?.name ?? 'No team'}</span>
              <span className="role-label">{member.role}</span>
              <span className="project-count-label">{projectCount} projects</span>
              <span />
            </div>
          );
        })}
      </Panel>
      {adding && <QuickCreateDialog kind="member" onClose={() => setAdding(false)} />}
    </>
  );
}

function TeamsPage() {
  const { data } = useWorkspace();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageHeader
        eyebrow="People"
        title="Teams"
        description="Groups that coordinate work across projects."
        actions={
          <Button kind="primary" icon="plus" onClick={() => setAdding(true)}>
            Create team
          </Button>
        }
      />
      <div className="team-grid">
        {data.teams.map(team => {
          const members = data.members.filter(member => member.teamId === team.id);
          const projects = data.projects.filter(project => project.teamId === team.id);
          return (
            <Panel className="team-card" key={team.id}>
              <div className="team-card-top">
                <span className="team-monogram">{team.key.slice(0, 1)}</span>
                <span className="team-key">{team.key}</span>
                <span />
              </div>
              <h2>{team.name}</h2>
              <p>{team.description}</p>
              <div className="team-card-bottom">
                <div className="avatar-stack">
                  {members.slice(0, 4).map(member => (
                    <Avatar key={member.id} name={member.name} small />
                  ))}
                  <span className="avatar avatar-more">{members.length}</span>
                </div>
                <span>{projects.length} projects</span>
              </div>
            </Panel>
          );
        })}
      </div>
      {adding && <QuickCreateDialog kind="team" onClose={() => setAdding(false)} />}
    </>
  );
}

function ActivityPage() {
  const { data } = useWorkspace();
  const runs = [...data.agentRuns].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <>
      <PageHeader eyebrow="Automation log" title="Activity" description="A clear record of mail syncs and meeting intelligence jobs." />
      <Panel className="activity-panel">
        <div className="activity-heading">
          <span>Run</span>
          <span>Status</span>
          <span>Started</span>
        </div>
        {runs.map(run => (
          <ActivityRow key={run.id} run={run} />
        ))}
        {!runs.length && <EmptyState title="No activity yet" detail="Worker runs will be recorded here." />}
      </Panel>
    </>
  );
}

function ActivityRow({ run }: { run: AgentRun }) {
  const title = run.runKind.replaceAll('_', ' ');
  return (
    <div className="activity-row">
      <span className="activity-icon">
        <Icon name={run.runKind.includes('meeting') ? 'calendar' : 'mail'} size={16} />
      </span>
      <span className="activity-copy">
        <strong>{run.summary || title}</strong>
        <small>{title}</small>
      </span>
      <span className={`run-state run-${run.status}`}>
        <i />
        {run.status}
      </span>
      <time>{dateLabel(run.createdAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</time>
    </div>
  );
}

function ProjectPage() {
  const { projectId } = useParams({ from: '/projects/$projectId' });
  const { view } = useSearch({ from: '/projects/$projectId' });
  const { data } = useWorkspace();
  const openIssue = useOpenIssue();
  const project = data.projects.find(item => item.id === projectId);
  const term = useSearchTerm();
  if (!project) return <EmptyState title="Project not found" detail="Choose a project from the workspace navigation." />;
  const issues = data.issues.filter(
    issue => issue.projectId === project.id && `${issue.identifier} ${issue.title} ${issue.labels.join(' ')}`.toLowerCase().includes(term),
  );
  const team = data.teams.find(item => item.id === project.teamId);
  return (
    <>
      <PageHeader
        eyebrow={`${project.key} · ${team?.name ?? 'Workspace project'}`}
        title={project.name}
        description={project.description ?? 'Plan and track work across your team.'}
        actions={
          <Button kind="primary" icon="plus" onClick={() => openIssue('new')}>
            Add issue
          </Button>
        }
      />
      <div className="project-toolbar">
        <div className="view-tabs">
          {viewOptions.map(option => (
            <Link
              key={option.value}
              to="/projects/$projectId"
              params={{ projectId: project.id }}
              search={{ view: option.value }}
              className={`view-tab ${view === option.value ? 'selected' : ''}`}
            >
              <Icon name={option.icon} size={15} />
              {option.label}
            </Link>
          ))}
        </div>
        <div className="toolbar-right">
          <span className="issue-total">{issues.length} issues</span>
        </div>
      </div>
      <ProjectViewContent view={view} project={project} issues={issues} onOpenIssue={openIssue} />
    </>
  );
}

function ProjectViewContent({
  view,
  project,
  issues,
  onOpenIssue,
}: {
  view: ProjectView;
  project: Project;
  issues: Issue[];
  onOpenIssue: (id: string) => void;
}) {
  if (view === 'list') return <ListView issues={issues} onOpenIssue={onOpenIssue} />;
  if (view === 'table') return <TableView issues={issues} onOpenIssue={onOpenIssue} />;
  if (view === 'calendar') return <CalendarView issues={issues} project={project} />;
  if (view === 'timeline') return <TimelineView issues={issues} project={project} />;
  return <BoardView issues={issues} onOpenIssue={onOpenIssue} />;
}

function BoardView({ issues, onOpenIssue }: { issues: Issue[]; onOpenIssue: (id: string) => void }) {
  const { updateIssue } = useWorkspace();
  const boardStatuses: IssueStatus[] = ['backlog', ...statusOrder];
  return (
    <div className="board-scroll">
      <div className="board-columns">
        {boardStatuses.map(status => {
          const items = issues.filter(issue => issue.status === status);
          return (
            <section
              className="board-column"
              key={status}
              onDragOver={event => event.preventDefault()}
              onDrop={event => {
                event.preventDefault();
                const id = event.dataTransfer.getData('text/issue-id');
                if (id) updateIssue(id, { status });
              }}
            >
              <div className="column-heading">
                <Status status={status} />
                <span>{items.length}</span>
                <button className="icon-button" type="button" aria-label={`Add issue to ${statusLabel[status]}`} onClick={() => onOpenIssue('new')}>
                  <Icon name="plus" size={14} />
                </button>
              </div>
              <div className="column-cards">
                {items.map(issue => (
                  <IssueCard key={issue.id} issue={issue} onClick={() => onOpenIssue(issue.id)} />
                ))}
                <button className="add-card" type="button" onClick={() => onOpenIssue('new')}>
                  <Icon name="plus" size={14} /> Add issue
                </button>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function IssueCard({ issue, onClick }: { issue: Issue; onClick: () => void }) {
  const { data } = useWorkspace();
  const project = data.projects.find(item => item.id === issue.projectId);
  const member = data.members.find(item => item.id === issue.assigneeId);
  return (
    <article className="issue-card" draggable onDragStart={event => event.dataTransfer.setData('text/issue-id', issue.id)}>
      <button className="issue-card-open" type="button" onClick={onClick}>
        <span className="issue-card-id">{issue.identifier}</span>
        <strong>{issue.title}</strong>
      </button>
      <div className="issue-card-tags">
        {issue.labels.slice(0, 2).map(label => (
          <span className="issue-label" key={label}>
            {label}
          </span>
        ))}
      </div>
      <div className="issue-card-bottom">
        <span className="issue-card-project">{project?.key}</span>
        <Priority priority={issue.priority} />
        <span className="issue-card-date">{dateLabel(issue.dueDate)}</span>
        {member && <Avatar name={member.name} small />}
      </div>
    </article>
  );
}

function ListView({ issues, onOpenIssue }: { issues: Issue[]; onOpenIssue: (id: string) => void }) {
  return (
    <Panel className="list-view-panel">
      <div className="list-view-head">
        <span>Issue</span>
        <span>Status</span>
        <span>Priority</span>
        <span>Assignee</span>
        <span>Due date</span>
      </div>
      {issues.map(issue => (
        <button type="button" className="list-view-row" key={issue.id} onClick={() => onOpenIssue(issue.id)}>
          <span>
            <i className={`issue-type-icon issue-type-${issue.status}`} />
            <span className="list-issue-text">
              <small>{issue.identifier}</small>
              <strong>{issue.title}</strong>
            </span>
          </span>
          <Status status={issue.status} />
          <Priority priority={issue.priority} />
          <MemberName memberId={issue.assigneeId} />
          <span className="due-date">{dateLabel(issue.dueDate)}</span>
        </button>
      ))}
    </Panel>
  );
}

const columnHelper = createColumnHelper<Issue>();
function TableView({ issues, onOpenIssue }: { issues: Issue[]; onOpenIssue: (id: string) => void }) {
  const { data } = useWorkspace();
  const columns = useMemo(
    () => [
      columnHelper.accessor('identifier', { header: 'ID', cell: info => <span className="issue-id">{info.getValue()}</span> }),
      columnHelper.accessor('title', {
        header: 'Issue',
        cell: info => (
          <button className="table-title-button" onClick={() => onOpenIssue(info.row.original.id)} type="button">
            {info.getValue()}
          </button>
        ),
      }),
      columnHelper.accessor('status', { header: 'Status', cell: info => <Status status={info.getValue()} /> }),
      columnHelper.accessor('priority', { header: 'Priority', cell: info => <Priority priority={info.getValue()} /> }),
      columnHelper.accessor('assigneeId', { header: 'Assignee', cell: info => <MemberName memberId={info.getValue()} compact /> }),
      columnHelper.accessor('dueDate', { header: 'Due', cell: info => <span className="due-date">{dateLabel(info.getValue())}</span> }),
    ],
    [onOpenIssue],
  );
  const table = useReactTable({ data: issues, columns, getCoreRowModel: getCoreRowModel() });
  return (
    <Panel className="table-view-panel">
      <div className="data-table-scroll">
        <table className="data-table">
          <thead>
            {table.getHeaderGroups().map(group => (
              <tr key={group.id}>
                {group.headers.map(header => (
                  <th key={header.id}>{header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}</th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map(row => (
              <tr key={row.id}>
                {row.getVisibleCells().map(cell => (
                  <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="table-footer">
        <span>Showing {table.getRowModel().rows.length} issues</span>
        <span>{data.workspace.name}</span>
      </div>
    </Panel>
  );
}

function CalendarView({ issues, project }: { issues: Issue[]; project: Project }) {
  const { data } = useWorkspace();
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth(), 1);
  const offset = (first.getDay() + 6) % 7;
  const start = new Date(now.getFullYear(), now.getMonth(), 1 - offset);
  const days = Array.from({ length: 42 }, (_, index) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + index));
  const events = data.calendarEvents.filter(event => !event.projectId || event.projectId === project.id);
  return (
    <Panel className="calendar-panel">
      <div className="calendar-heading">
        <div>
          <div className="eyebrow">Project calendar</div>
          <h2>{new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' }).format(now)}</h2>
        </div>
        <div className="calendar-legend">
          <span>
            <i className="calendar-legend-task" />
            Issue due
          </span>
          <span>
            <i className="calendar-legend-event" />
            Meeting
          </span>
        </div>
      </div>
      <div className="calendar-grid">
        <div className="calendar-weekdays">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => (
            <span key={day}>{day}</span>
          ))}
        </div>
        <div className="calendar-days">
          {days.map((day, index) => {
            const key = day.toDateString();
            const dailyIssues = issues.filter(issue => issue.dueDate && new Date(issue.dueDate).toDateString() === key);
            const dailyEvents = events.filter(event => new Date(event.startsAt).toDateString() === key);
            return (
              <div
                className={`calendar-day ${day.getMonth() === now.getMonth() ? '' : 'outside-month'} ${key === now.toDateString() ? 'today' : ''}`}
                key={`${key}-${index}`}
              >
                <span className="calendar-day-number">{day.getDate()}</span>
                {dailyIssues.slice(0, 2).map(issue => (
                  <span className={`calendar-chip task-chip chip-${issue.status}`} key={issue.id}>
                    {issue.title}
                  </span>
                ))}
                {dailyEvents.slice(0, 1).map(event => (
                  <span className="calendar-chip event-chip" key={event.id}>
                    {event.title}
                  </span>
                ))}
                {dailyIssues.length + dailyEvents.length > 3 && <small>+{dailyIssues.length + dailyEvents.length - 3} more</small>}
              </div>
            );
          })}
        </div>
      </div>
    </Panel>
  );
}

function TimelineView({ issues, project }: { issues: Issue[]; project: Project }) {
  const start = new Date(project.startDate ?? Date.now() - 7 * 86400000).getTime();
  const finish = new Date(project.targetDate ?? Date.now() + 30 * 86400000).getTime();
  const span = Math.max(finish - start, 86400000);
  const ticks = Array.from({ length: 7 }, (_, index) => new Date(start + (span * index) / 6));
  return (
    <Panel className="timeline-panel">
      <div className="timeline-heading">
        <div>
          <div className="eyebrow">Schedule</div>
          <h2>{project.name}</h2>
        </div>
        <span className="timeline-range">
          {dateLabel(project.startDate)} — {dateLabel(project.targetDate)}
        </span>
      </div>
      <div className="timeline-chart">
        <div className="timeline-ticks">
          {ticks.map(tick => (
            <span key={tick.toISOString()}>{dateLabel(tick.toISOString(), { month: 'short', day: 'numeric' })}</span>
          ))}
        </div>
        {issues.map(issue => {
          const due = new Date(issue.dueDate ?? project.targetDate ?? Date.now()).getTime();
          const x = Math.min(92, Math.max(0, ((due - start) / span) * 100));
          const width = Math.max(4, Math.min(28, 100 - x));
          return (
            <div className="timeline-row" key={issue.id}>
              <span className="timeline-issue">
                <small>{issue.identifier}</small>
                <strong>{issue.title}</strong>
              </span>
              <div className="timeline-track">
                <span className={`timeline-bar bar-${issue.status}`} style={{ left: `${Math.min(x, 78)}%`, width: `${width}%` }}>
                  <i />
                </span>
              </div>
              <time>{dateLabel(issue.dueDate)}</time>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function QuickCreateDialog({ kind, onClose }: { kind: QuickCreateKind; onClose: () => void }) {
  const { data, createProject, createTeam, createMember } = useWorkspace();
  const [error, setError] = useState('');
  const labels: Record<QuickCreateKind, { title: string; button: string }> = {
    project: { title: 'Create a project', button: 'Create project' },
    team: { title: 'Create a team', button: 'Create team' },
    member: { title: 'Add a workspace member', button: 'Add member' },
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name') ?? '').trim();
    const teamId = String(form.get('teamId') ?? '') || null;
    if (name.length < 2) {
      setError('Enter a name with at least two characters.');
      return;
    }
    if (kind === 'member') {
      createMember({ name, email: String(form.get('email') ?? '').trim(), title: String(form.get('title') ?? '').trim(), teamId });
    } else {
      const key = String(form.get('key') ?? '')
        .trim()
        .toUpperCase();
      if (!/^[A-Z0-9]{2,12}$/.test(key)) {
        setError('Use 2–12 letters or numbers for the key.');
        return;
      }
      const description = String(form.get('description') ?? '').trim();
      if (kind === 'project') createProject({ name, key, description, teamId });
      else createTeam({ name, key, description });
    }
    onClose();
  };
  return (
    <div
      className="modal-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="quick-create-title">
        <div className="modal-heading">
          <div>
            <div className="eyebrow">Workspace setup</div>
            <h2 id="quick-create-title">{labels[kind].title}</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <form className="form-stack" onSubmit={submit}>
          <label>
            Name
            <input name="name" autoFocus required />
          </label>
          {kind === 'member' ? (
            <>
              <label>
                Work email
                <input name="email" type="email" required />
              </label>
              <label>
                Title
                <input name="title" />
              </label>
            </>
          ) : (
            <>
              <label>
                Key
                <input name="key" maxLength={12} required />
              </label>
              <label>
                Description
                <textarea name="description" rows={3} />
              </label>
            </>
          )}
          {kind !== 'team' && (
            <label>
              Team
              <select name="teamId" defaultValue="">
                <option value="">No team</option>
                {data.teams.map(team => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {error && <p className="form-error">{error}</p>}
          <div className="modal-actions">
            <Button kind="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" kind="primary" icon="plus">
              {labels[kind].button}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}

function CreateIssueDialog({ onClose }: { onClose: () => void }) {
  const { data, createIssue } = useWorkspace();
  const [error, setError] = useState('');
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = String(form.get('title') ?? '').trim();
    if (title.length < 3) {
      setError('Add a title with at least three characters.');
      return;
    }
    createIssue({
      title,
      projectId: String(form.get('projectId') ?? '') || null,
      status: String(form.get('status') ?? 'todo') as IssueStatus,
      priority: String(form.get('priority') ?? 'medium') as IssuePriority,
      dueDate: String(form.get('dueDate') ?? '') ? new Date(`${String(form.get('dueDate'))}T12:00:00`).toISOString() : null,
    });
    onClose();
  };
  return (
    <div
      className="modal-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="create-issue-title">
        <div className="modal-heading">
          <div>
            <div className="eyebrow">New work</div>
            <h2 id="create-issue-title">Create an issue</h2>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </div>
        <form className="form-stack" onSubmit={submit}>
          <label>
            Issue title
            <input name="title" placeholder="What needs to get done?" autoFocus required />
          </label>
          <label>
            Project
            <select name="projectId" defaultValue={data.projects[0]?.id ?? ''}>
              {data.projects.map(project => (
                <option value={project.id} key={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </label>
          <div className="form-two">
            <label>
              Priority
              <select name="priority" defaultValue="medium">
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </label>
            <label>
              Status
              <select name="status" defaultValue="todo">
                <option value="backlog">Backlog</option>
                <option value="todo">To do</option>
                <option value="in_progress">In progress</option>
                <option value="in_review">In review</option>
              </select>
            </label>
          </div>
          <label>
            Due date
            <input type="date" name="dueDate" />
          </label>
          {error && <p className="form-error">{error}</p>}
          <div className="modal-actions">
            <Button kind="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" kind="primary" icon="plus">
              Create issue
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}

function IssueDrawer({ issue, onClose }: { issue: Issue; onClose: () => void }) {
  const { data, currentMemberId, updateIssue, addIssueComment } = useWorkspace();
  const [description, setDescription] = useState(issue.description ?? '');
  const [commentDraft, setCommentDraft] = useState('');
  const member = data.members.find(item => item.id === issue.assigneeId);
  const project = data.projects.find(item => item.id === issue.projectId);
  const comments = (data.issueComments ?? []).filter(comment => comment.issueId === issue.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const submitComment = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const bodyText = commentDraft.trim();
    if (!bodyText) return;
    addIssueComment(issue.id, bodyText);
    setCommentDraft('');
  };
  return (
    <div
      className="drawer-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside className="issue-drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
        <div className="drawer-topbar">
          <span className="issue-id">{issue.identifier}</span>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close issue">
            <Icon name="close" />
          </button>
        </div>
        <div className="drawer-content">
          <div className="drawer-breadcrumb">
            {project?.name ?? 'Workspace'}
            <Icon name="chevron" size={13} />
            Issue
          </div>
          <h2 id="drawer-title">{issue.title}</h2>
          <p className="drawer-description">{issue.description || 'Add a description to give your team more context.'}</p>
          <div className="drawer-fields">
            <label>
              Status
              <select value={issue.status} onChange={event => updateIssue(issue.id, { status: event.target.value as IssueStatus })}>
                {Object.entries(statusLabel).map(([value, label]) => (
                  <option value={value} key={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Priority
              <select value={issue.priority} onChange={event => updateIssue(issue.id, { priority: event.target.value as IssuePriority })}>
                {['low', 'medium', 'high', 'urgent'].map(value => (
                  <option value={value} key={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Assignee
              <select value={issue.assigneeId ?? ''} onChange={event => updateIssue(issue.id, { assigneeId: event.target.value || null })}>
                <option value="">Unassigned</option>
                {data.members.map(item => (
                  <option value={item.id} key={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Due date
              <input
                type="date"
                value={issue.dueDate ? issue.dueDate.slice(0, 10) : ''}
                onChange={event => updateIssue(issue.id, { dueDate: event.target.value ? new Date(`${event.target.value}T12:00:00`).toISOString() : null })}
              />
            </label>
          </div>
          <div className="drawer-section">
            <div className="drawer-section-heading">
              <strong>Description</strong>
              <Button kind="ghost" disabled={description === (issue.description ?? '')} onClick={() => updateIssue(issue.id, { description })}>
                Save
              </Button>
            </div>
            <textarea
              className="issue-description-input"
              aria-label="Issue description"
              value={description}
              onChange={event => setDescription(event.target.value)}
              placeholder="Add details and context for this issue…"
            />
          </div>
          <div className="drawer-section">
            <div className="drawer-section-heading">
              <strong>Activity</strong>
              <span className="muted">
                {comments.length} comment{comments.length === 1 ? '' : 's'}
              </span>
            </div>
            {comments.map(comment => {
              const author = data.members.find(item => item.id === comment.authorMemberId);
              return (
                <div className="issue-comment" key={comment.id}>
                  <Avatar name={author?.name ?? 'Workspace member'} small />
                  <div>
                    <strong>{author?.name ?? 'Workspace member'}</strong>
                    <time>{dateLabel(comment.createdAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</time>
                    <p>{comment.bodyText}</p>
                  </div>
                </div>
              );
            })}
            <form className="comment-box" onSubmit={submitComment}>
              <Avatar name={data.members.find(item => item.id === currentMemberId)?.name ?? member?.name ?? 'Workspace member'} small />
              <input
                aria-label="Write a comment"
                placeholder="Leave a comment or update…"
                value={commentDraft}
                onChange={event => setCommentDraft(event.target.value)}
              />
              <button type="submit" className="icon-button" aria-label="Send comment" disabled={!commentDraft.trim()}>
                <Icon name="arrow" size={15} />
              </button>
            </form>
          </div>
        </div>
      </aside>
    </div>
  );
}

function EmailDrawer({ email, onClose }: { email: EmailMessage; onClose: () => void }) {
  const { data, sendDraft, source } = useWorkspace();
  const openIssue = useOpenIssue();
  const linkedIssue = data.issues.find(issue => issue.id === email.linkedIssueId);
  return (
    <div
      className="drawer-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside className="issue-drawer email-drawer" role="dialog" aria-modal="true" aria-labelledby="email-drawer-title">
        <div className="drawer-topbar">
          <span className={`mail-tag mail-tag-${email.triageCategory}`}>{email.triageCategory.replaceAll('_', ' ')}</span>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close email">
            <Icon name="close" />
          </button>
        </div>
        <div className="drawer-content">
          <div className="eyebrow">
            {email.fromAddress} · {dateLabel(email.receivedAt, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
          </div>
          <h2 id="email-drawer-title">{email.subject}</h2>
          <pre className="email-body">{email.bodyText}</pre>
          {linkedIssue && (
            <div className="drawer-section">
              <strong>Linked issue</strong>
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  onClose();
                  openIssue(linkedIssue.id);
                }}
              >
                {linkedIssue.identifier} · {linkedIssue.title}
              </button>
            </div>
          )}
          {email.linkedMeetingId && (
            <div className="drawer-section">
              <strong>Calendar invite linked</strong>
              <p>This message created a meeting and calendar event in the workspace.</p>
            </div>
          )}
          {email.draftReply && (
            <div className="drawer-section">
              <div className="eyebrow">Reply draft · review before sending</div>
              <p className="email-draft">{email.draftReply}</p>
              <Button kind="primary" disabled={source === 'preview'} onClick={() => sendDraft(email)}>
                {source === 'preview' ? 'Sign in to send' : 'Approve and send'}
              </Button>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

function LoginPage() {
  const [createAccount, setCreateAccount] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    const password = String(form.get('password') ?? '');
    setBusy(true);
    setMessage('');
    try {
      const result = createAccount
        ? await authClient.signUp.email({ name: String(form.get('name') ?? '').trim(), email, password })
        : await authClient.signIn.email({ email, password });
      if (result.error) setMessage(result.error.message || 'Could not sign in. Check your details and try again.');
      else window.location.assign('/');
    } catch {
      setMessage('The authentication server is not connected. Check your database settings or open the local preview.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="login-screen">
      <div className="login-aside">
        <Link to="/" className="brand-lockup">
          <span className="brand-mark">z</span>
          <span className="brand-word">
            zyt<span>.</span>
          </span>
        </Link>
        <div className="login-aside-copy">
          <div className="eyebrow">A calmer workspace</div>
          <h1>Make room for the work that matters.</h1>
          <p>Projects, mail, calendar, and meetings in one place — with the details connected.</p>
          <div className="login-aside-note">
            <span className="live-dot" />
            Your team’s work, together
          </div>
        </div>
        <div className="login-aside-footer">ZYT Workspace · 2026</div>
      </div>
      <section className="login-form-side">
        <div className="login-form-wrap">
          <div className="login-form-eyebrow">{createAccount ? 'Create your workspace account' : 'Welcome back'}</div>
          <h2>{createAccount ? 'Start with ZYT' : 'Sign in to ZYT'}</h2>
          <p>{createAccount ? 'Create an account to start a workspace.' : 'Use your work email to continue.'}</p>
          <form className="form-stack login-form" onSubmit={submit}>
            {createAccount && (
              <label>
                Your name
                <input name="name" autoComplete="name" required />
              </label>
            )}
            <label>
              Email address
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <label>
              Password
              <input name="password" type="password" autoComplete={createAccount ? 'new-password' : 'current-password'} minLength={10} required />
            </label>
            {message && <div className="form-error form-message">{message}</div>}
            <Button type="submit" kind="primary" disabled={busy}>
              {busy ? 'Connecting…' : createAccount ? 'Create account' : 'Sign in'}
              <Icon name="arrow" size={15} />
            </Button>
          </form>
          <div className="login-switch">
            {createAccount ? 'Already have an account?' : 'New to ZYT?'}
            <button
              type="button"
              onClick={() => {
                setCreateAccount(!createAccount);
                setMessage('');
              }}
            >
              {createAccount ? 'Sign in' : 'Create an account'}
            </button>
          </div>
          <div className="login-divider">
            <span>or</span>
          </div>
          <Link to="/" className="preview-login">
            <span className="preview-icon">
              <Icon name="spark" size={16} />
            </span>
            <span>
              <strong>Open the local preview</strong>
              <small>Explore the workspace with sample data</small>
            </span>
            <Icon name="arrow" size={15} />
          </Link>
          <small className="login-privacy">By continuing, you agree to your workspace’s terms and privacy policy.</small>
        </div>
      </section>
    </main>
  );
}

function NotFoundPage() {
  return (
    <div className="not-found">
      <span className="not-found-code">404</span>
      <h1>This page is off the map.</h1>
      <p>The link may have moved, or the page no longer exists.</p>
      <Link to="/" className="text-link">
        Back to your workspace <Icon name="arrow" size={14} />
      </Link>
    </div>
  );
}

const rootRoute = createRootRoute({ component: RootFrame, notFoundComponent: NotFoundPage });
const homeRoute = createRoute({ getParentRoute: () => rootRoute, path: '/', component: HomePage });
const inboxRoute = createRoute({ getParentRoute: () => rootRoute, path: '/inbox', component: InboxPage });
const tasksRoute = createRoute({ getParentRoute: () => rootRoute, path: '/my-tasks', component: MyTasksPage });
const meetingsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/meetings', component: MeetingsPage });
const mailboxesRoute = createRoute({ getParentRoute: () => rootRoute, path: '/mailboxes', component: MailboxesPage });
const membersRoute = createRoute({ getParentRoute: () => rootRoute, path: '/members', component: MembersPage });
const teamsRoute = createRoute({ getParentRoute: () => rootRoute, path: '/teams', component: TeamsPage });
const activityRoute = createRoute({ getParentRoute: () => rootRoute, path: '/activity', component: ActivityPage });
const projectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/projects/$projectId',
  validateSearch: (search: Record<string, unknown>) => ({
    view: viewOptions.some(option => option.value === search.view) ? (search.view as ProjectView) : ('board' as ProjectView),
  }),
  component: ProjectPage,
});
const loginRoute = createRoute({ getParentRoute: () => rootRoute, path: '/login', component: LoginPage });
const routeTree = rootRoute.addChildren([
  homeRoute,
  inboxRoute,
  tasksRoute,
  meetingsRoute,
  mailboxesRoute,
  membersRoute,
  teamsRoute,
  activityRoute,
  projectRoute,
  loginRoute,
]);

export const router = createRouter({ routeTree, defaultPreload: 'intent' });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
