# Contributing

## Getting started

```bash
git clone https://github.com/imphillip/gbrain-openclaw
cd gbrain-openclaw
bun install
bun test
```

## How to contribute

This project follows the **fat skills, thin code** principle. Most of the intelligence lives in `skills/*/SKILL.md` files, not in the TypeScript source. Before writing code, ask whether the contribution belongs in a skill file instead.

### Improve a skill
The highest-value contributions are improvements to the skill files:
- Better workflows in `skills/ingest/SKILL.md`
- More precise search strategies in `skills/query/SKILL.md`
- New enrichment sources in `skills/enrich/SKILL.md`
- Additional lint checks in `skills/maintain/SKILL.md`

Edit the markdown, open a PR. No compilation needed.

### Add a new skill
Create `skills/<your-skill>/SKILL.md` with the OpenClaw frontmatter:
```yaml
---
name: gbrain-your-skill
description: One-line description.
metadata:
  openclaw:
    emoji: "..."
    requires:
      bins: [gbrain]
---
```

### Fix a bug or add a CLI feature
- Open an issue first to discuss
- Keep changes small and focused — one thing per PR
- No new runtime dependencies without discussion

### Report a bug
Open an issue with a minimal reproduction — what command you ran, what you expected, what happened.

## Before submitting a PR

```bash
bun test        # all tests must pass
bun run build   # binary must compile cleanly
```

## Code style

- TypeScript strict mode — no `any` unless truly necessary
- Fat skills over fat code — if logic belongs in a SKILL.md, put it there

## Commit messages

Plain English, present tense. Describe what the commit does, not what you did.
