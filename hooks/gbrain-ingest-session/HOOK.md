---
name: gbrain-ingest-session
description: Save session transcript to the brain when /new or /reset is issued. Extracts entities and timeline entries from the conversation.
metadata:
  openclaw:
    emoji: "🧠"
    events: ["command:new", "command:reset"]
    requires:
      bins: [gbrain]
    install:
      - id: manual
        kind: manual
        label: "Add to ~/.openclaw/openclaw.json hooks section"
---

# GBrain Session Ingest Hook

Fires on `/new` and `/reset`. Takes the current session transcript, ingests it into the brain as a source document, then triggers the `gbrain-ingest` skill to extract entities and update pages.

## What it does

1. Serializes the session messages into a markdown transcript
2. Calls `gbrain ingest` to log the source document
3. The `gbrain-ingest` skill (if active) then reads it and updates brain pages

## Setup

Add to `~/.openclaw/openclaw.json`:

```json
{
  "hooks": {
    "internal": {
      "handlers": [
        {
          "event": "command:new",
          "module": "~/.openclaw/workspace/skills/gbrain-ingest-session/hook.js",
          "export": "default"
        },
        {
          "event": "command:reset",
          "module": "~/.openclaw/workspace/skills/gbrain-ingest-session/hook.js",
          "export": "default"
        }
      ]
    }
  }
}
```

## Manual alternative

If you prefer manual ingestion, paste a transcript or conversation into your OpenClaw session and say:
> "Ingest this conversation into the brain"

The `gbrain-ingest` skill will handle the rest.
