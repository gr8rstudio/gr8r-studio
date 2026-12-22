import { tr } from './i18n.js';
/* ---------- vocab ----------
   `name` is shown; `en` is the fixed English name stored in the activity log. */
export const STATUSES = [
  { id: 'backlog', name: tr('Backlog'), en: 'Backlog' },
  { id: 'todo', name: tr('To Do'), en: 'To Do' },
  { id: 'progress', name: tr('In Progress'), en: 'In Progress' },
  { id: 'review', name: tr('Review'), en: 'Review' },
  { id: 'done', name: tr('Done'), en: 'Done' },
];
export const ST = Object.fromEntries(STATUSES.map(s => [s.id, s]));
export const PRIOS = [
  { id: 'urgent', name: tr('Urgent'), en: 'Urgent', w: 4 },
  { id: 'high', name: tr('High'), en: 'High', w: 3 },
  { id: 'medium', name: tr('Medium'), en: 'Medium', w: 2 },
  { id: 'low', name: tr('Low'), en: 'Low', w: 1 },
  { id: 'none', name: tr('No priority'), en: 'No priority', w: 0 },
];
export const PR = Object.fromEntries(PRIOS.map(p => [p.id, p]));
export const LABELS = [
  { id: 'design', name: tr('Design'), c: 'var(--violet)' },
  { id: 'frontend', name: tr('Frontend'), c: 'var(--blue)' },
  { id: 'backend', name: tr('Backend'), c: 'var(--teal)' },
  { id: 'research', name: tr('Research'), c: 'var(--amber)' },
  { id: 'content', name: tr('Content'), c: 'var(--rose)' },
  { id: 'bug', name: tr('Bug'), c: 'var(--red)' },
  { id: 'qa', name: 'QA', c: 'var(--green)' },
  { id: 'growth', name: tr('Growth'), c: 'var(--orange)' },
];
export const LB = Object.fromEntries(LABELS.map(l => [l.id, l]));
export const PSTAT = {
  planning: { name: tr('Planning'), en: 'Planning', c: 'var(--gray)' },
  active: { name: tr('In Progress'), en: 'In Progress', c: 'var(--blue)' },
  risk: { name: tr('At Risk'), en: 'At Risk', c: 'var(--red)' },
  hold: { name: tr('On Hold'), en: 'On Hold', c: 'var(--amber)' },
  complete: { name: tr('Completed'), en: 'Completed', c: 'var(--green)' },
};
export const PCOLORS = {
  indigo: '#5A67D8',
  blue: '#3B82C4',
  violet: '#8662C9',
  teal: '#23918A',
  rose: '#C54B78',
  amber: '#C48A1E',
  green: '#3D8E5F',
  slate: '#6B7280',
};
export const PICONS = [
  'globe',
  'smartphone',
  'megaphone',
  'rocket',
  'component',
  'building-2',
  'layout-grid',
  'palette',
  'code',
  'briefcase',
  'target',
  'layers',
  'zap',
  'heart',
  'folder',
  'sparkles',
];
export const ROLES = ['Owner', 'Admin', 'Member', 'Guest'];
export const TEAMS_SEED = [
  { id: 'design', name: 'Design', icon: 'palette', c: '#8662C9', desc: 'Product design, brand, and research' },
  { id: 'eng', name: 'Engineering', icon: 'code', c: '#3B82C4', desc: 'Web, mobile, and platform engineering' },
  { id: 'mkt', name: 'Marketing', icon: 'megaphone', c: '#C54B78', desc: 'Campaigns, content, and growth' },
  { id: 'product', name: 'Product', icon: 'target', c: '#C48A1E', desc: 'Roadmap, planning, and QA' },
];
