# Changelog

## 0.1.0 — 2026-04-06

Initial release.

- SQLite schema: pages, FTS5, embeddings, links, tags, timeline, raw_data, ingest_log, config
- CLI: init, get, put, search, query, list, stats, link, backlinks, tags, timeline, embed, export, import, ingest, serve, call, pipe
- MCP server: 13 tools, resources (brain://pages/, brain://index), prompts
- Skills: gbrain-ingest, gbrain-query, gbrain-maintain, gbrain-enrich, gbrain-briefing
- Hook: gbrain-ingest-session (auto-ingest on /new and /reset)
- Default DB path: ~/.openclaw/brain.db
