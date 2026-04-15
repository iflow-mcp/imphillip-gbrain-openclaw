#!/usr/bin/env node
import { getDb, initSchema } from "./core/db";

async function main() {
  const args = process.argv.slice(2);

  // Parse global flags
  let dbPath: string | undefined;
  let jsonMode = false;

  const filteredArgs: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--db" && args[i + 1]) {
      dbPath = args[++i];
    } else if (args[i] === "--json") {
      jsonMode = true;
    } else {
      filteredArgs.push(args[i]);
    }
  }

  const [command, ...rest] = filteredArgs;

  // --tools-json: tool discovery
  if (args.includes("--tools-json")) {
    const { readFileSync } = await import("fs");
    const { join } = await import("path");
    // Output a simplified tool manifest
    const tools = [
      { name: "brain_search", description: "FTS5 full-text search", usage: "gbrain call brain_search '{\"query\":\"...\"}'" },
      { name: "brain_query", description: "Semantic search (FTS5 + vector)", usage: "gbrain call brain_query '{\"question\":\"...\"}'" },
      { name: "brain_get", description: "Read a page by slug", usage: "gbrain call brain_get '{\"slug\":\"...\"}'" },
      { name: "brain_put", description: "Write/update a page", usage: "gbrain call brain_put '{\"slug\":\"...\",\"content\":\"...\"}'" },
      { name: "brain_list", description: "List pages with filters", usage: "gbrain call brain_list '{\"type\":\"person\",\"tag\":\"...\",\"limit\":50}'" },
      { name: "brain_stats", description: "Brain statistics", usage: "gbrain call brain_stats '{}'" },
      { name: "brain_timeline", description: "Get timeline entries", usage: "gbrain call brain_timeline '{\"slug\":\"...\"}'" },
      { name: "brain_timeline_add", description: "Add timeline entry", usage: "gbrain call brain_timeline_add '{\"slug\":\"...\",\"date\":\"YYYY-MM-DD\",\"summary\":\"...\"}'" },
      { name: "brain_tags", description: "List tags for a page", usage: "gbrain call brain_tags '{\"slug\":\"...\"}'" },
      { name: "brain_tag", description: "Add/remove tag", usage: "gbrain call brain_tag '{\"slug\":\"...\",\"tag\":\"...\",\"remove\":false}'" },
      { name: "brain_backlinks", description: "Pages linking to a slug", usage: "gbrain call brain_backlinks '{\"slug\":\"...\"}'" },
      { name: "brain_raw", description: "Read/write raw enrichment data", usage: "gbrain call brain_raw '{\"slug\":\"...\",\"source\":\"...\",\"data\":{}}'" },
    ];
    console.log(JSON.stringify(tools, null, 2));
    process.exit(0);
  }

  if (!command || command === "help" || command === "--help" || command === "-h") {
    printHelp();
    process.exit(0);
  }

  if (command === "version" || command === "--version") {
    console.log("gbrain 0.1.0");
    process.exit(0);
  }

  // init command doesn't need an existing DB
  if (command === "init") {
    const path = rest[0] ?? "./brain.db";
    process.env.GBRAIN_DB = path;
    const db = await getDb(path);
    initSchema(db);
    console.log(`Initialized brain at: ${path}`);
    process.exit(0);
  }

  // All other commands need the DB
  if (dbPath) process.env.GBRAIN_DB = dbPath;
  const db = await getDb();
  initSchema(db);

  const opts = { json: jsonMode };

  switch (command) {
    case "get": {
      const slug = rest[0];
      if (!slug) { console.error("Usage: gbrain get <slug>"); process.exit(1); }
      const { cmdGet } = await import("./commands/get");
      cmdGet(db, slug, opts);
      break;
    }

    case "put": {
      const slug = rest[0];
      if (!slug) { console.error("Usage: gbrain put <slug> [< file.md]"); process.exit(1); }
      const content = await readStdin();
      if (!content.trim()) { console.error("No content provided (pipe markdown via stdin)"); process.exit(1); }
      const { cmdPut } = await import("./commands/put");
      cmdPut(db, slug, content, opts);
      break;
    }

    case "search": {
      const query = rest.filter((r) => !r.startsWith("--")).join(" ");
      if (!query) { console.error("Usage: gbrain search <query>"); process.exit(1); }
      const type = flagValue(rest, "--type");
      const limit = flagNumber(rest, "--limit");
      const { cmdSearch } = await import("./commands/search");
      cmdSearch(db, query, { type, limit, ...opts });
      break;
    }

    case "query": {
      const question = rest.filter((r) => !r.startsWith("--")).join(" ");
      if (!question) { console.error("Usage: gbrain query <question>"); process.exit(1); }
      const limit = flagNumber(rest, "--limit");
      const { cmdQuery } = await import("./commands/query");
      await cmdQuery(db, question, { limit, ...opts });
      break;
    }

    case "ingest": {
      const file = rest[0];
      const type = flagValue(rest, "--type");
      const ref = flagValue(rest, "--ref") ?? file;
      let content: string;
      if (file && !file.startsWith("--")) {
        const { readFileSync } = await import("fs");
        content = readFileSync(file, "utf-8");
      } else {
        content = await readStdin();
      }
      const { cmdIngest } = await import("./commands/ingest");
      cmdIngest(db, content, { type, ref, ...opts });
      break;
    }

    case "link": {
      const [fromSlug, toSlug] = rest;
      if (!fromSlug || !toSlug) { console.error("Usage: gbrain link <from> <to> [--context '...']"); process.exit(1); }
      const context = flagValue(rest, "--context");
      const { cmdLink } = await import("./commands/link");
      cmdLink(db, fromSlug, toSlug, { context, ...opts });
      break;
    }

    case "unlink": {
      const [fromSlug, toSlug] = rest;
      if (!fromSlug || !toSlug) { console.error("Usage: gbrain unlink <from> <to>"); process.exit(1); }
      const { cmdUnlink } = await import("./commands/link");
      cmdUnlink(db, fromSlug, toSlug, opts);
      break;
    }

    case "backlinks": {
      const slug = rest[0];
      if (!slug) { console.error("Usage: gbrain backlinks <slug>"); process.exit(1); }
      const { cmdBacklinks } = await import("./commands/link");
      cmdBacklinks(db, slug, opts);
      break;
    }

    case "tags": {
      const slug = rest[0];
      if (!slug) { console.error("Usage: gbrain tags <slug>"); process.exit(1); }
      const { cmdTags } = await import("./commands/tags");
      cmdTags(db, slug, opts);
      break;
    }

    case "tag": {
      const [slug, tag] = rest;
      if (!slug || !tag) { console.error("Usage: gbrain tag <slug> <tag>"); process.exit(1); }
      const { cmdTag } = await import("./commands/tags");
      cmdTag(db, slug, tag, opts);
      break;
    }

    case "untag": {
      const [slug, tag] = rest;
      if (!slug || !tag) { console.error("Usage: gbrain untag <slug> <tag>"); process.exit(1); }
      const { cmdUntag } = await import("./commands/tags");
      cmdUntag(db, slug, tag, opts);
      break;
    }

    case "timeline": {
      const slug = rest[0];
      if (!slug) { console.error("Usage: gbrain timeline <slug>"); process.exit(1); }
      const limit = flagNumber(rest, "--limit");
      const { cmdTimeline } = await import("./commands/timeline");
      cmdTimeline(db, slug, { limit, ...opts });
      break;
    }

    case "timeline-add": {
      const slug = rest[0];
      if (!slug) { console.error("Usage: gbrain timeline-add <slug> --date YYYY-MM-DD --summary '...'"); process.exit(1); }
      const date = flagValue(rest, "--date");
      const summary = flagValue(rest, "--summary");
      if (!date || !summary) { console.error("--date and --summary are required"); process.exit(1); }
      const source = flagValue(rest, "--source");
      const detail = flagValue(rest, "--detail");
      const { cmdTimelineAdd } = await import("./commands/timeline");
      cmdTimelineAdd(db, slug, { date, summary, source, detail, ...opts });
      break;
    }

    case "list": {
      const type = flagValue(rest, "--type");
      const tag = flagValue(rest, "--tag");
      const limit = flagNumber(rest, "--limit");
      const { cmdList } = await import("./commands/list");
      cmdList(db, { type, tag, limit, ...opts });
      break;
    }

    case "stats": {
      const { cmdStats } = await import("./commands/stats");
      cmdStats(db, opts);
      break;
    }

    case "export": {
      const dir = flagValue(rest, "--dir") ?? rest[0] ?? "./export";
      const { cmdExport } = await import("./commands/export");
      cmdExport(db, dir, opts);
      break;
    }

    case "import": {
      const dir = rest[0];
      if (!dir) { console.error("Usage: gbrain import <dir>"); process.exit(1); }
      const { cmdImport } = await import("./commands/import");
      cmdImport(db, dir, opts);
      break;
    }

    case "embed": {
      const target = rest[0] ?? "--all";
      const stale = rest.includes("--stale");
      const { cmdEmbed } = await import("./commands/embed");
      await cmdEmbed(db, target === "--all" ? null : target, { stale, ...opts });
      break;
    }

    case "serve": {
      const { startMcpServer } = await import("./mcp/server");
      await startMcpServer(db);
      break;
    }

    case "call": {
      const [tool, argsJson] = rest;
      if (!tool) { console.error("Usage: gbrain call <tool> '<json>'"); process.exit(1); }
      const { cmdCall } = await import("./commands/call");
      await cmdCall(db, tool, argsJson ?? "{}");
      break;
    }

    case "pipe": {
      // JSONL pipe mode: read JSONL from stdin, execute each as a tool call
      const rl = (await import("readline")).createInterface({ input: process.stdin });
      const { cmdCall } = await import("./commands/call");
      for await (const line of rl) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const { tool, args: callArgs } = JSON.parse(trimmed) as { tool: string; args: unknown };
          await cmdCall(db, tool, JSON.stringify(callArgs));
        } catch (e) {
          console.log(JSON.stringify({ error: (e as Error).message }));
        }
      }
      break;
    }

    default:
      console.error(`Unknown command: ${command}`);
      console.error("Run 'gbrain help' for usage.");
      process.exit(1);
  }
}

// --- Helpers ---

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf-8");
}

function flagValue(args: string[], flag: string): string | undefined {
  const i = args.indexOf(flag);
  if (i === -1 || i + 1 >= args.length) return undefined;
  return args[i + 1];
}

function flagNumber(args: string[], flag: string): number | undefined {
  const v = flagValue(args, flag);
  return v ? parseInt(v, 10) : undefined;
}

function printHelp(): void {
  console.log(`
gbrain — personal knowledge brain CLI

Usage:
  gbrain <command> [args] [--db path] [--json]

Commands:
  init [path]                          Create a new brain.db
  get <slug>                           Read a page
  put <slug>                           Write/update a page (stdin)
  search <query> [--type T] [--limit N] Full-text search
  query <question> [--limit N]         Semantic search (FTS5 + vector)
  ingest <file> [--type T] [--ref R]   Log a source document
  link <from> <to> [--context "..."]   Create cross-reference
  unlink <from> <to>                   Remove cross-reference
  backlinks <slug>                     Pages linking to slug
  tags <slug>                          List tags
  tag <slug> <tag>                     Add tag
  untag <slug> <tag>                   Remove tag
  timeline <slug> [--limit N]          Show timeline entries
  timeline-add <slug> --date YYYY-MM-DD --summary "..." [--source T] [--detail "..."]
  list [--type T] [--tag T] [--limit N] List pages
  stats                                Brain statistics
  export [--dir ./export/]             Export to markdown
  import <dir>                         Import from markdown directory
  embed [<slug>|--all] [--stale]       Generate/update embeddings
  serve                                Start MCP server (stdio)
  call <tool> '<json>'                 Raw tool call
  pipe                                 JSONL pipe mode
  version                              Version info
  --tools-json                         Tool discovery JSON

Environment:
  GBRAIN_DB                            Path to brain.db (default: ./brain.db)
  OPENAI_API_KEY                       Required for embeddings
`.trim());
}

// Run the main function
main().catch((error) => {
  console.error("Fatal error:", error);
  process.exit(1);
});