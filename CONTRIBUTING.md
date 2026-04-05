# Contributing

## Getting started

```bash
git clone https://github.com/imphillip/gbrain-openclaw
cd gbrain-openclaw
bun install
bun test
```

## How to contribute

- **Bug reports** — open an issue with a minimal reproduction
- **Feature requests** — open an issue describing the use case first
- **Pull requests** — small, focused changes preferred; one thing per PR

## Before submitting a PR

```bash
bun test          # all tests must pass
bun run build     # binary must compile cleanly
```

## Areas that need work

- More importers (Notion export, Obsidian vault, Roam JSON)
- sqlite-vec integration for faster vector search at scale
- More enrichment sources beyond Crustdata/Exa
- Hook implementations for other OpenClaw events

## Code style

- TypeScript strict mode — no `any` unless truly necessary
- No new runtime dependencies without discussion
- Fat skills over fat code — if logic belongs in a SKILL.md, put it there

## Commit messages

Plain English, present tense. Describe what the commit does, not what you did.
