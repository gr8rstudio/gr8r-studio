/* ---------- storage: where the workspace document is loaded from and saved to ----------
   Chosen at build time with VITE_STORAGE:
   - local (default): this browser's localStorage.
   - api: the server in server/, which keeps it in a JSON file, SQLite or Postgres.
   load() resolves to the document or null when there is none yet. Only the api adapter rejects
   (server unreachable or failing), so the store can tell "nothing saved" from "could not read". */
export const STORE_KEY = 'gr8r.v2';
const API = '/api/workspace';

const local = {
  async load() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null; /* storage blocked or corrupt: start from seed data */
    }
  },
  async save(doc) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(doc));
    } catch {
      /* storage full or blocked: keep working in memory */
    }
  },
};

let queue = Promise.resolve();
const api = {
  async load() {
    const r = await fetch(API);
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`GET ${API} failed: ${r.status}`);
    return r.json();
  },
  /* Saves run one after another so an older document never lands after a newer one. */
  save(doc) {
    const body = JSON.stringify(doc);
    queue = queue
      .then(() => fetch(API, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body }))
      .then(r => {
        if (!r.ok) throw new Error(`PUT ${API} failed: ${r.status}`);
      })
      .catch(e => console.error('Workspace not saved; the next change will try again.', e));
    return queue;
  },
};

export const storage = import.meta.env.VITE_STORAGE === 'api' ? api : local;
