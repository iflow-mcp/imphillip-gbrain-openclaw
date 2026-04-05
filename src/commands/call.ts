import type { Database } from "bun:sqlite";
import { ftsSearch } from "../core/fts";
import { semanticSearch } from "../core/embeddings";
import type { Page } from "../core/db";
import { renderMarkdown } from "../core/markdown";

// Raw tool call: `gbrain call <tool> '<json>'`
// Used by Claude Code skill files for structured access.

export async function cmdCall(
  db: Database,
  tool: string,
  argsJson: string
): Promise<void> {
  let args: Record<string, unknown>;
  try {
    args = JSON.parse(argsJson);
  } catch {
    console.error("Invalid JSON arguments");
    process.exit(1);
  }

  switch (tool) {
    case "brain_search": {
      const results = ftsSearch(
        db,
        args.query as string,
        args.type as string | undefined,
        (args.limit as number) ?? 20
      );
      console.log(JSON.stringify(results));
      break;
    }

    case "brain_query": {
      const results = await semanticSearch(
        db,
        args.question as string,
        (args.limit as number) ?? 10
      );
      console.log(JSON.stringify(results));
      break;
    }

    case "brain_get": {
      const page = db
        .query<Page, [string]>("SELECT * FROM pages WHERE slug = ?")
        .get(args.slug as string);
      if (!page) { console.log(JSON.stringify({ error: "not found" })); break; }
      console.log(JSON.stringify({ ...page, markdown: renderMarkdown(page) }));
      break;
    }

    case "brain_put": {
      const { slug, content } = args as { slug: string; content: string };
      const { cmdPut } = await import("./put");
      cmdPut(db, slug, content, { json: true });
      break;
    }

    case "brain_list": {
      const { cmdList } = await import("./list");
      cmdList(db, {
        type: args.type as string | undefined,
        tag: args.tag as string | undefined,
        limit: args.limit as number | undefined,
        json: true,
      });
      break;
    }

    case "brain_stats": {
      const { cmdStats } = await import("./stats");
      cmdStats(db, { json: true });
      break;
    }

    case "brain_timeline": {
      const { cmdTimeline } = await import("./timeline");
      cmdTimeline(db, args.slug as string, { limit: args.limit as number, json: true });
      break;
    }

    case "brain_timeline_add": {
      const { cmdTimelineAdd } = await import("./timeline");
      cmdTimelineAdd(db, args.slug as string, {
        date: args.date as string,
        summary: args.summary as string,
        source: args.source as string | undefined,
        detail: args.detail as string | undefined,
        json: true,
      });
      break;
    }

    case "brain_tags": {
      const { cmdTags } = await import("./tags");
      cmdTags(db, args.slug as string, { json: true });
      break;
    }

    case "brain_tag": {
      const { cmdTag, cmdUntag } = await import("./tags");
      if (args.remove) {
        cmdUntag(db, args.slug as string, args.tag as string, { json: true });
      } else {
        cmdTag(db, args.slug as string, args.tag as string, { json: true });
      }
      break;
    }

    case "brain_backlinks": {
      const { cmdBacklinks } = await import("./link");
      cmdBacklinks(db, args.slug as string, { json: true });
      break;
    }

    case "brain_raw": {
      const { slug, source, data } = args as {
        slug: string;
        source?: string;
        data?: unknown;
      };
      const page = db
        .query<{ id: number }, [string]>("SELECT id FROM pages WHERE slug = ?")
        .get(slug);
      if (!page) { console.log(JSON.stringify({ error: "not found" })); break; }

      if (data !== undefined && source) {
        // Write
        db.query(
          "INSERT OR REPLACE INTO raw_data (page_id, source, data) VALUES (?, ?, ?)"
        ).run(page.id, source, JSON.stringify(data));
        console.log(JSON.stringify({ action: "stored", slug, source }));
      } else {
        // Read
        type RawRow = { source: string; data: string; fetched_at: string };
        const rows = db
          .query<RawRow, [number]>(
            "SELECT source, data, fetched_at FROM raw_data WHERE page_id = ?"
          )
          .all(page.id);
        const out: Record<string, unknown> = {};
        for (const r of rows) {
          if (!source || r.source === source) {
            out[r.source] = { data: JSON.parse(r.data), fetched_at: r.fetched_at };
          }
        }
        console.log(JSON.stringify(out));
      }
      break;
    }

    default:
      console.error(`Unknown tool: ${tool}`);
      process.exit(1);
  }
}
