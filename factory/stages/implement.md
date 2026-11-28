# Stage: implement

Implement an approved spec on its branch, verify it and hand the result to review.

## Inputs

- The approved spec at `specs/<short-name>.md`, its draft PR URL and the triage issue.

## Procedure

1. Confirm the spec is approved (`approved: true`) and check out the branch of the spec PR. If it is
   not approved, stop and report that instead of writing code.
2. Follow the repo's own guidance (`AGENTS.md`, `references/definition-of-done.md` and any loaded
   skills). Implement only what the spec covers; keep changes surgical.
3. Run the repo's static checks — at minimum lint, format check, tests and build as defined in
   `package.json`. Record exactly what you ran and the observed result; never report a check you did
   not run.
4. Push the branch and provide the PR URL. Do not merge.

## Guardrails

- No merge, no deploy, no unrelated refactors, no secrets or machine-specific absolute paths.
- If a check fails, fix the change or report the failure honestly; do not suppress the check.

## Output

Return only the following block:

```yaml
pr: https://github.com/<owner>/<repo>/pull/<n>
checks:
  - 'npm run lint: pass'
  - 'npm test: pass'
  - 'npm run format:check: pass'
  - 'npm run build: pass'
risk: medium # low | medium | high — self-assessment of change risk for review
```
