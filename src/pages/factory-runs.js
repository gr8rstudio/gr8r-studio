/* ---------- FACTORY RUNS ---------- */
import { esc } from '../core/utils.js';
import { ic } from '../core/icons.js';
import { filterRuns } from '../core/factory-state.js';
import { empty } from '../ui/helpers.js';
import { factoryError, factoryOffline, factorySkeleton, factoryState, newRunButton, refreshButton, runStatus, timeLabel } from './factory.js';

const STATUS_FILTERS = [
  ['', 'All'],
  ['queued', 'Queued'],
  ['running', 'Running'],
  ['awaiting_gate', 'Awaiting gate'],
  ['done', 'Done'],
  ['failed', 'Failed'],
  ['cancelled', 'Cancelled'],
];

function segment(key, label, options, current) {
  return `<div class="seg" role="group" aria-label="Filter by ${esc(label)}">${options
    .map(
      ([value, name]) =>
        `<button class="${current === value ? 'on' : ''}" aria-pressed="${current === value}" data-a="factoryRefresh" data-k="${key}" data-v="${esc(value)}">${esc(name)}</button>`,
    )
    .join('')}</div>`;
}

function stageOptions(state) {
  const fromBlueprint = state.blueprint?.stages;
  const ids = Array.isArray(fromBlueprint)
    ? fromBlueprint.map(stage => (typeof stage === 'string' ? stage : stage?.id)).filter(Boolean)
    : fromBlueprint && typeof fromBlueprint === 'object'
      ? Object.keys(fromBlueprint)
      : [];
  const seen = [
    ...ids,
    ...Object.values(state.runs || {})
      .map(run => run?.stageId)
      .filter(Boolean),
  ];
  return [...new Set(seen.map(String))];
}

function runRow(run) {
  return `<button class="fx-row fx-run" data-a="factoryOpenRun" data-id="${esc(run.id)}">
    ${runStatus(run.status)}
    <span class="mono fx-id">${esc(run.id)}</span>
    <span class="fx-req grow">${esc(run.request || 'No request description')}</span>
    <span class="fx-stage hide-m">${ic('git-branch', 12)}${esc(run.stageId || '—')}</span>
    <span class="fx-updated faint">${esc(timeLabel(run.updatedAt || run.createdAt))}</span>
    ${ic('chevron-right', 14)}
  </button>`;
}

export function pageFactoryRuns() {
  const state = factoryState();
  const runs = Object.values(state.runs || {});
  const head = `<div class="ph"><div><h1>Factory runs</h1><p>Every run moving through the blueprint.</p></div><div class="acts">${refreshButton()}${newRunButton()}</div></div>`;
  let body;
  if (state.error) body = `<section class="panel">${factoryError(state)}</section>`;
  else if (state.status === 'disconnected') body = `<section class="panel">${factoryOffline()}</section>`;
  else if (state.status === 'loading' && !runs.length) body = `<section class="panel">${factorySkeleton()}</section>`;
  else if (!runs.length)
    body = `<section class="panel">${empty('list-checks', 'No runs yet', 'Start a run from the dashboard to see it here.', `<button class="btn btn-primary btn-sm" data-a="factoryNewRun">${ic('plus', 13)}New run</button>`)}</section>`;
  else {
    const filters = state.filter || {};
    const status = filters.status || '';
    const stage = filters.stage || '';
    const stages = [['', 'All stages'], ...stageOptions(state).map(id => [id, id])];
    const visible = filterRuns(state, { status: status || undefined, stage: stage || undefined });
    const clear = `<button class="btn btn-secondary btn-sm" data-a="factoryRefresh" data-k="status" data-v="">${ic('rotate-ccw', 13)}Show all</button>`;
    body = `<div class="fx-toolbar">${segment('status', 'status', STATUS_FILTERS, status)}${segment('stage', 'stage', stages, stage)}<span class="fx-count num">${visible.length} of ${runs.length} runs</span></div>
      <section class="panel fx-runs" aria-label="Factory runs">${visible.length ? visible.map(runRow).join('') : empty('list-filter', 'No matching runs', 'Try another status or stage.', clear, 'sm')}</section>`;
  }
  return `<div class="page fx-page">${head}${body}</div>`;
}
