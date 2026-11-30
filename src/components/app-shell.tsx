import { useEffect, useMemo, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { Link, useRouterState } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { getProjects } from '../lib/api'
import { Icon } from './icon'

type NavTo = '/' | '/inbox' | '/my-tasks' | '/meetings' | '/projects' | '/calendar' | '/mailboxes' | '/members' | '/teams' | '/activity' | '/settings'
type NavItem = { label: string; to: NavTo; icon: string }

const navGroups: { label: string; links: NavItem[] }[] = [
  { label: 'Workspace', links: [
    { label: 'Home', to: '/', icon: 'home' },
    { label: 'Inbox', to: '/inbox', icon: 'inbox' },
    { label: 'My tasks', to: '/my-tasks', icon: 'tasks' },
    { label: 'Meetings', to: '/meetings', icon: 'meeting' },
  ] },
  { label: 'Manage', links: [
    { label: 'Projects', to: '/projects', icon: 'projects' },
    { label: 'Calendar', to: '/calendar', icon: 'calendar' },
    { label: 'Mailboxes', to: '/mailboxes', icon: 'mail' },
  ] },
  { label: 'People', links: [
    { label: 'Members', to: '/members', icon: 'members' },
    { label: 'Teams', to: '/teams', icon: 'team' },
    { label: 'Activity', to: '/activity', icon: 'activity' },
  ] },
]

const paletteItems: NavItem[] = [...navGroups.flatMap(group => group.links), { label: 'Settings', to: '/settings', icon: 'settings' }]

export function AppShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const pathname = useRouterState({ select: state => state.location.pathname })
  const projects = useQuery({ queryKey: ['projects'], queryFn: getProjects, staleTime: 30_000 })
  const [mobileOpen, setMobileOpen] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [paletteQuery, setPaletteQuery] = useState('')

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen(value => !value)
      }
      if (event.key === 'Escape') { setPaletteOpen(false); setMobileOpen(false) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const filteredPalette = useMemo(() => paletteItems.filter(item => item.label.toLowerCase().includes(paletteQuery.toLowerCase())), [paletteQuery])
  const activeLabel = navGroups.flatMap(group => group.links).find(item => item.to === pathname || (item.to !== '/' && pathname.startsWith(item.to)))?.label || (pathname.startsWith('/projects/') ? 'Project' : 'Settings')

  return (
    <div className="zyt-shell">
      {mobileOpen && <button className="zyt-mobile-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <aside className={`zyt-sidebar ${mobileOpen ? 'is-open' : ''}`} aria-label="Main navigation">
        <Link to="/" className="zyt-brand" onClick={() => setMobileOpen(false)}>
          <span className="zyt-mark">zy</span>
          <span><span className="zyt-brand-name">ZYT</span><span className="zyt-brand-sub" style={{ display: 'block' }}>Autopilot workspace</span></span>
        </Link>
        <div className="zyt-workspace"><span className="zyt-workspace-mark">W</span><span style={{ minWidth: 0 }}><span className="zyt-workspace-name" style={{ display: 'block' }}>ZYT Workspace</span><span className="zyt-workspace-label">Team plan</span></span><Icon name="chevron" size={13} /></div>
        {navGroups.map(group => <div className="zyt-nav-group" key={group.label}>
          <div className="zyt-nav-label">{group.label}</div>
          <nav className="zyt-nav">
            {group.links.map(item => <Link key={item.to} to={item.to} className="zyt-nav-link" aria-current={pathname === item.to || (item.to !== '/' && pathname.startsWith(item.to)) ? 'page' : undefined} onClick={() => setMobileOpen(false)}>
              <Icon name={item.icon} size={15} /><span>{item.label}</span>{item.label === 'Inbox' && <span className="zyt-nav-count">—</span>}
            </Link>)}
          </nav>
        </div>)}
        <div className="zyt-nav-group">
          <div className="zyt-row zyt-row-between" style={{ padding: '0 10px 7px' }}><div className="zyt-nav-label" style={{ padding: 0 }}>Projects</div><Link to="/projects" aria-label="All projects" className="zyt-icon-button" style={{ width: 22, height: 22 }}><Icon name="plus" size={13} /></Link></div>
          <nav className="zyt-nav-projects">
            {(projects.data || []).slice(0, 5).map(project => <Link key={project.id} to="/projects/$projectId" params={{ projectId: project.id }} search={{ view: 'board' }} className="zyt-project-nav" onClick={() => setMobileOpen(false)}><span className="zyt-project-dot" style={{ '--dot': project.status === 'risk' ? '#b96e59' : '#78917b' } as CSSProperties} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{project.name}</span></Link>)}
            {projects.data?.length === 0 && <span className="zyt-project-nav zyt-muted">No projects yet</span>}
          </nav>
        </div>
        <div className="zyt-sidebar-bottom">
          <Link to="/settings" className="zyt-nav-link"><Icon name="settings" size={15} />Settings</Link>
          <div className="zyt-sidebar-profile"><span className="zyt-avatar">ZY</span><span style={{ minWidth: 0 }}><span className="zyt-profile-name" style={{ display: 'block' }}>Workspace member</span><span className="zyt-profile-role">Collaborator</span></span><span style={{ marginLeft: 'auto', color: 'var(--zyt-muted)' }}><Icon name="more" size={15} /></span></div>
        </div>
      </aside>
      <main className="zyt-main">
        <header className="zyt-topbar">
          <button className="zyt-icon-button zyt-menu-button" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Icon name="menu" /></button>
          <div className="zyt-mobile-brand"><span className="zyt-mark" style={{ width: 27, height: 27, fontSize: 12 }}>zy</span>ZYT</div>
          <div className="zyt-crumb">Workspace <span style={{ padding: '0 6px', color: '#b2b6ae' }}>/</span><span style={{ color: 'var(--zyt-ink)', fontWeight: 600 }}>{activeLabel}</span></div>
          <button className="zyt-top-search" onClick={() => { setPaletteOpen(true); setPaletteQuery('') }} aria-label="Search workspace">
            <Icon name="search" size={14} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Search workspace</span><span className="zyt-key">⌘ K</span>
          </button>
          <Link to="/inbox" className="zyt-icon-button" aria-label="Open inbox"><Icon name="inbox" size={15} /></Link>
          <span className="zyt-avatar zyt-avatar-small">ZY</span>
        </header>
        <div className={`zyt-content ${wide ? 'zyt-wide' : ''}`}>{children}</div>
      </main>
      {paletteOpen && <div className="zyt-modal-backdrop" onClick={() => setPaletteOpen(false)} role="presentation"><div className="zyt-palette" role="dialog" aria-modal="true" aria-label="Navigate workspace" onClick={event => event.stopPropagation()}>
        <input autoFocus value={paletteQuery} onChange={event => setPaletteQuery(event.target.value)} placeholder="Jump to a page…" aria-label="Find a page" />
        <nav className="zyt-palette-links">{filteredPalette.map(item => <Link to={item.to} key={item.to} className="zyt-palette-link" onClick={() => setPaletteOpen(false)}><Icon name={item.icon} size={15} />{item.label}<span className="zyt-muted" style={{ marginLeft: 'auto', fontSize: 10 }}>Open</span></Link>)}</nav>
        {!filteredPalette.length && <div className="zyt-panel-body zyt-muted zyt-small">No matching pages.</div>}
      </div></div>}
    </div>
  )
}
