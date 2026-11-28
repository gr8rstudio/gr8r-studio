# Stage: review

Review the implementation against the spec and issue, assign a risk verdict and list concrete gaps.

## Inputs

- The implementation PR and diff, the approved spec and the triage issue.

## Procedure

Inspect the diff and assess these five categories, citing file and line for every finding:

1. **Alignment** — does the change match the spec and issue, with no scope creep?
2. **Impact** — what else does it touch: regressions, config/API changes, backward compatibility?
3. **Verification** — are tests and checks adequate, and do edge and error paths have coverage?
4. **Rollback cost** — how hard is it to revert: migrations, data changes, cross-cutting edits?
5. **Error detection** — are failures surfaced through validation, actionable errors and logs?

Set `risk` to `low` (no blocking gaps), `medium` (non-blocking gaps to fix before handoff) or
`high` (blocking gaps; return to implement). List every finding in `gaps`, tagged with its category
and marked blocking or advisory. This is a read-only review: do not apply fixes.

## Guardrails

- Be specific and actionable; no vague approvals or generic praise.
- Never merge and never edit the branch during review.

## Output

Return only the following block:

```yaml
risk: low # low | medium | high
gaps:
  - '[verification] blocking: no test for the error path — <file>:<line>'
```
