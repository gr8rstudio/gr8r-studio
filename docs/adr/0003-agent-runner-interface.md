# ADR-0003: One interface for local CLI agents

## Status

Proposed — 2026-11-29

## Date

2026-11-29

## Context

Each factory stage needs to run a prompt with a local coding agent. Three CLIs are available on the
target machines (`opencode`, `claude`, `codex`), each with different non-interactive flags, output
formats and usage reports. The orchestrator must not care which one is installed, must be able to
cancel a run without leaving orphaned children holding a worktree, and must receive structured stage
output that can drive deterministic blueprint rules.

Constraints: Node 22, no new runtime dependencies beyond those already approved, single local
process, human approval gates, and no shell interpolation of prompts or webhook payloads.

## Decision

- Define one `AgentRunner.run()` contract returning
  `{ text, output, events, usage, sessionId, exitCode, durationMs }`. Adapters translate to each
  CLI's non-interactive mode: `opencode run --format json`, `claude -p --output-format json`,
  `codex exec --json`.
- Spawn with argv arrays only, in a detached process group. Timeout and abort kill the whole group.
  stdout/stderr are bounded with an explicit truncation marker.
- Parse structured output from JSON, fenced JSON or fenced YAML and validate it against the minimal
  schema subset used by stage prompts. Invalid output throws; no partial result is returned.
- Normalise token usage to `{ inputTokens, outputTokens, cachedInputTokens, costUsd }`. When a CLI
  reports no cost, `costUsd` is `null` — prices are never inferred.
- The runner does not create worktrees, branches, commits or PRs, and does not queue or retry. Those
  belong to the orchestrator.
- Tests use fake executables and canned fixtures; no API keys or network in CI.
- Session resumption is deferred. V1 passes full context to each fresh invocation.

## Alternatives Considered

### Direct API/SDK calls instead of CLIs

- Pros: structured responses and usage are first-class.
- Cons: loses the user's existing CLI auth and tool setup; adds SDK dependencies and a second
  permission model. Rejected for V1.

### One shell command per stage (`sh -c "..."`)

- Pros: trivial to write.
- Cons: prompts and webhook payloads would be interpolated into shell strings, and cancelling the
  shell would not reliably kill grandchildren. Rejected on security and lifecycle grounds.

### Let each orchestrator stage call its CLI directly

- Pros: no abstraction layer.
- Cons: duplicates process handling in every stage and couples the blueprint to one vendor.
  Rejected.

### CLI session resumption for multi-turn spec interviews

- Pros: keeps conversation context in the CLI.
- Cons: three incompatible resume models and a harder replay story. Deferred to V2.

## Consequences

- Adding a fourth CLI means adding one adapter, not changing the orchestrator.
- The structured-output contract is intentionally small; a schema feature outside it requires a spec
  change and tests.
- The `opencode` JSON output shape is provisional until checked against a real run; the adapter must
  say so in code.
- The local `codex` binary is currently broken (`MODULE_NOT_FOUND` from a WSL path), so that adapter
  is verified with fixtures only. This is a known blocker for live verification.
- The blueprint's `opencode/go-fast` model id must be checked with `opencode models` before a live
  smoke run. Codex model forwarding is not implemented until the flag is verified locally.
- Claude print mode emits one final JSON document rather than a JSONL stream, so its `events` array
  is derived from that document; true per-line streaming is a follow-up decision.

## Sources

- OpenCode CLI: <https://opencode.ai/docs/cli/>; local `opencode run --help`.
- Claude Code CLI reference: <https://docs.claude.com/en/docs/claude-code/cli-reference>.
- Codex non-interactive mode: <https://developers.openai.com/codex/non-interactive-mode>.
