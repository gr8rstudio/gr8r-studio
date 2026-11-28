# Capability Map: Gr8r Factory

Status: approved by user 2026-11-28

| Module id        | Responsibility                                                                                                                                    | Depends on                       |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| `factory-config` | Config-as-code: `factory.yaml` schema, blueprint state machine, workers/stages/skills/automations files, validation + hot reload                  | —                                |
| `agent-runner`   | `AgentRunner` interface; opencode/claude/codex adapters; structured output parsing, usage/cost capture, timeouts, tool permissions                | —                                |
| `orchestrator`   | Git worktree + branch lifecycle, stage sequencing via blueprint, run state, event log, concurrency queue, human gates                             | `factory-config`, `agent-runner` |
| `factory-server` | Local HTTP API + SSE stream, webhook ingest with bearer auth, GitHub issue/PR adapter (`gh` CLI)                                                  | `orchestrator`                   |
| `quality-skills` | Static-check, UI-verification (Playwright screenshots) and merge-risk skills consumed by builder                                                  | `factory-config`                 |
| `automations`    | Triggers: manual composer, GitHub issues, error-monitor webhook with dedupe                                                                       | `factory-server`                 |
| `factory-ui`     | Control plane in Gr8r Studio: dashboard, runs list/table, run drawer with stage timeline + gates, blueprint viewer, factory inbox, API/SSE client | `factory-server` contract        |

Build order: `factory-config` → `agent-runner` → `orchestrator` → `factory-server` → `quality-skills` + `automations` + `factory-ui`.

The last three may be built in parallel once the `factory-server` API contract is fixed. Each module gets its own `spec/SPEC-<module-id>.md`, then `tasks/plan.md` + `tasks/todo.md`, then implementation in dependency order.
