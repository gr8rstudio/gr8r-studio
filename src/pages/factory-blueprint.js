/* ---------- FACTORY BLUEPRINT (READ ONLY) ---------- */
import { esc } from '../core/utils.js';
import { ic } from '../core/icons.js';
import { empty } from '../ui/helpers.js';
import { factoryError, factoryOffline, factorySkeleton, factoryState, refreshButton } from './factory.js';

function stageEntries(blueprint) {
  const raw = blueprint?.stages;
  if (Array.isArray(raw)) {
    return raw.map((stage, i) => (typeof stage === 'string' ? { id: stage } : { ...stage, id: stage?.id ?? `stage-${i + 1}` }));
  }
  if (raw && typeof raw === 'object') {
    return Object.entries(raw).map(([id, stage]) => (typeof stage === 'string' ? { id } : { ...stage, id: stage?.id ?? id }));
  }
  return [];
}

function transitionLabel(transition) {
  if (typeof transition === 'string') return { to: transition, rule: 'Otherwise' };
  const to = transition?.stage ?? transition?.to ?? 'end';
  const when = transition?.when;
  const rule = transition?.rule;
  let label = 'Otherwise';
  if (typeof when === 'string' && when.trim()) label = when;
  else if (rule?.kind === 'match' && Array.isArray(rule.conditions)) {
    label = rule.conditions.map(c => `${c.field} ${c.op} ${String(c.value)}`).join(' && ');
  } else if (typeof rule?.kind === 'string' && rule.kind !== 'otherwise') label = rule.kind;
  return { to, rule: label };
}

function stageCard(stage, start, index, fallbackWorker) {
  const transitions = stage.transitions ?? stage.to ?? [];
  const list = Array.isArray(transitions) ? transitions : [transitions];
  const outputs = Array.isArray(stage.outputs) ? stage.outputs : [];
  const worker = stage.worker || fallbackWorker || '';
  const chips = list.filter(Boolean).map(transitionLabel);
  return `<section class="fx-bp-stage">
    <div class="fx-bp-head"><span class="fx-bp-num">${String(index + 1).padStart(2, '0')}</span><h2>${esc(stage.name || stage.id)}</h2>${stage.id === start ? `<span class="fx-pill" data-state="running">${ic('play', 11)}<span>Start</span></span>` : ''}</div>
    <dl class="fx-bp-meta">
      <div><dt>${ic('user', 13)}Worker</dt><dd>${worker ? esc(worker) : '<span class="faint">Not published by API</span>'}</dd></div>
      <div><dt>${ic('file-text', 13)}Prompt</dt><dd>${stage.prompt ? `<span class="mono">${esc(stage.prompt)}</span>` : '<span class="faint">—</span>'}</dd></div>
      <div><dt>${ic('braces', 13)}Outputs</dt><dd>${outputs.length ? outputs.map(name => `<span class="fx-chip mono">${esc(name)}</span>`).join('') : '<span class="faint">—</span>'}</dd></div>
    </dl>
    <div class="fx-bp-flow"><span class="fx-bp-label">${ic('git-branch', 13)}Transitions</span>${chips.length ? chips.map(({ to, rule }) => `<span class="fx-chip">${ic('arrow-right', 12)}<b>${esc(to)}</b><span class="fx-rule">${esc(rule)}</span></span>`).join('') : '<span class="faint">Not published by API</span>'}</div>
  </section>`;
}

export function pageFactoryBlueprint() {
  const state = factoryState();
  const blueprint = state.blueprint;
  const head = `<div class="ph"><div><h1>Blueprint</h1><p>${blueprint?.name ? esc(blueprint.name) : 'The stages a factory run moves through.'}</p></div><div class="acts">${refreshButton()}<span class="fx-pill" data-state="queued">${ic('lock', 11)}<span>Read only</span></span></div></div>`;
  let body;
  if (state.error) body = `<section class="panel">${factoryError(state)}</section>`;
  else if (state.status === 'disconnected') body = `<section class="panel">${factoryOffline()}</section>`;
  else if (state.status === 'loading' && !blueprint) body = `<section class="panel">${factorySkeleton()}</section>`;
  else if (!blueprint)
    body = `<section class="panel">${empty('git-branch', 'Blueprint unavailable', 'The factory did not publish a blueprint. Try again once the API is reachable.', `<button class="btn btn-secondary btn-sm" data-a="factoryRefresh">${ic('refresh-cw', 13)}Try again</button>`)}</section>`;
  else {
    const stages = stageEntries(blueprint);
    body = stages.length
      ? `<div class="fx-bp">${stages.map((stage, i) => stageCard(stage, blueprint.start, i, blueprint.worker)).join('')}</div>`
      : `<section class="panel">${empty('git-branch', 'No stages published', 'The blueprint contains no stages yet.', `<button class="btn btn-secondary btn-sm" data-a="factoryRefresh">${ic('refresh-cw', 13)}Refresh</button>`)}</section>`;
  }
  return `<div class="page fx-page">${head}${body}</div>`;
}
