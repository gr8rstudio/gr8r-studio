/* ---------- FACTORY CONTROL PLANE ACTIONS ---------- */
import { A, IN } from './actions.js';
import { S } from '../core/store.js';
import { focusKey, render } from '../shell/render.js';
import { toast } from '../ui/toast.js';
import { openModal, closeModal } from '../overlays/modals.js';
import { createApiClient } from '../core/api.js';
import { createEventSourceClient } from '../core/eventsource.js';
import { applyFactoryEvent, applySnapshot, initialFactoryState, mapApiError } from '../core/factory-state.js';
import { esc } from '../core/utils.js';

S.factory = S.factory || initialFactoryState();

const token = () => sessionStorage.getItem('factory_token') || '';
const client = () => createApiClient({ token: token() });

function fail(error) {
  const { message } = mapApiError(error);
  S.factory.error = message;
  toast(message, 'err');
  render();
}

async function refresh() {
  if (!token()) {
    S.factory.status = 'disconnected';
    render();
    return;
  }
  S.factory.status = 'loading';
  render();
  try {
    const api = client();
    const [health, blueprint, runs] = await Promise.all([api.health(), api.blueprint(), api.listRuns()]);
    S.factory.online = !!health.ok;
    applySnapshot(S.factory, { runs, blueprint });
    S.factory.status = 'connected';
    S.factory.error = null;
  } catch (error) {
    S.factory.status = 'error';
    S.factory.error = mapApiError(error).message;
  }
  render();
}

function connectStream() {
  if (!token() || S.factory.stream) return;
  S.factory.stream = createEventSourceClient({
    url: '/api/events',
    onEvent: payload => {
      applyFactoryEvent(S.factory, payload);
      render();
    },
  });
  S.factory.stream.connect();
}

function ensureFactory() {
  if (token()) {
    refresh();
    connectStream();
  } else {
    S.factory.status = 'disconnected';
    render();
  }
}

A.factoryConnect = () => openModal({ type: 'factoryConnect' });

A.factoryConnectSubmit = form => {
  const value = form.querySelector('input')?.value.trim();
  if (!value) return toast('Enter the factory API token.', 'err');
  sessionStorage.setItem('factory_token', value);
  document.cookie = `factory_token=${encodeURIComponent(value)}; SameSite=Strict; path=/`;
  closeModal();
  ensureFactory();
};

A.factoryNewRun = () => openModal({ type: 'factoryRun' });

A.factoryRunSubmit = async form => {
  const request = form.querySelector('textarea')?.value.trim();
  if (!request) return toast('Describe the change first.', 'err');
  try {
    await client().startRun(request);
    closeModal();
    toast('Run queued.');
    refresh();
  } catch (error) {
    fail(error);
  }
};

A.factoryAnswer = async el => {
  const runId = S.ui.drawer?.id;
  if (!runId) return;
  const approved = el.dataset.v === 'approve';
  const feedback = document.querySelector('[data-in="factoryFeedback"]')?.value || '';
  try {
    await client().answerGate(runId, { approved, feedback: feedback.trim() || undefined });
    toast(approved ? 'Spec approved.' : 'Feedback sent.');
    refresh();
  } catch (error) {
    fail(error);
  }
};

A.factoryCancel = async () => {
  const runId = S.ui.drawer?.id;
  if (!runId) return;
  try {
    await client().cancel(runId);
    toast('Run cancelled.');
    refresh();
  } catch (error) {
    fail(error);
  }
};

A.factoryOpenRun = el => {
  S.ui.drawerOpener = focusKey(document.activeElement);
  S.ui.drawer = { type: 'factory', id: el.dataset.id };
  render();
};

A.factoryRefresh = el => {
  const key = el?.dataset?.k;
  if (key) S.factory.filter = { ...(S.factory.filter || {}), [key]: el.dataset.v };
  refresh();
};

IN.factoryFeedback = () => {};

/* Sidebar/route entries use A.go; bootstrap factory data on first visit. */
const goHandler = A.go;
if (typeof goHandler === 'function') {
  A.go = (el, event) => {
    goHandler(el, event);
    if (el?.dataset?.r?.startsWith('factory')) ensureFactory();
  };
}

A.factoryConnectHelp = () => openModal({ type: 'factoryConnect', note: esc('Run `npm run dev:factory` to start the local API.') });
