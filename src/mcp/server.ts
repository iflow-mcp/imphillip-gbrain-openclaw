import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
  ListPromptsRequestSchema,
  GetPromptRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import type { Database } from "bun:sqlite";
import { ftsSearch } from "../core/fts";
import { semanticSearch } from "../core/embeddings";
import { renderMarkdown } from "../core/markdown";
import type { Page } from "../core/db";

export async function startMcpServer(db: Database): Promise<void> {
  const server = new Server(
    { name: "gbrain", version: "0.1.0" },
    { capabilities: { tools: {}, resources: {}, prompts: {} } }
  );

  // --- Tools ---

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      {
        name: "brain_search",
        description: "FTS5 full-text search across all brain pages",
        inputSchema: {
          type: "object",
          properties: {
            query: { type: "string" },
            type: { type: "string", description: "Filter by page type (person, company, deal, ...)" },
            limit: { type: "number", default: 20 },
          },
          required: ["query"],
        },
      },
      {
        name: "brain_query",
        description: "Semantic search using FTS5 + vector embeddings",
        inputSchema: {
          type: "object",
          properties: {
            question: { type: "string" },
            limit: { type: "number", default: 10 },
          },
          required: ["question"],
        },
      },
      {
        name: "brain_get",
        description: "Read a page by slug",
        inputSchema: {
          type: "object",
          properties: { slug: { type: "string" } },
          required: ["slug"],
        },
      },
      {
        name: "brain_put",
        description: "Write or update a page (full markdown content)",
        inputSchema: {
          type: "object",
          properties: {
            slug: { type: "string" },
            content: { type: "string", description: "Full markdown with YAML frontmatter" },
          },
          required: ["slug", "content"],
        },
      },
      {
        name: "brain_list",
        description: "List pages with optional filters",
        inputSchema: {
          type: "object",
          properties: {
            type: { type: "string" },
            tag: { type: "string" },
            limit: { type: "number", default: 50 },
          },
        },
      },
      {
        name: "brain_stats",
        description: "Brain statistics (page counts, links, embeddings)",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "brain_timeline",
        description: "Get timeline entries for a page",
        inputSchema: {
          type: "object",
          properties: {
            slug: { type: "string" },
            limit: { type: "number", default: 50 },
          },
          required: ["slug"],
        },
      },
      {
        name: "brain_timeline_add",
        description: "Add a structured timeline entry to a page",
        inputSchema: {
          type: "object",
          properties: {
            slug: { type: "string" },
            date: { type: "string", description: "YYYY-MM-DD" },
            summary: { type: "string" },
            source: { type: "string" },
            detail: { type: "string" },
          },
          required: ["slug", "date", "summary"],
        },
      },
      {
        name: "brain_tags",
        description: "List tags for a page",
        inputSchema: {
          type: "object",
          properties: { slug: { type: "string" } },
          required: ["slug"],
        },
      },
      {
        name: "brain_tag",
        description: "Add or remove a tag from a page",
        inputSchema: {
          type: "object",
          properties: {
            slug: { type: "string" },
            tag: { type: "string" },
            remove: { type: "boolean", default: false },
          },
          required: ["slug", "tag"],
        },
      },
      {
        name: "brain_backlinks",
        description: "Get pages that link to a given slug",
        inputSchema: {
          type: "object",
          properties: { slug: { type: "string" } },
          required: ["slug"],
        },
      },
      {
        name: "brain_raw",
        description: "Read or write raw enrichment data for a page",
        inputSchema: {
          type: "object",
          properties: {
            slug: { type: "string" },
            source: { type: "string" },
            data: { type: "object" },
          },
          required: ["slug"],
        },
      },
    ],
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const args = req.params.arguments as Record<string, unknown>;

    try {
      switch (req.params.name) {
        case "brain_search": {
          const results = ftsSearch(
            db,
            args.query as string,
            args.type as string | undefined,
            (args.limit as number) ?? 20
          );
          return { content: [{ type: "text", text: JSON.stringify(results, null, 2) }] };
        }

        case "brain_query": {
          const results = await semanticSearch(
            db,
            args.question as string,
            (args.limit as number) ?? 10
          );
          return { content: [{ type: "text", text: JSON.stringify(results, null, 2) }] };
        }

        case "brain_get": {
          const page = db
            .query<Page, [string]>("SELECT * FROM pages WHERE slug = ?")
            .get(args.slug as string);
          if (!page) return { content: [{ type: "text", text: "Page not found" }] };
          return { content: [{ type: "text", text: renderMarkdown(page) }] };
        }

        case "brain_put": {
          const { cmdPut } = await import("../commands/put");
          let out = "";
          const orig = console.log;
          console.log = (s: string) => { out = s; };
          cmdPut(db, args.slug as string, args.content as string, { json: false });
          console.log = orig;
          return { content: [{ type: "text", text: out }] };
        }

        case "brain_list": {
          type Row = { slug: string; title: string; type: string; updated_at: string };
          let sql = "SELECT slug, title, type, updated_at FROM pages";
          const params: unknown[] = [];
          const wheres: string[] = [];
          if (args.type) { wheres.push("type = ?"); params.push(args.type); }
          if (args.tag) {
            sql = `SELECT p.slug, p.title, p.type, p.updated_at FROM pages p JOIN tags t ON t.page_id = p.id WHERE t.tag = ?`;
            params.unshift(args.tag);
            if (args.type) { sql += " AND p.type = ?"; params.push(args.type); }
            sql += " ORDER BY p.updated_at DESC LIMIT ?";
            params.push((args.limit as number) ?? 50);
          } else {
            if (wheres.length) sql += " WHERE " + wheres.join(" AND ");
            sql += " ORDER BY updated_at DESC LIMIT ?";
            params.push((args.limit as number) ?? 50);
          }
          const rows = db.query<Row, unknown[]>(sql).all(...params);
          return { content: [{ type: "text", text: JSON.stringify(rows, null, 2) }] };
        }

        case "brain_stats": {
          const { cmdStats } = await import("../commands/stats");
          let out = "";
          const orig = console.log;
          console.log = (s: string) => { out += s + "\n"; };
          cmdStats(db, { json: false });
          console.log = orig;
          return { content: [{ type: "text", text: out }] };
        }

        case "brain_timeline": {
          const { cmdTimeline } = await import("../commands/timeline");
          let out = "";
          const orig = console.log;
          console.log = (s: string) => { out += s + "\n"; };
          cmdTimeline(db, args.slug as string, { limit: args.limit as number, json: false });
          console.log = orig;
          return { content: [{ type: "text", text: out }] };
        }

        case "brain_timeline_add": {
          const { cmdTimelineAdd } = await import("../commands/timeline");
          let out = "";
          const orig = console.log;
          console.log = (s: string) => { out = s; };
          cmdTimelineAdd(db, args.slug as string, {
            date: args.date as string,
            summary: args.summary as string,
            source: args.source as string | undefined,
            detail: args.detail as string | undefined,
            json: false,
          });
          console.log = orig;
          return { content: [{ type: "text", text: out }] };
        }

        case "brain_tags": {
          type TagRow = { tag: string };
          const page = db.query<{ id: number }, [string]>("SELECT id FROM pages WHERE slug = ?").get(args.slug as string);
          if (!page) return { content: [{ type: "text", text: "Page not found" }] };
          const tags = db.query<TagRow, [number]>("SELECT tag FROM tags WHERE page_id = ? ORDER BY tag").all(page.id).map(r => r.tag);
          return { content: [{ type: "text", text: JSON.stringify(tags) }] };
        }

        case "brain_tag": {
          const page = db.query<{ id: number }, [string]>("SELECT id FROM pages WHERE slug = ?").get(args.slug as string);
          if (!page) return { content: [{ type: "text", text: "Page not found" }] };
          const tag = (args.tag as string).trim().toLowerCase();
          if (args.remove) {
            db.query("DELETE FROM tags WHERE page_id = ? AND tag = ?").run(page.id, tag);
            return { content: [{ type: "text", text: `Removed tag ${tag} from ${args.slug}` }] };
          } else {
            db.query("INSERT OR IGNORE INTO tags (page_id, tag) VALUES (?, ?)").run(page.id, tag);
            return { content: [{ type: "text", text: `Tagged ${args.slug} with ${tag}` }] };
          }
        }

        case "brain_backlinks": {
          const page = db.query<{ id: number }, [string]>("SELECT id FROM pages WHERE slug = ?").get(args.slug as string);
          if (!page) return { content: [{ type: "text", text: "Page not found" }] };
          type BRow = { slug: string; title: string; context: string };
          const rows = db.query<BRow, [number]>(
            "SELECT p.slug, p.title, l.context FROM links l JOIN pages p ON p.id = l.from_page_id WHERE l.to_page_id = ? ORDER BY p.updated_at DESC"
          ).all(page.id);
          return { content: [{ type: "text", text: JSON.stringify(rows, null, 2) }] };
        }

        case "brain_raw": {
          const { slug, source, data } = args as { slug: string; source?: string; data?: unknown };
          const page = db.query<{ id: number }, [string]>("SELECT id FROM pages WHERE slug = ?").get(slug);
          if (!page) return { content: [{ type: "text", text: "Page not found" }] };
          if (data !== undefined && source) {
            db.query("INSERT OR REPLACE INTO raw_data (page_id, source, data) VALUES (?, ?, ?)").run(page.id, source, JSON.stringify(data));
            return { content: [{ type: "text", text: `Stored raw data for ${slug} from ${source}` }] };
          }
          type RawRow = { source: string; data: string; fetched_at: string };
          const rows = db.query<RawRow, [number]>("SELECT source, data, fetched_at FROM raw_data WHERE page_id = ?").all(page.id);
          const out: Record<string, unknown> = {};
          for (const r of rows) {
            if (!source || r.source === source) out[r.source] = { data: JSON.parse(r.data), fetched_at: r.fetched_at };
          }
          return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] };
        }

        default:
          return { content: [{ type: "text", text: `Unknown tool: ${req.params.name}` }] };
      }
    } catch (e) {
      return { content: [{ type: "text", text: `Error: ${(e as Error).message}` }], isError: true };
    }
  });

  // --- Resources ---

  server.setRequestHandler(ListResourcesRequestSchema, async () => {
    type Row = { slug: string; title: string };
    const pages = db.query<Row, []>("SELECT slug, title FROM pages ORDER BY slug LIMIT 1000").all();
    return {
      resources: [
        { uri: "brain://index", name: "Brain Index", description: "All page slugs grouped by type", mimeType: "application/json" },
        ...pages.map((p) => ({
          uri: `brain://pages/${p.slug}`,
          name: p.title,
          mimeType: "text/markdown",
        })),
      ],
    };
  });

  server.setRequestHandler(ReadResourceRequestSchema, async (req) => {
    const uri = req.params.uri;
    if (uri === "brain://index") {
      type Row = { type: string; slug: string };
      const rows = db.query<Row, []>("SELECT type, slug FROM pages ORDER BY type, slug").all();
      const grouped: Record<string, string[]> = {};
      for (const r of rows) {
        (grouped[r.type] ??= []).push(r.slug);
      }
      return { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(grouped, null, 2) }] };
    }

    if (uri.startsWith("brain://pages/")) {
      const slug = uri.slice("brain://pages/".length);
      const page = db.query<Page, [string]>("SELECT * FROM pages WHERE slug = ?").get(slug);
      if (!page) return { contents: [{ uri, mimeType: "text/markdown", text: "Page not found" }] };
      return { contents: [{ uri, mimeType: "text/markdown", text: renderMarkdown(page) }] };
    }

    return { contents: [{ uri, mimeType: "text/plain", text: "Unknown resource" }] };
  });

  // --- Prompts ---

  server.setRequestHandler(ListPromptsRequestSchema, async () => ({
    prompts: [
      { name: "brain_briefing", description: "Compile a briefing from current brain state" },
      { name: "brain_ingest_meeting", description: "Guide for ingesting a meeting transcript" },
    ],
  }));

  server.setRequestHandler(GetPromptRequestSchema, async (req) => {
    if (req.params.name === "brain_briefing") {
      return {
        messages: [{
          role: "user",
          content: { type: "text", text: "Use brain_stats to get an overview, then brain_list to find recently updated pages, then compile a briefing covering: active deals, open threads, people in play, and what needs attention." },
        }],
      };
    }
    if (req.params.name === "brain_ingest_meeting") {
      return {
        messages: [{
          role: "user",
          content: { type: "text", text: "You are about to ingest a meeting transcript. For each person mentioned: use brain_search to find their page, use brain_get to read it, update their compiled_truth with new info, append to their timeline, and use brain_put to save. Create pages for anyone not yet in the brain. Use brain_timeline_add for structured entries and brain_tag to tag pages appropriately." },
        }],
      };
    }
    return { messages: [] };
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}
