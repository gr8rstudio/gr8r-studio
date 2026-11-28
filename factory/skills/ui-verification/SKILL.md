---
name: ui-verification
description: Verify user-visible changes by driving the running app with Playwright, capturing screenshots or video as artifacts, and documenting the walk in the PR. Use for any change that affects what a user sees or does.
---

# UI verification

For user-visible changes, prove the behaviour in a real browser and leave a trail a reviewer can
inspect. Verification you could not perform must be reported, not implied.

## Procedure

1. Decide whether the change is user-visible. If it is purely non-visual (backend, config, or
   tooling with no UI surface), say so and skip the browser walk rather than fabricating one.
2. Bring up the app using the project's own start/dev command and confirm it is reachable. Use the
   running app; do not verify against a static file or a screenshot of a previous state.
3. With Playwright, drive the exact path that exercises the change. Walk it deliberately step by
   step (navigation, inputs, interactions, resulting states) rather than loading a single page.
4. Capture evidence as artifacts: screenshots at the states that matter, and a video of the walk
   where motion or sequencing matters. Give each artifact a descriptive name and note which step
   it shows.
5. Never commit media to the branch. Keep screenshots and video out of the repository and out of
   commits; attach them as artifacts or upload them to storage outside the branch, and reference
   them from the PR description.
6. Add a `## Visual proof` section to the PR description. In it, state the path walked as an
   ordered list of steps and, for each artifact, what it shows and at which step. A reviewer should
   be able to follow the path and match every artifact to a step.
7. If verification could not happen, say so explicitly in the `## Visual proof` section with the
   reason. Examples: the app would not start, a tool was unavailable, or a state was unreachable. Do
   not present a partial walk as complete.

## Rules

- Drive the real running app with Playwright; prove the changed behaviour, not just that a page loads.
- Capture screenshots/video as named artifacts and map each to a step in the `## Visual proof`
  section of the PR description.
- Never commit media to the branch.
- State explicitly when verification could not happen and why.
