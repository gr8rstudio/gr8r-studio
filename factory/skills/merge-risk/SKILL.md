---
name: merge-risk
description: Score the risk of merging a change across alignment, impact, verification, rollback cost and error detection, and produce a short review with an overall verdict. Use before approving or merging a PR.
---

# Merge risk

Assess how risky it is to merge a change, then present a compact review. The arithmetic is for your
internal reasoning only — keep numbers out of the output.

## Categories

Judge each category and assign a verdict where a higher number means more risk:

- **Alignment** — how closely the change matches the stated goal, spec and project conventions.
- **Impact** — blast radius: how much behaviour, how many users or paths, and how much code it touches.
- **Verification** — how strongly the change is backed by real checks and evidence; gaps raise risk.
- **Rollback cost** — how hard, slow or dangerous it is to undo; data migrations and irreversible
  actions raise risk.
- **Error detection** — how quickly a problem in production would be noticed; weak observability
  raises risk.

## Scoring (internal)

Verdict values: ✅ = 1 (low risk), 👀 = 2 (medium risk), ⚠️ = 3 (high risk).

Category weights: impact = 2, verification = 2, rollback cost = 1.5, error detection = 1,
alignment = 1.

Compute the overall score as the weighted average: multiply each verdict value by its weight, sum
the products, and divide by the total weight of 7.5. Map the result to an overall verdict:

- **Low** — overall below 1.5.
- **Medium** — overall from 1.5 up to but not including 2.25.
- **High** — overall 2.25 or above.

Do this calculation privately. Do not print the numeric score, the products or the weighted average.

## Output

Write a short section for each of the five categories. In each, give the verdict emoji and one or
two sentences of justification grounded in what you actually inspected. Finish with a single overall
verdict — Low, Medium or High — and a brief rationale. Do not reveal the numeric score.

If a category cannot be assessed from available evidence, say so and treat the gap as risk rather
than assuming the best.
