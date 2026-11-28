---
name: Manual request
description: Start a factory run from a chat message or the UI composer.
provider: chat
event: message
trigger: A user sends a message in chat or submits the factory UI composer.
---

# Manual request

The message text **is** the request. Pass it verbatim into the `triage` stage: preserve the requester's exact wording, links and acceptance criteria. Do not paraphrase, summarise or reinterpret it.

If details are missing, let `triage` ask the requester rather than inventing them. Do not open a duplicate issue for a manual request; create one only if `triage` decides the run needs one.
