# ADR-0001: Factory configuration format

## Status

Accepted — 2026-11-28

## Context

The factory needs a definition that agents can read, humans can review in a PR, and the service can
validate before any run starts. The Warp course model uses a `factory.yaml` blueprint plus markdown
files for workers, stages, skills and automations. We want the same separation without depending on
a hosted platform.

## Decision

- Store the definition in `factory/` in this repository: `factory.yaml` plus `workers/`, `stages/`,
  `skills/`, `automations/` and `runners/`.
- Parse with the `yaml` package. Duplicate mapping keys are rejected by the parser, so duplicate
  stage ids fail at read time.
- Express transitions as structured rules: `field == value`, `field != value`, `&&`, and
  `otherwise`. Parse into data; never evaluate config as code.
- Validate before building a model. Every issue names `file` and `field`; `loadFactoryConfig()`
  throws `ConfigError` instead of returning a partial model.
- Keep `targetRepo` relative in the file and resolve it against the config root in memory, so
  loading does not depend on process CWD.
- A `stage → stage` self-loop is allowed: it is the spec revision gate. Longer cycles are errors.
- A debounced watcher emits `config:changed`; changes apply to new runs only, never to an in-flight
  stage definition.

## Alternatives Considered

### JSON config

- Pros: no dependency, strict by default.
- Cons: comments are impossible, and the markdown prompt files still need a companion format.
  Rejected in favour of YAML with dedicated prompt files.

### LLM-judged free-text routing (`when: A spec is needed...`)

- Pros: flexible.
- Cons: non-deterministic, expensive, hard to test and replay. Rejected; structured rules are
  evaluated in code.

### Remote or database-backed config

- Pros: centralised across a team.
- Cons: needs auth, availability and migration design. Deferred to a later version.

## Consequences

- Adding a stage or worker requires a validated config change, which keeps the blueprint reviewable.
- Rule expressiveness is intentionally small; new operators need a spec change and tests.
- Automation and skill files are authored as prompts but are not yet discovered by the loader;
  `agent-runner` and `factory-server` will consume them in later modules.
