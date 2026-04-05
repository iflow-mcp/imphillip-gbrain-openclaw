import type { Database } from "bun:sqlite";
import { readdirSync, readFileSync, statSync, existsSync } from "fs";
import { join, relative, basename } from "path";
import { parseMarkdown, slugPrefixToType } from "../core/markdown";
import { extractLinks } from "../core/links";

const SKIP_FILES = new Set(["schema.md", "index.md", "log.md", "README.md", "readme.md"]);

function walkMd(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...walkMd(full));
    } else if (entry.endsWith(".md") && !SKIP_FILES.has(entry)) {
      files.push(full);
    }
  }
  return files;
}

export function cmdImport(
  db: Database,
  dir: string,
  opts: { json?: boolean }
): void {
  const files = walkMd(dir);
  if (files.length === 0) {
    console.error("No markdown files found.");
    process.exit(1);
  }

  // slug → page_id map (for resolving links after all inserts)
  const slugToId = new Map<string, number>();
  // slug → raw link targets (for deferred link resolution)
  const pageLinks = new Map<string, Array<{ toSlug: string; context: string }>>();

  let inserted = 0;
  let skipped = 0;

  const insertPage = db.prepare(`
    INSERT OR REPLACE INTO pages (slug, type, title, compiled_truth, timeline, frontmatter)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertTag = db.prepare(
    "INSERT OR IGNORE INTO tags (page_id, tag) VALUES (?, ?)"
  );
  const insertTimeline = db.prepare(
    "INSERT INTO timeline_entries (page_id, date, source, summary, detail) VALUES (?, ?, ?, ?, ?)"
  );
  const insertRaw = db.prepare(
    "INSERT OR REPLACE INTO raw_data (page_id, source, data) VALUES (?, ?, ?)"
  );

  const TIMELINE_RE = /^- \*\*(\d{4}-\d{2}-\d{2})\*\*\s*(?:\|\s*([^—]+?)\s*)?—\s*(.+)$/;

  db.exec("BEGIN TRANSACTION");

  try {
    for (const filePath of files) {
      const rel = relative(dir, filePath);
      const slug = rel.replace(/\.md$/, "");

      let content: string;
      try {
        content = readFileSync(filePath, "utf-8");
      } catch {
        skipped++;
        continue;
      }

      let parsed;
      try {
        parsed = parseMarkdown(content, slug);
      } catch {
        skipped++;
        continue;
      }

      insertPage.run(
        slug,
        parsed.type,
        parsed.title,
        parsed.compiledTruth,
        parsed.timeline,
        JSON.stringify(parsed.frontmatter)
      );

      const row = db
        .query<{ id: number }, [string]>("SELECT id FROM pages WHERE slug = ?")
        .get(slug)!;
      const pageId = row.id;
      slugToId.set(slug, pageId);

      // Tags
      if (Array.isArray(parsed.frontmatter.tags)) {
        for (const tag of parsed.frontmatter.tags) {
          if (typeof tag === "string" && tag.trim()) {
            insertTag.run(pageId, tag.trim().toLowerCase());
          }
        }
      }

      // Timeline entries (structured)
      for (const line of parsed.timeline.split("\n")) {
        const m = TIMELINE_RE.exec(line.trim());
        if (m) {
          insertTimeline.run(pageId, m[1], (m[2] ?? "").trim(), m[3].trim(), "");
        }
      }

      // Raw sidecar (.raw/<basename>.json)
      const base = basename(filePath, ".md");
      const rawPath = join(filePath, "..", ".raw", base + ".json");
      if (existsSync(rawPath)) {
        try {
          const raw = JSON.parse(readFileSync(rawPath, "utf-8"));
          const sources = (raw.sources ?? raw) as Record<string, unknown>;
          for (const [source, data] of Object.entries(sources)) {
            insertRaw.run(pageId, source, JSON.stringify(data));
          }
        } catch {
          // ignore malformed sidecars
        }
      }

      // Collect links for deferred resolution
      const links = extractLinks(parsed.compiledTruth + "\n" + parsed.timeline);
      pageLinks.set(slug, links);

      inserted++;
    }

    // Resolve links
    const insertLink = db.prepare(
      "INSERT OR IGNORE INTO links (from_page_id, to_page_id, context) VALUES (?, ?, ?)"
    );
    let linkCount = 0;
    for (const [fromSlug, links] of pageLinks) {
      const fromId = slugToId.get(fromSlug);
      if (!fromId) continue;
      for (const { toSlug, context } of links) {
        const toId = slugToId.get(toSlug);
        if (!toId) continue;
        insertLink.run(fromId, toId, context);
        linkCount++;
      }
    }

    // Log the import
    db.query(
      `INSERT INTO ingest_log (source_type, source_ref, pages_updated, summary)
       VALUES ('import', ?, '[]', ?)`
    ).run(dir, `Imported ${inserted} pages, ${linkCount} links`);

    db.exec("COMMIT");

    if (opts.json) {
      console.log(JSON.stringify({ imported: inserted, skipped, links: linkCount }));
    } else {
      console.log(`Imported ${inserted} pages, ${linkCount} links.`);
      if (skipped > 0) console.log(`Skipped ${skipped} files.`);
    }
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
