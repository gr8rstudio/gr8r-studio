/* ---------- FACTORY DASHBOARD ---------- */
import { ago, esc, iso } from '../core/utils.js';
import { ic } from '../core/icons.js';
import { S } from '../core/store.js';
import { cycleTime, gatedRuns, initialFactoryState } from '../core/factory-state.js';
import { empty } from '../ui/helpers.js';

/* The store slice is installed by the factory actions module. The fallback keeps the pages renderable
   on a first paint that happens before that module runs (or when the actions module is not loaded). */
const FALLBACK = initialFactoryState();
export const factoryState = () => S.factory || FALLBACK;

export const ACTIVE_STATUSES = ['queued', 'running', 'awaiting_gate'];
export const TERMINAL_STATUSES = ['done', 'failed', 'cancelled'];

const STATUS = {
  queued: { name: 'Queued', icon: 'hourglass' },
  running: { name: 'Running', icon: 'loader-circle' },
  awaiting_gate: { name: 'Awaiting gate', icon: 'hand' },
  done: { name: 'Done', icon: 'circle-check' },
  failed: { name: 'Failed', icon: 'circle-alert' },
  cancelled: { name: 'Cancelled', icon: 'circle-x' },
};

export function runStatus(status) {
  const s = STATUS[status] || { name: status || 'Unknown', icon: 'circle-dot' };
  return `<span class="fx-pill" data-state="${esc(status || 'unknown')}">${ic(s.icon, 12)}<span>${esc(s.name)}</span></span>`;
}

const EVENT = {
  'run.created': { name: 'Run created', icon: 'play' },
  'run.updated': { name: 'Run updated', icon: 'pencil' },
  'stage.started': { name: 'Stage started', icon: 'play' },
  'stage.finished': { name: 'Stage finished', icon: 'circle-check' },
  'gate.opened': { name: 'Gate opened', icon: 'hand' },
  'gate.answered': { name: 'Gate answered', icon: 'check-check' },
  'run.done': { name: 'Run done', icon: 'circle-check' },
  'run.failed': { name: 'Run failed', icon: 'circle-alert' },
  'run.cancelled': { name: 'Run cancelled', icon: 'circle-x' },
  'webhook.received': { name: 'Webhook received', icon: 'activity' },
};

export function eventMeta(type) {
  return EVENT[type] || { name: typeof type === 'string' && type ? type : 'Event', icon: 'activity' };
}

export function timeNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const n = Date.parse(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

export function timeLabel(value) {
  const n = timeNumber(value);
  return n == null ? '—' : ago(n);
}

export function durationLabel(ms) {
  if (ms == null || !Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)} s`;
  return `${Math.round(ms / 60000)} min`;
}

export function factoryError(state, title = 'Factory unreachable') {
  const detail = state.error || 'The factory API could not be reached. Check that the local server is running.';
  return empty(
    'wifi-off',
    title,
    detail,
    `<button class="btn btn-secondary btn-sm" data-a="factoryRefresh">${ic('refresh-cw', 13)}Try again</button>`,
    'err sm',
  );
}

export function factoryOffline() {
  return empty(
    'plug',
    'Connect to the factory',
    'Add the local API token to load runs, the blueprint and live events.',
    `<button class="btn btn-primary btn-sm" data-a="factoryConnect">${ic('key-round', 13)}Connect</button>`,
    'sm',
  );
}

export function factorySkeleton(kind = 'rows') {
  const line = '<div class="sk"></div>';
  if (kind === 'kpi') {
    return `<div class="fx-skel-grid" role="status" aria-label="Loading factory metrics" aria-busy="true">${line.repeat(4)}</div>`;
  }
  return `<div class="fx-skel" role="status" aria-label="Loading factory runs" aria-busy="true">${line.repeat(4)}</div>`;
}

export const newRunButton = (secondary = false) =>
  `<button class="btn ${secondary ? 'btn-secondary' : 'btn-primary'}" data-a="factoryNewRun">${ic('plus', 14)}New run</button>`;

export const refreshButton = () => `<button class="btn btn-secondary" data-a="factoryRefresh">${ic('refresh-cw', 14)}Refresh</button>`;

function gateCard(run) {
  const stage = run.gate?.stageId || run.stageId || 'spec';
  return `<button class="fx-gate-card" data-a="factoryOpenRun" data-id="${esc(run.id)}">
    <span class="fx-gate-top">${ic('hand', 14)}<span class="fx-gate-title">Gate on ${esc(stage)}</span><span class="sp"></span><span class="mono faint">${esc(run.id)}</span></span>
    <span class="fx-req">${esc(run.request || 'No request description')}</span>
    <span class="fx-gate-foot"><span>${ic('clock', 12)}Opened ${esc(timeLabel(run.gate?.openedAt ?? run.updatedAt))}</span><span class="sp"></span><span class="fx-linkish">Review gate ${ic('arrow-right', 13)}</span></span>
  </button>`;
}

function eventRow(event) {
  const meta = eventMeta(event?.type);
  const context = [event?.stageId, event?.runId]
    .filter(Boolean)
    .map(v => esc(v))
    .join(' · ');
  const attrs = event?.runId ? ` data-a="factoryOpenRun" data-id="${esc(event.runId)}"` : '';
  const tag = event?.runId ? 'button' : 'div';
  return `<${tag} class="fx-row"${attrs}>
    <span class="fx-ev-icon">${ic(meta.icon, 13)}</span><span class="fx-ev-name">${esc(meta.name)}</span><span class="fx-ev-ctx trunc">${context}</span>
    <span class="sp"></span><time class="fx-ev-time">${esc(timeLabel(event?.at))}</time>
  </${tag}>`;
}

function dashboardBody(state) {
  const runs = Object.values(state.runs || {});
  // The reducer keeps awaiting_gate after an answer until the next stage starts; only open gates need a decision.
  const gates = gatedRuns(state).filter(run => run.gate);
  const done = runs.filter(run => run.status === 'done');
  const today = iso(new Date());
  const doneToday = done.filter(run => {
    const at = timeNumber(run.finishedAt);
    return at != null && iso(new Date(at)) === today;
  }).length;
  const times = done.map(cycleTime).filter(value => value != null);
  const avg = times.length ? times.reduce((sum, value) => sum + value, 0) / times.length : null;
  const active = runs.filter(run => ACTIVE_STATUSES.includes(run.status)).length;
  const events = [...(state.events || [])].reverse().slice(0, 6);

  return `<div class="fx-dash">
    <section class="panel fx-gate" aria-labelledby="fx-gate-h">
      <div class="panel-h"><h2 id="fx-gate-h">Needs your review</h2><span class="cnt num">${gates.length}</span><div class="acts"><button class="btn btn-sm btn-ghost" data-a="go" data-r="factory-runs">${ic('list-checks', 13)}All runs</button></div></div>
      <div class="panel-b">${gates.length ? gates.map(gateCard).join('') : empty('circle-check', 'No gates waiting', 'Runs that need a decision will show up here.', '', 'sm')}</div>
    </section>
    <div class="stats fx-kpis" aria-label="Factory metrics">
      <div class="stat"><span class="k">${ic('circle-dashed', 14)}Active runs</span><span class="v num">${active}</span><span class="d">${active ? 'queued, running or gated' : 'nothing in flight'}</span></div>
      <div class="stat"><span class="k">${ic('hand', 14)}Awaiting gate</span><span class="v num">${gates.length}</span><span class="d ${gates.length ? 'bad' : ''}">${gates.length ? 'need a decision' : 'all clear'}</span></div>
      <div class="stat"><span class="k">${ic('circle-check', 14)}Done today</span><span class="v num">${doneToday}</span><span class="d">of ${done.length} completed</span></div>
      <div class="stat"><span class="k">${ic('timer', 14)}Avg cycle time</span><span class="v num">${esc(durationLabel(avg))}</span><span class="d">first start to last finish</span></div>
    </div>
    <section class="panel" aria-labelledby="fx-events-h">
      <div class="panel-h"><h2 id="fx-events-h">Recent events</h2><span class="cnt num">${(state.events || []).length}</span></div>
      <div class="panel-b">${events.length ? events.map(eventRow).join('') : empty('activity', 'No events yet', 'Live factory events will appear here as runs progress.', '', 'sm')}</div>
    </section>
  </div>`;
}

export function pageFactory() {
  const state = factoryState();
  const head = `<div class="ph"><div><h1>Factory</h1><p>What the factory is doing, and what needs you.</p></div><div class="acts">${refreshButton()}${newRunButton()}</div></div>`;
  let body;
  if (state.error) body = `<section class="panel">${factoryError(state)}</section>`;
  else if (state.status === 'disconnected') body = `<section class="panel">${factoryOffline()}</section>`;
  else if (state.status === 'loading' && !Object.keys(state.runs || {}).length) {
    body = `<div class="fx-dash">${factorySkeleton('kpi')}<section class="panel">${factorySkeleton()}</section></div>`;
  } else body = dashboardBody(state);
  return `<div class="page fx-page">${head}${body}</div>`;
}
