# Agent Skills (OpenCode)

This project uses the [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills)
workflow. Skills are installed under `.opencode/skills/`; shared checklists are in `references/`.
Optional lifecycle commands are in `.opencode/commands/` (`/spec`, `/plan`, `/build`, `/test`,
`/review`, `/ship`, `/constraints`).

## Core rules

- Before acting on any non-trivial task, check whether a skill applies and load it with the
  `skill` tool. Follow the skill workflow strictly; do not partially apply it.
- Work is gated: **capability map (if multi-capability) → spec → plan/tasks → build → verify →
  review → ship**. Never begin the next phase in the same turn as the previous one's approval.
- Never skip required steps (spec, tests, verification) to go faster.
- Surface assumptions before specifying. Stop and ask when requirements conflict or are unclear.
- Keep scope surgical. Touch only files required by the active spec/task.

## Intent → skill mapping

- Starting a session / deciding what applies → `using-agent-skills`
- Underspecified request → `interview-me`; vague idea to explore → `idea-refine`
- New project, feature, or significant change → `spec-driven-development`
- No quality bar written down → `constraint-driven-development`
- Spec → tasks → `planning-and-task-breakdown`
- Implementing code → `incremental-implementation` (+ `test-driven-development`)
- UI work → `frontend-ui-engineering`; accessibility → `accessibility-engineering`
- API / boundaries → `api-and-interface-design`
- Browser verification → `browser-testing-with-devtools`
- Something broke → `debugging-and-error-recovery`
- High-stakes / unfamiliar decision → `doubt-driven-development`
- Code review → `code-review-and-quality`; simplification → `code-simplification`
- Security → `security-and-hardening`; performance → `performance-optimization`
- Git / commits → `git-workflow-and-versioning`; docs / ADRs → `documentation-and-adrs`
- CI → `ci-cd-and-automation`; telemetry → `observability-and-instrumentation`
- Launch → `shipping-and-launch`

## Project conventions (from README.md)

- Plain JavaScript ES modules + CSS, bundled by Vite. No UI framework, no runtime dependency in
  the existing frontend.
- Pages/views are functions returning HTML strings from the store `S`; `render()` rebuilds the shell.
- Interactions declare `data-a="actionName"`; handlers register on the shared action table `A`.
- Layout edges use `var(--gutter)`; icons via `ic('lucide-name')`; theme via CSS tokens.
- CI runs lint, format check, and production build on every push and PR.

## Artifact conventions (agent-skills workflow)

- Capability map (when needed): `spec/capability-map.md`
- Specs: `spec/SPEC-<module-id>.md` (or root `SPEC.md` / `SPEC-<change>.md` for deltas)
- Plan: `tasks/plan.md` with a `Source spec:` line; task list: `tasks/todo.md`
- ADRs: `docs/adr/`

## Execution model

1. Determine whether any skill applies (even a small chance).
2. Load it with `skill({ name: '<skill-name>' })` and follow it exactly.
3. Only proceed to implementation after the required gates are satisfied and the human approves.
