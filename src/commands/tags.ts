import type { Database } from "bun:sqlite";

export function cmdTags(
  db: Database,
  slug: string,
  opts: { json?: boolean }
): void {
  const page = db
    .query<{ id: number }, [string]>("SELECT id FROM pages WHERE slug = ?")
    .get(slug);
  if (!page) { console.error(`Page not found: ${slug}`); process.exit(1); }

  const tags = db
    .query<{ tag: string }, [number]>("SELECT tag FROM tags WHERE page_id = ? ORDER BY tag")
    .all(page.id)
    .map((r) => r.tag);

  if (opts.json) {
    console.log(JSON.stringify(tags));
    return;
  }
  console.log(tags.join("  ") || "(no tags)");
}

export function cmdTag(
  db: Database,
  slug: string,
  tag: string,
  opts: { json?: boolean }
): void {
  const page = db
    .query<{ id: number }, [string]>("SELECT id FROM pages WHERE slug = ?")
    .get(slug);
  if (!page) { console.error(`Page not found: ${slug}`); process.exit(1); }

  const normalized = tag.trim().toLowerCase();
  db.query("INSERT OR IGNORE INTO tags (page_id, tag) VALUES (?, ?)").run(
    page.id,
    normalized
  );

  if (opts.json) {
    console.log(JSON.stringify({ action: "tagged", slug, tag: normalized }));
  } else {
    console.log(`Tagged ${slug} with: ${normalized}`);
  }
}

export function cmdUntag(
  db: Database,
  slug: string,
  tag: string,
  opts: { json?: boolean }
): void {
  const page = db
    .query<{ id: number }, [string]>("SELECT id FROM pages WHERE slug = ?")
    .get(slug);
  if (!page) { console.error(`Page not found: ${slug}`); process.exit(1); }

  db.query("DELETE FROM tags WHERE page_id = ? AND tag = ?").run(
    page.id,
    tag.trim().toLowerCase()
  );

  if (opts.json) {
    console.log(JSON.stringify({ action: "untagged", slug, tag }));
  } else {
    console.log(`Removed tag ${tag} from ${slug}`);
  }
}
