# Gr8r Studio

A calm, structured project management workspace: home dashboard, inbox, my tasks, projects with
board / list / table / calendar / timeline / files views, members, teams, activity and settings.

Built with plain JavaScript ES modules and CSS, bundled by [Vite](https://vite.dev). There is no
UI framework and the app has no runtime dependency; the optional API server uses `pg` for Postgres.

![Gr8r Studio home dashboard](docs/preview.png)

## Getting started

Requires Node.js 18 or newer (`.nvmrc` pins 22).

```bash
npm install
npm run dev       # http://localhost:5173 with hot reload
npm run build     # production build in dist/
npm run preview   # serve the production build locally
npm run lint      # ESLint
npm run format    # Prettier
npm run server    # optional API server for VITE_STORAGE=api (see Data sources)
```

## Data sources

By default the workspace lives in this browser's localStorage. To keep it in a JSON file, SQLite
or Postgres instead, copy `.env.example` to `.env` and set:

| Variable         | Values                                                                                                    |
| ---------------- | --------------------------------------------------------------------------------------------------------- |
| `VITE_STORAGE`   | `local` (default) or `api`. Read at build time, so rebuild or restart `npm run dev` after changing it.    |
| `STORAGE_DRIVER` | `json` (default, `JSON_FILE`), `sqlite` (`SQLITE_FILE`, needs Node 22.13+) or `postgres` (`DATABASE_URL`) |
| `API_PORT`       | API server port, default `8787`                                                                           |

Then run the API server next to the app:

```bash
npm run server    # API on http://localhost:8787/api/workspace
npm run dev       # Vite forwards /api to it (so does npm run preview)
```

The server stores the whole workspace as one JSON document (`GET`/`PUT /api/workspace`), in one
row of a `workspace` table for SQLite and Postgres, which it creates on start. If the app cannot
load the workspace, it shows the offline bar, runs on demo data and saves nothing until the page
is reloaded, so the stored workspace is never overwritten. In production, serve the built app and
the API under the same origin (for example behind one reverse proxy); the server has no CORS or
authentication.

## Project structure

```
index.html              HTML entry; loads src/main.js
public/favicon.svg      brand mark
vite.config.js          Vite config, including the Lucide icon-subset plugin
eslint.config.js        lint rules (ESLint flat config); formatting by Prettier (.prettierrc.json)
.github/workflows/      CI: lint, format check, build
docs/preview.png        README screenshot
server/index.js         optional API server: workspace in a JSON file, SQLite or Postgres
.env.example            data source settings
src/
  main.js               entry: imports styles and modules, then boots the app
  styles/
    index.css           imports every stylesheet in cascade order
    tokens.css          colours, spacing, type, radius, the shared --gutter
    base.css  components.css  shell.css  panels.css  overlays.css  states.css  motion.css  responsive.css
    views/              list, board, table, calendar, timeline, projects & files
    pages/              settings, auth & onboarding
  core/                 utilities, constants, icons, store (state + lookups), storage adapters, theme
  data/seed.js          demo workspace data
  ui/                   shared render helpers, toasts, the select dropdown
  shell/                render loop and router, sidebar/topbar layout, skeletons, view engine
  components/           task list renderer
  pages/                one module per route
  views/                project views: board, table, calendar, timeline, files, overview
  overlays/             task drawer, modals, popovers, context menu, command palette
  features/             teams, subtasks, archive (rendering)
  actions/              user actions, event wiring, keyboard shortcuts, drag and drop
```

### Layers

Dependencies point downward:

1. `core/` and `data/` depend on nothing else in the app.
2. `ui/`, `shell/`, `components/`, `pages/`, `views/`, `overlays/` and `features/` render HTML from state.
3. `actions/` change state and re-render. Each action module registers its handlers on the
   shared action table (`A`) when it loads, so `main.js` imports them after `actions/actions.js`.

## Conventions

- **Rendering:** each page or view is a function that returns an HTML string from the store
  (`S`). `render()` rebuilds the shell and keeps focus and scroll positions.
- **Interactions:** elements declare `data-a="actionName"`. `actions/events.js` delegates the
  click to `A.actionName`. Inputs use `data-in`, blur handlers use `data-blur`.
- **Layout:** every page edge uses `var(--gutter)`, so the breadcrumb, page header, toolbar,
  list, table and board start on the same line.
- **Dropdowns:** write a normal `<select class="select">`. `ui/select.js` renders it as the
  design-system menu and keeps the native element as the source of truth.
- **Icons:** call `ic('name')` with any [Lucide](https://lucide.dev) icon name. The
  `virtual:icons` plugin bundles only the icons the source uses.

## Continuous integration

Every push and pull request runs lint, the format check and a production build
(`.github/workflows/ci.yml`).

## Deploy

`vercel.json` builds with Vite and serves `dist/`.

## License

[MIT](LICENSE) © 2026 Gr8r Studio
