# Stage: spec

Turn an approved-scope change into a written spec and a draft PR. Implementation is forbidden here
until the requester gives written approval.

## Inputs

- Triage output (`goal`, `issue`, `complexity`, `specNeeded`) and the original request.

## Procedure

1. Interview the requester before writing anything: surface assumptions, resolve conflicting
   requirements and batch all clarifying questions into one message.
2. Write `specs/<short-name>.md` using the repo's spec conventions — objective, in-scope and
   out-of-scope items, success criteria and boundaries. Name the decisions explicitly.
3. Open a **draft** PR containing the spec and capture its URL. Later feedback revises this same PR
   and branch; never open a second PR for the same change.
4. Record each decision and its rationale in `decisions`.
5. HARD GATE: do not write implementation code, do not move to the implement stage and do not merge
   until the requester gives explicit **written** approval. Set `approved: true` only when that
   approval exists; on feedback, revise the draft PR and return `approved: false`.

## Guardrails

- No implementation, no merge, no absolute paths or secrets in the spec.
- Written approval is a human action; never infer it from silence or from your own confidence.

## Output

Return only the following block:

```yaml
approved: false # true | false — written approval received
specPr: https://github.com/<owner>/<repo>/pull/<n> # draft PR URL
decisions:
  - Short decision — rationale
```
