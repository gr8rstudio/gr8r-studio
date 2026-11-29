/* ---------- FACTORY RUN DRAWER ---------- */
import { esc } from '../core/utils.js';
import { ic } from '../core/icons.js';
import { S } from '../core/store.js';
import { cycleTime } from '../core/factory-state.js';
import { empty } from '../ui/helpers.js';
import { TERMINAL_STATUSES, durationLabel, eventMeta, factoryState, runStatus, timeLabel } from '../pages/factory.js';

/* SSE frames re-render the layer inside one animation frame. render() already restores focus and
   caret by element id; keeping the draft in the store means the recreated textarea keeps its text. */
document.addEventListener('input', event => {
  const el = event.target;
  if (el?.dataset?.in === 'factoryFeedback') S.ui.factoryFeedback = el.value;
});

function feedbackDraft(run) {
  if (S.ui.factoryFeedbackRun !== run.id) {
    S.ui.factoryFeedbackRun = run.id;
    S.ui.factoryFeedback = '';
  }
  return S.ui.factoryFeedback || '';
}

function stageEntries(run) {
  const entries = Object.entries(run.stages || {});
  const raw = factoryState().blueprint?.stages;
  const order = Array.isArray(raw)
    ? raw.map(stage => (typeof stage === 'string' ? stage : stage?.id)).filter(Boolean)
    : raw && typeof raw === 'object'
      ? Object.keys(raw)
      : [];
  const rank = id => {
    const i = order.indexOf(id);
    return i < 0 ? order.length : i;
  };
  return entries.sort((a, b) => rank(a[0]) - rank(b[0]));
}

function stageName(id) {
  const raw = factoryState().blueprint?.stages;
  const stage = Array.isArray(raw) ? raw.find(s => (typeof s === 'string' ? s : s?.id) === id) : raw?.[id];
  return stage && typeof stage === 'object' && stage.name ? stage.name : id;
}

function stageSection(run) {
  const entries = stageEntries(run);
  const list = entries.length
    ? `<ol class="fx-timeline">${entries
        .map(([id, stage]) => {
          const state = stage?.status || 'queued';
          const label = { running: 'Running', done: 'Done', queued: 'Queued' }[state] || state;
          const started = stage?.startedAt ? ` · started ${timeLabel(stage.startedAt)}` : '';
          const finished = stage?.finishedAt ? ` · finished ${timeLabel(stage.finishedAt)}` : '';
          return `<li class="fx-stage-item" data-state="${esc(state)}">
            <span class="fx-stage-dot">${ic(state === 'done' ? 'check' : state === 'running' ? 'loader-circle' : 'circle', 11)}</span>
            <span class="fx-stage-body"><span class="fx-stage-name">${esc(stageName(id))}</span><span class="fx-stage-meta">${esc(label)}${esc(started)}${esc(finished)}</span></span>
            ${run.stageId === id ? `<span class="fx-pill" data-state="${esc(run.status)}">${ic('arrow-right', 11)}<span>Current</span></span>` : ''}
          </li>`;
        })
        .join('')}</ol>`
    : empty('git-branch', 'No stages yet', 'Stages appear here once the run starts.', '', 'sm');
  return `<section class="dsec" aria-labelledby="fx-stages-h"><div class="dsec-h"><h3 id="fx-stages-h">Stage timeline</h3><span class="cnt num">${entries.length}</span></div>${list}</section>`;
}

function outputValue(value) {
  if (typeof value === 'string') return `<span>${esc(value)}</span>`;
  if (typeof value === 'number' || typeof value === 'boolean') return `<span class="mono">${esc(String(value))}</span>`;
  try {
    return `<pre><code>${esc(JSON.stringify(value, null, 2))}</code></pre>`;
  } catch {
    return `<span class="faint">This output could not be displayed.</span>`;
  }
}

function outputsSection(run) {
  const entries = Object.entries(run.outputs || {}).filter(([, value]) => value != null);
  const list = entries.length
    ? `<dl class="fx-outputs">${entries
        .map(([stage, value]) => `<div class="fx-output"><dt><span class="mono">${esc(stage)}</span></dt><dd>${outputValue(value)}</dd></div>`)
        .join('')}</dl>`
    : `<p class="faint fx-note">No outputs recorded yet.</p>`;
  return `<section class="dsec" aria-labelledby="fx-outputs-h"><div class="dsec-h"><h3 id="fx-outputs-h">Structured outputs</h3><span class="cnt num">${entries.length}</span></div>${list}</section>`;
}

const compact = value => {
  try {
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
  } catch {
    return '[unavailable]';
  }
};

function logRow(event) {
  const meta = eventMeta(event?.type);
  const data = event?.data;
  const detail =
    data && typeof data === 'object' && !Array.isArray(data)
      ? Object.entries(data)
          .map(([key, value]) => `${key}=${compact(value)}`)
          .join(' · ')
      : data == null
        ? ''
        : compact(data);
  return `<div class="fx-row">
    <span class="fx-ev-icon">${ic(meta.icon, 13)}</span><span class="fx-ev-name">${esc(meta.name)}</span>
    ${event?.stageId ? `<span class="fx-stage">${ic('git-branch', 11)}${esc(event.stageId)}</span>` : ''}
    <span class="sp"></span>${detail ? `<span class="fx-ev-ctx trunc" title="${esc(detail)}">${esc(detail)}</span>` : ''}
    <time class="fx-ev-time">${esc(timeLabel(event?.at))}</time>
  </div>`;
}

function eventsSection(run) {
  const events = (factoryState().events || []).filter(event => event?.runId === run.id);
  const list = events.length
    ? `<div class="fx-log" data-keep="factory-log:${esc(run.id)}">${events.map(logRow).join('')}</div>`
    : empty('activity', 'No events yet', 'Events for this run will stream in live.', '', 'sm');
  return `<section class="dsec" aria-labelledby="fx-log-h"><div class="dsec-h"><h3 id="fx-log-h">Event log</h3><span class="cnt num">${events.length}</span></div>${list}</section>`;
}

function gateSection(run) {
  if (run.gate) {
    const stage = run.gate.stageId || run.stageId || 'spec';
    return `<section class="dsec fx-gate-form" aria-labelledby="fx-gate-form-h">
      <div class="dsec-h"><h3 id="fx-gate-form-h">Spec gate</h3><span class="fx-pill" data-state="awaiting_gate">${ic('hand', 11)}<span>Decision needed</span></span></div>
      <p class="fx-note">Review the spec for <span class="mono">${esc(stage)}</span>. Approve to continue, or send feedback to revise the same spec.</p>
      <div class="field">
        <label class="label" for="factory-feedback">Feedback <span class="faint">(optional)</span></label>
        <textarea class="textarea" id="factory-feedback" data-in="factoryFeedback" rows="3" placeholder="What should change?">${esc(feedbackDraft(run))}</textarea>
        <span class="hint">Included with your decision. Leave blank to approve as-is.</span>
      </div>
      <div class="fx-gate-actions">
        <button class="btn btn-primary" data-a="factoryAnswer" data-v="approve" data-id="${esc(run.id)}">${ic('check', 14)}Approve</button>
        <button class="btn btn-secondary" data-a="factoryAnswer" data-v="reject" data-id="${esc(run.id)}">${ic('x', 14)}Reject with feedback</button>
      </div>
    </section>`;
  }
  if (run.gateAnswer) {
    /* The answer is on its way; a later gate on this run gets a fresh form, not stale feedback. */
    S.ui.factoryFeedback = '';
    S.ui.factoryFeedbackRun = null;
    const approved = run.gateAnswer?.approved === true;
    const feedback = typeof run.gateAnswer?.feedback === 'string' ? run.gateAnswer.feedback : '';
    return `<section class="dsec"><div class="dsec-h"><h3>Spec gate</h3>${runStatus(run.status)}</div>
      <div class="alert ${approved ? 'ok' : 'danger'}">${ic(approved ? 'circle-check' : 'circle-alert', 15)}<span><b>${approved ? 'Spec approved' : 'Changes requested'}.</b> Waiting for the next stage to start.</span></div>
      ${feedback ? `<div class="fx-report">${esc(feedback)}</div>` : ''}
    </section>`;
  }
  return '';
}

function reportUrl(report) {
  const candidates =
    typeof report === 'string' ? [report] : [report?.url, report?.prUrl, report?.pr_url, report?.html_url, report?.link, report?.pr?.url, report?.pr?.html_url];
  return candidates.find(value => typeof value === 'string' && /^https?:\/\/\S+$/i.test(value.trim()))?.trim() || null;
}

function reportSection(report) {
  if (!report) {
    return `<section class="dsec"><div class="dsec-h"><h3>Handoff</h3></div><p class="faint fx-note">No pull request has been handed off yet.</p></section>`;
  }
  const url = reportUrl(report);
  const summary = typeof report === 'string' ? report : report?.summary || report?.title || report?.message || report?.body || '';
  return `<section class="dsec"><div class="dsec-h"><h3>Handoff</h3>${url ? `<span class="fx-pill" data-state="done">${ic('circle-check', 11)}<span>PR handed off</span></span>` : ''}</div>
    ${url ? `<a class="btn btn-secondary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${ic('git-pull-request', 14)}Open pull request${ic('external-link', 12)}</a>` : `<p class="faint fx-note">Report received; no pull-request link was published.</p>`}
    ${summary ? `<div class="fx-report">${esc(summary)}</div>` : ''}
  </section>`;
}

function cancelSection(run) {
  if (TERMINAL_STATUSES.includes(run.status)) return '';
  return `<section class="dsec fx-danger-zone"><button class="btn btn-danger-ghost" data-a="factoryCancel" data-id="${esc(run.id)}">${ic('ban', 14)}Cancel run</button><p class="fx-note">Stops the active stage and ends this run.</p></section>`;
}

export function factoryDrawerHtml(run) {
  const u = S.ui;
  const enter = u.fx?.drawer ? ' enter' : '';
  const full = u.drawerFull ? ' full' : '';
  if (!run) {
    return `<aside class="drawer fx-drawer${full}${enter}" role="dialog" aria-modal="${!!u.drawerFull}" aria-labelledby="fx-d-h" tabindex="-1">
      <h2 class="sr" id="fx-d-h">Run unavailable</h2>
      <div class="drawer-h"><span class="faint">Factory run</span><span class="sp"></span><button class="ibtn ibtn-sm" data-a="closeDrawer" data-tip="Close  Esc" aria-label="Close">${ic('x', 16)}</button></div>
      <div class="drawer-b" data-keep="factory-drawer:missing">${empty('cloud-alert', 'Run unavailable', 'This run is no longer in the factory state. Refresh the runs list.', '', 'err sm')}</div>
    </aside>`;
  }
  const cycle = cycleTime(run);
  return `<aside class="drawer fx-drawer${full}${enter}" role="dialog" aria-modal="${!!u.drawerFull}" aria-labelledby="fx-d-h" tabindex="-1">
    <h2 class="sr" id="fx-d-h">Factory run ${esc(run.id)}</h2>
    <div class="drawer-h"><span class="mono faint">${esc(run.id)}</span>${runStatus(run.status)}<span class="sp"></span><button class="ibtn ibtn-sm" data-a="closeDrawer" data-tip="Close  Esc" aria-label="Close">${ic('x', 16)}</button></div>
    <div class="drawer-b" data-keep="factory-drawer:${esc(run.id)}">
      <div class="fx-d-summary">
        <p class="fx-d-title">${esc(run.request || 'Factory run')}</p>
        <div class="fx-d-meta">
          <span>${ic('git-branch', 12)}Stage: ${esc(run.stageId || '—')}</span>
          <span>${ic('clock', 12)}Updated ${esc(timeLabel(run.updatedAt || run.createdAt))}</span>
          ${run.finishedAt ? `<span>${ic('circle-check', 12)}Finished ${esc(timeLabel(run.finishedAt))}</span>` : ''}
          ${cycle != null ? `<span>${ic('timer', 12)}Cycle ${esc(durationLabel(cycle))}</span>` : ''}
        </div>
      </div>
      ${gateSection(run)}
      ${reportSection(run.report)}
      ${stageSection(run)}
      ${outputsSection(run)}
      ${eventsSection(run)}
      ${cancelSection(run)}
    </div>
  </aside>`;
}
