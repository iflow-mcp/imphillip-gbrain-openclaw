import type { Database } from "bun:sqlite";
import { parseMarkdown } from "../core/markdown";
import { syncLinks } from "../core/links";

export function cmdPut(
  db: Database,
  slug: string,
  content: string,
  opts: { json?: boolean }
): void {
  const parsed = parseMarkdown(content, slug);

  const existing = db
    .query<{ id: number }, [string]>("SELECT id FROM pages WHERE slug = ?")
    .get(slug);

  if (existing) {
    db.query(`
      UPDATE pages SET
        type = ?, title = ?, compiled_truth = ?, timeline = ?,
        frontmatter = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
      WHERE slug = ?
    `).run(
      parsed.type,
      parsed.title,
      parsed.compiledTruth,
      parsed.timeline,
      JSON.stringify(parsed.frontmatter),
      slug
    );

    // Sync tags
    db.query("DELETE FROM tags WHERE page_id = ?").run(existing.id);
    insertTags(db, existing.id, parsed.frontmatter.tags);

    syncLinks(db, existing.id, content);

    if (opts.json) {
      console.log(JSON.stringify({ action: "updated", slug }));
    } else {
      console.log(`Updated: ${slug}`);
    }
  } else {
    db.query(`
      INSERT INTO pages (slug, type, title, compiled_truth, timeline, frontmatter)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      slug,
      parsed.type,
      parsed.title,
      parsed.compiledTruth,
      parsed.timeline,
      JSON.stringify(parsed.frontmatter)
    );

    const newPage = db
      .query<{ id: number }, [string]>("SELECT id FROM pages WHERE slug = ?")
      .get(slug)!;

    insertTags(db, newPage.id, parsed.frontmatter.tags);
    syncLinks(db, newPage.id, content);

    if (opts.json) {
      console.log(JSON.stringify({ action: "created", slug }));
    } else {
      console.log(`Created: ${slug}`);
    }
  }
}

function insertTags(
  db: Database,
  pageId: number,
  tags: unknown
): void {
  if (!Array.isArray(tags)) return;
  for (const tag of tags) {
    if (typeof tag === "string" && tag.trim()) {
      db.query(
        "INSERT OR IGNORE INTO tags (page_id, tag) VALUES (?, ?)"
      ).run(pageId, tag.trim().toLowerCase());
    }
  }
}
