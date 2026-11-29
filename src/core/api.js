/** Factory REST client. No DOM access at module load; `fetchImpl` is injectable. */

export class FactoryApiError extends Error {
  constructor(code, message, status = 0) {
    super(message);
    this.name = 'FactoryApiError';
    this.code = code;
    this.status = status;
  }
}

/** Build a client for the local factory server. The token is only ever sent as a header. */
export function createApiClient({ base = '/api', token, fetchImpl = fetch } = {}) {
  async function request(path, { method = 'GET', body } = {}) {
    const headers = { Authorization: `Bearer ${token}` };
    const init = { method, headers };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }

    let response;
    try {
      response = await fetchImpl(`${base}${path}`, init);
    } catch {
      throw new FactoryApiError('network_error', 'Factory API unreachable', 0);
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok) {
      const detail = payload?.error;
      const code = typeof detail?.code === 'string' && detail.code ? detail.code : 'request_failed';
      const message = typeof detail?.message === 'string' && detail.message ? detail.message : `Factory API request failed (${response.status})`;
      throw new FactoryApiError(code, message, response.status);
    }
    return payload;
  }

  return {
    health: () => request('/health'),
    blueprint: () => request('/blueprint'),
    listRuns: () => request('/runs'),
    getRun: id => request(`/runs/${encodeURIComponent(id)}`),
    startRun: requestText => request('/runs', { method: 'POST', body: { request: requestText } }),
    answerGate: (id, answer) => request(`/runs/${encodeURIComponent(id)}/answer`, { method: 'POST', body: answer }),
    cancel: id => request(`/runs/${encodeURIComponent(id)}/cancel`, { method: 'POST' }),
  };
}
