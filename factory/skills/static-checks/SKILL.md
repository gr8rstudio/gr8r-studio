---
name: static-checks
description: Run the target repository's own lint, test and build checks against a change and report exactly what ran and what passed. Use before claiming any code change is verified, or when asked for evidence that checks are green.
---

# Static checks

Prove a change is sound using the checks the target repository already defines — do not invent a
parallel standard. A check you did not actually run is not a result.

## Procedure

1. Discover the checks from the repository itself. Read its package manifest, scripts and CI
   configuration, and use the lint, test and build commands defined there. If a command is
   ambiguous, say what you found and ask rather than guessing.
2. Run each relevant command in the repository root, one at a time, and record the exact command
   string you invoked, its exit status, and the key output (pass count, failures, errors).
3. Report results verbatim. Name the command beside its outcome, e.g. the lint command with its
   result, the test command with its result, the build command with its result. Never upgrade a
   partial or skipped run into a pass, and never claim a check ran when it did not.
4. If a command cannot run — missing tool, missing dependency, blocked environment, or a change
   that makes it inapplicable — state that explicitly and give the reason. Treat "not run" as a
   distinct outcome from "passed" and "failed".
5. If a check fails, report the failing command and its output; fix the cause and re-run that check
   before reporting green. Do not silence, skip or weaken a check to make it pass.
6. Close with a short summary: which checks ran, which passed, which failed, and which could not
   run. Base the claim only on what you observed.

## Rules

- Use the repository's own commands and versions; do not substitute your own tooling.
- Report exact commands and exact results, including failures.
- Never claim a check that did not run.
- This skill produces evidence only; it does not commit, merge or deploy anything.
