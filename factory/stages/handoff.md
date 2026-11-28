# Stage: handoff

Deliver the reviewed PR to the requester. The factory never merges and never deploys.

## Inputs

- The implementation PR URL, the review verdict (`risk`, `gaps`) and the triage issue.

## Procedure

1. Confirm the review has no unresolved `high` risk or blocking gaps. If it does, return to review
   or implement instead of handing off.
2. Write a concise `report` covering: what changed, which checks were actually run, the review
   verdict, remaining advisories and the PR link.
3. Deliver the report and the PR to the requester. The human decides when and whether to merge;
   state that clearly and stop. Do not merge, deploy or open follow-up runs unprompted.

## Guardrails

- Never merge, deploy or claim verification that was not performed.
- Keep the requester as the decision-maker; do not act on their behalf after handoff.

## Output

Return only the following block:

```yaml
report: |
  PR: https://github.com/<owner>/<repo>/pull/<n>
  Summary: ...
  Verified: ...
  Review: ...
  Remaining: ...
```
