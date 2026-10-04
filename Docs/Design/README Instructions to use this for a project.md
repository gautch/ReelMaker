This is how you will use this REPO.

Take note of "Prompt Artifact" section.

Team Document.
NASA Punk × Braun — Style Guide.md is your team document. It's the canonical reference for anyone working in the system — designers, developers, future collaborators. It lives in your repo and explains the why behind every decision, not just the rules.

Prompt Artifact.
nasa-punk-braun-claude-design-notes.md is a prompt artifact. Its only job is to be pasted into Claude's "Any other notes?" field when setting up a new project. It's a compressed version of the style guide written in a format Claude responds well to — dense, directive, table-heavy, with a hard do-not list.



So your repo should have all three files:

NASA Punk × Braun — Style Guide.md — the authoritative human-readable spec
nasa-punk-braun-ui-kit.html — the live component library
nasa-punk-braun-claude-design-notes.md — the Claude prompt, grab it when starting a new project and paste it into the notes field

The notes file references the other two, so Claude always knows to go read them for the full picture. Think of it as the on-ramp, not the destination.