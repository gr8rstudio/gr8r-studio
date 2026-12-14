/* =====================================================================
   API server for VITE_STORAGE=api: keeps the workspace document in a JSON file, SQLite or Postgres.
     GET /api/workspace   200 with the document, or 404 when none is saved yet
     PUT /api/workspace   saves the document sent as the request body (204)
   Settings come from the environment or .env (see .env.example):
     STORAGE_DRIVER  json (default) | sqlite | postgres
     JSON_FILE       json driver file      (default data/workspace.json)
     SQLITE_FILE     sqlite database file  (default data/workspace.db; needs Node 22.13+)
     DATABASE_URL    postgres connection string, e.g. postgres://user:pass@localhost:5432/gr8r
     API_PORT        port to listen on     (default 8787)
   ===================================================================== */
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';

try {
  process.loadEnvFile();
} catch {
  /* no .env file: use the environment as is */
}
const { STORAGE_DRIVER = 'json', JSON_FILE = 'data/workspace.json', SQLITE_FILE = 'data/workspace.db', DATABASE_URL, API_PORT = 8787 } = process.env;
const ID = 'default'; /* one workspace per database, stored as a single document */

/* Each driver resolves to { get(): JSON string | null, put(JSON string) }. */
const drivers = {
  async json() {
    await fs.mkdir(path.dirname(JSON_FILE), { recursive: true });
    return {
      async get() {
        try {
          return await fs.readFile(JSON_FILE, 'utf8');
        } catch (e) {
          if (e.code === 'ENOENT') return null;
          throw e;
        }
      },
      async put(doc) {
        await fs.writeFile(JSON_FILE + '.tmp', doc);
        await fs.rename(JSON_FILE + '.tmp', JSON_FILE); /* never leave a half-written file */
      },
    };
  },
  async sqlite() {
    const { DatabaseSync } = await import('node:sqlite');
    await fs.mkdir(path.dirname(SQLITE_FILE), { recursive: true });
    const db = new DatabaseSync(SQLITE_FILE);
    db.exec('CREATE TABLE IF NOT EXISTS workspace (id TEXT PRIMARY KEY, doc TEXT NOT NULL, updated_at TEXT NOT NULL)');
    const select = db.prepare('SELECT doc FROM workspace WHERE id = ?');
    const upsert = db.prepare(
      "INSERT INTO workspace (id, doc, updated_at) VALUES (?, ?, datetime('now')) ON CONFLICT (id) DO UPDATE SET doc = excluded.doc, updated_at = excluded.updated_at",
    );
    return {
      get: async () => select.get(ID)?.doc ?? null,
      put: async doc => void upsert.run(ID, doc),
    };
  },
  async postgres() {
    if (!DATABASE_URL) throw new Error('STORAGE_DRIVER=postgres needs DATABASE_URL');
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({ connectionString: DATABASE_URL });
    await pool.query('CREATE TABLE IF NOT EXISTS workspace (id text PRIMARY KEY, doc jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())');
    return {
      async get() {
        const { rows } = await pool.query('SELECT doc FROM workspace WHERE id = $1', [ID]);
        return rows.length ? JSON.stringify(rows[0].doc) : null;
      },
      async put(doc) {
        await pool.query('INSERT INTO workspace (id, doc) VALUES ($1, $2::jsonb) ON CONFLICT (id) DO UPDATE SET doc = excluded.doc, updated_at = now()', [
          ID,
          doc,
        ]);
      },
    };
  },
};

if (!drivers[STORAGE_DRIVER]) throw new Error(`Unknown STORAGE_DRIVER "${STORAGE_DRIVER}"; use json, sqlite or postgres`);
const store = await drivers[STORAGE_DRIVER]();

const send = (res, status, body) => {
  res.writeHead(status, body ? { 'Content-Type': 'application/json' } : {});
  res.end(body);
};
const error = (res, status, msg) => send(res, status, JSON.stringify({ error: msg }));

http
  .createServer(async (req, res) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/api/workspace') return error(res, 404, 'Not found');
    try {
      if (req.method === 'GET') {
        const doc = await store.get();
        return doc ? send(res, 200, doc) : error(res, 404, 'No workspace saved yet');
      }
      if (req.method === 'PUT') {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const body = Buffer.concat(chunks).toString('utf8');
        let doc;
        try {
          doc = JSON.parse(body);
        } catch {
          return error(res, 400, 'Body is not valid JSON');
        }
        if (!doc?.data?.tasks) return error(res, 400, 'Body is not a workspace document');
        await store.put(body);
        return send(res, 204);
      }
      res.setHeader('Allow', 'GET, PUT');
      error(res, 405, 'Method not allowed');
    } catch (e) {
      console.error(e);
      error(res, 500, 'Storage error');
    }
  })
  .listen(API_PORT, () => console.log(`Gr8r Studio API on http://localhost:${API_PORT}/api/workspace (${STORAGE_DRIVER} storage)`));
