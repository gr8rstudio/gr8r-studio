# Spec: agent-runner — V1

Status: proposed — awaiting human approval
Capability map: [`spec/capability-map.md`](capability-map.md), module id `agent-runner`

## Objective

Provide one `AgentRunner` interface that executes a single stage prompt with a local CLI coding
agent and returns a normalised result: text, structured output, events, token usage and exit status.
The orchestrator owns worktrees, branches, scheduling and gates; this module owns only the process
invocation and the translation between CLI-specific output and our contract.

User: the `orchestrator` module and the factory engineer running `runners:doctor` to check which
adapters are available on this machine.

Success in one sentence: a stage can be run through `opencode`, `claude` or `codex` without the
orchestrator knowing which CLI is installed, and the result has the same shape every time.

### Runner contract

```js
const result = await runner.run({
  prompt: '...',              // full stage prompt, assembled by the orchestrator
  cwd: '/abs/worktree',        // orchestrator-owned worktree; never created here
  mode: 'write',               // 'read' | 'write' — maps to adapter permission flags
  agent: 'builder',            // optional adapter-specific agent/persona
  model: 'opencode/go-fast',   // optional, adapter-specific id
  schema: { type: 'object', properties: { ... }, required: [...] },
  timeoutMs: 900000,
  signal: abortSignal,
  onEvent: event => {},        // optional streaming callback
});

// result:
// { text, output, events, usage: { inputTokens, outputTokens, cachedInputTokens, costUsd },
//   sessionId, exitCode, durationMs }
```

## Tech Stack

- Node.js 22 (matches `.nvmrc` and CI), ES modules.
- No new runtime dependencies. `node:child_process` with argv arrays, `node:events`,
  `node:timers`, `node:assert` where needed.
- JSON Schema validation uses a small in-module validator for the subset we emit (objects with
  `required`, primitive types and `enum`). `ajv` is an open question, not an approved dependency.
- Tests: `node:test` + `node:assert/strict`, using fake CLI executables that emit canned output.

## Commands

```bash
npm test                                   # node --test tests/unit/runners/*.test.js + existing suites
npm run runners:doctor                     # node server/runners/doctor.js — adapter availability
npm run lint                               # eslint .
npm run format:check                       # prettier --check .
npm run build                              # vite build
```

## Project Structure

```text
server/runners/
  index.js          # createRunner(name), listRunners(), adapter registry
  process.js        # spawn with detached process group, timeouts, bounded output, kill group
  structured.js     # parse fenced YAML/JSON and validate against the minimal schema subset
  normalize.js      # usage + event normalisation across CLIs
  opencode.js       # `opencode run --format json --model ... --auto` adapter
  claude.js         # `claude -p --output-format json --json-schema ...` adapter
  codex.js          # `codex exec --json --output-schema ... --sandbox workspace-write` adapter
  doctor.js         # prints installed adapters and versions, exits non-zero if none available
tests/unit/runners/
  process.test.js structured.test.js normalize.test.js adapters.test.js
tests/fixtures/runners/
  opencode.json claude.json codex.jsonl long-running.mjs invalid-output.txt
docs/adr/0003-agent-runner-interface.md   # why one interface, argv arrays, no shell, no worktrees
```

## Code Style

Mirror `src/core/store.js` and `server/config/*`: named exports, plain functions over classes,
2-space indent, single quotes, semicolons, early returns, explicit errors. Example house style:

```js
export function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const j = JSON.parse(raw);
      if (j && j.data && j.data.tasks) return j;
    }
  } catch {
    /* storage blocked or corrupt */
  }
  return null;
}
```

Adapter shape:

```js
export function createOpencodeRunner() {
  return {
    name: 'opencode',
    async run(request) {
      const { argv } = buildArgs(request);
      const proc = runProcess(argv, request);
      return normalise(proc, parseOpencodeOutput);
    },
  };
}
```

## Testing Strategy

- Small unit tests with fake executables, no network and no API keys. Each adapter test supplies
  a canned fixture file for its CLI's output shape and asserts the normalised result.
- `process.test.js`: a fixture script that prints a lot of output and sleeps; assert truncation at
  the byte limit with a marker, timeout kills the whole process group, and `onEvent` receives lines.
- `structured.test.js`: valid JSON, valid fenced YAML, missing required field, wrong type, unknown
  enum value; invalid output throws `StructuredOutputError` and never returns partial data.
- `normalize.test.js`: each fixture's usage maps to the common shape; absent cost becomes `null`.
- `adapters.test.js`: assert argv arrays contain no shell string, `--dangerously-skip-permissions`
  and `--sandbox danger-full-access` never appear, and `mode: 'read'` produces read-only flags.
- Integration: one manual smoke run with `opencode` on a scratch worktree is recorded in the ADR,
  not in CI. `codex` is currently broken in this environment and is fixture-only until repaired.
- No coverage gate in V1; every exported function has a test.

## Boundaries

- **Always:** spawn with argv arrays and no shell; use a detached process group; kill the group on
  timeout/abort; bound stdout/stderr; validate structured output before returning it; normalise
  usage without inventing prices; update this spec before changing the contract.
- **Ask first:** new dependencies (notably `ajv`); changing the result shape; adding adapters;
  letting the runner create worktrees or branches; enabling permission bypasses; persisting usage
  prices.
- **Never:** interpolate prompts, config values or webhook payloads into a shell command; pass
  secrets as prompt text (env var names only); claim a check that did not run; merge or push from a
  runner; keep a partial result when validation fails.

## Success Criteria

- [ ] `npm test`, `npm run lint`, `npm run format:check`, `npm run build` pass on Node 22.
- [ ] `await createRunner('opencode' | 'claude' | 'codex')` returns adapters with identical
      `run()` shape. It is async because Claude and Codex are loaded with dynamic `import()`
      so the registry works when an adapter file is absent.
- [ ] `npm run runners:doctor` reports availability and version of each installed CLI without
      starting a session.
- [ ] Each adapter converts its fixture output into the normalised result, including usage tokens
      and `costUsd: null` where the CLI does not report a cost.
- [ ] Structured output is validated: valid JSON and fenced YAML pass; missing fields, wrong types
      and unknown enum values throw `StructuredOutputError`.
- [ ] A timeout or abort kills the process group; no child remains in the test.
- [ ] Output beyond the byte limit is truncated with an explicit marker.
- [ ] Tests assert argv arrays never contain shell metacharacters or permission-bypass flags.
- [ ] ADR `docs/adr/0003-agent-runner-interface.md` records the interface and rejected alternatives.

## Out of Scope (Deferred)

- Worktree/branch creation, commits, PRs — `orchestrator` owns them.
- Queueing, concurrency limits, retries and human gates — `orchestrator`.
- Pricing tables and cost estimation — later; V1 reports only what the CLI emits.
- Replaying runs for benchmarking — V2 outer loop.
- Remote/cloud runners and the Codex app server — V2.
- Live Codex verification — blocked by the broken local binary; fixture tests only.
- Changing stage prompts to JSON — prompts stay YAML-fenced; this module parses both JSON and YAML.

## Open Questions (proposed answers — confirm on approval)

1. JSON Schema validation: keep the minimal in-module validator, or add `ajv`? **Proposed: minimal
   validator**, add `ajv` only if a stage needs a schema feature it cannot express.
2. Codex adapter: implement it against official docs but verify only with fixtures until the local
   binary is repaired? **Proposed: yes.**
3. Model id `opencode/go-fast` from the blueprint — verify against `opencode models` before a live
   smoke run. **Proposed: yes, and update config if the id is invalid.**
4. Session resumption (`--session`, `claude -r`, `codex exec resume`): needed for multi-turn spec
   interviews, or will the orchestrator pass full context to each fresh invocation? **Proposed:
   fresh invocations in V1; resumption is V2.**

## Sources (official documentation)

- OpenCode CLI: <https://opencode.ai/docs/cli/> (`opencode run` for automation); local
  `opencode run --help` for `--format json`, `--model`, `--agent`, `--session`, `--auto`, `--file`.
- Claude Code CLI reference: <https://docs.claude.com/en/docs/claude-code/cli-reference>
  (`-p` print mode, `--output-format json`, `--json-schema`, `--max-turns`, `--allowedTools`,
  `--permission-prompts none`, `--model`, `--bare`).
- Codex non-interactive mode: <https://developers.openai.com/codex/non-interactive-mode>
  (`codex exec --json` JSONL events with `turn.completed.usage`, `--output-schema`,
  `-o/--output-last-message`, `--sandbox workspace-write`, `--ephemeral`).
