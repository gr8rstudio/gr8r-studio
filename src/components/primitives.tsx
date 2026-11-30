import type { ButtonHTMLAttributes, ReactNode } from 'react'
import type { Issue } from '../lib/api'
import { Icon } from './icon'

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: string; title: string; description?: string; actions?: ReactNode }) {
  return (
    <header className="zyt-page-heading">
      <div className="zyt-page-heading-main">
        {eyebrow && <p className="zyt-eyebrow">{eyebrow}</p>}
        <h1 className="zyt-h1">{title}</h1>
        {description && <p className="zyt-page-description">{description}</p>}
      </div>
      {actions && <div className="zyt-heading-actions">{actions}</div>}
    </header>
  )
}

export function Button({ children, variant = 'default', size, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'primary' | 'quiet'; size?: 'small' }) {
  return <button className={`zyt-button ${variant === 'primary' ? 'zyt-button-primary' : variant === 'quiet' ? 'zyt-button-quiet' : ''} ${size === 'small' ? 'zyt-button-small' : ''} ${className}`} {...props}>{children}</button>
}

export function Badge({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'green' | 'amber' | 'red' | 'blue' }) {
  return <span className={`zyt-badge ${tone === 'neutral' ? '' : `zyt-badge-${tone}`}`}>{children}</span>
}

export function Panel({ title, meta, actions, children, className = '' }: { title?: string; meta?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`zyt-panel ${className}`}>
      {(title || meta || actions) && <div className="zyt-panel-head">{title && <h2 className="zyt-panel-title">{title}</h2>}{meta && <span className="zyt-panel-meta">{meta}</span>}{actions && <div style={{ marginLeft: 'auto' }}>{actions}</div>}</div>}
      {children}
    </section>
  )
}

export function EmptyState({ title, description, action, icon = 'spark' }: { title: string; description: string; action?: ReactNode; icon?: string }) {
  return <div className="zyt-empty"><div className="zyt-empty-mark"><Icon name={icon} /></div><h2>{title}</h2><p>{description}</p>{action}</div>
}

export function LoadingRows({ rows = 3 }: { rows?: number }) {
  return <div className="zyt-stack" style={{ padding: 16 }}>{Array.from({ length: rows }, (_, i) => <div className="zyt-skeleton" key={i} />)}</div>
}

export function ErrorMessage({ message, retry }: { message?: string; retry?: () => void }) {
  return <div className="zyt-error" role="alert"><div className="zyt-row"><Icon name="warning" /> <span>{message || 'This information could not be loaded.'}</span>{retry && <button className="zyt-button zyt-button-small" style={{ marginLeft: 'auto' }} onClick={retry}>Try again</button>}</div></div>
}

export function Avatar({ name, small = false }: { name?: string | null; small?: boolean }) {
  const value = (name || 'ZYT').trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()
  return <span className={`zyt-avatar ${small ? 'zyt-avatar-small' : ''}`} aria-label={name || 'Member'}>{value || 'ZY'}</span>
}

export function StatusBadge({ status }: { status: string }) {
  const tone = status === 'done' || status === 'complete' || status === 'active' ? 'green' : status === 'blocked' || status === 'risk' ? 'red' : status === 'in_progress' || status === 'progress' || status === 'review' ? 'amber' : 'neutral'
  return <Badge tone={tone}><span className="zyt-dot" />{statusLabel(status)}</Badge>
}

export function PriorityBadge({ priority }: { priority: string }) {
  const tone = priority === 'urgent' || priority === 'high' ? 'red' : priority === 'medium' ? 'amber' : 'neutral'
  return <Badge tone={tone}>{priority || 'none'}</Badge>
}

export function statusLabel(status: string) {
  return ({ in_progress: 'In progress', progress: 'In progress', todo: 'To do', backlog: 'Backlog', review: 'Review', done: 'Done', complete: 'Complete', active: 'Active', planning: 'Planning', risk: 'At risk', hold: 'On hold' } as Record<string, string>)[status] || status.replaceAll('_', ' ')
}

export function formatDate(value?: string | null, options: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) {
  if (!value) return 'No date'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'No date' : new Intl.DateTimeFormat(undefined, options).format(date)
}

export function isOverdue(issue: Issue) {
  return Boolean(issue.dueDate && issue.status !== 'done' && new Date(issue.dueDate).getTime() < new Date().setHours(0, 0, 0, 0))
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <div className="zyt-nav-label" style={{ padding: 0, color: 'var(--zyt-muted)', fontSize: 9 }}>{children}</div>
}
