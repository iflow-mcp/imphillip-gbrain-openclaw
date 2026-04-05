import type { Database } from "bun:sqlite";

export function cmdLink(
  db: Database,
  fromSlug: string,
  toSlug: string,
  opts: { context?: string; json?: boolean }
): void {
  const from = db
    .query<{ id: number }, [string]>("SELECT id FROM pages WHERE slug = ?")
    .get(fromSlug);
  const to = db
    .query<{ id: number }, [string]>("SELECT id FROM pages WHERE slug = ?")
    .get(toSlug);

  if (!from) { console.error(`Page not found: ${fromSlug}`); process.exit(1); }
  if (!to)   { console.error(`Page not found: ${toSlug}`);   process.exit(1); }

  db.query(
    "INSERT OR IGNORE INTO links (from_page_id, to_page_id, context) VALUES (?, ?, ?)"
  ).run(from.id, to.id, opts.context ?? "");

  if (opts.json) {
    console.log(JSON.stringify({ action: "linked", from: fromSlug, to: toSlug }));
  } else {
    console.log(`Linked: ${fromSlug} → ${toSlug}`);
  }
}

export function cmdUnlink(
  db: Database,
  fromSlug: string,
  toSlug: string,
  opts: { json?: boolean }
): void {
  const from = db
    .query<{ id: number }, [string]>("SELECT id FROM pages WHERE slug = ?")
    .get(fromSlug);
  const to = db
    .query<{ id: number }, [string]>("SELECT id FROM pages WHERE slug = ?")
    .get(toSlug);

  if (!from || !to) {
    console.error("One or both pages not found");
    process.exit(1);
  }

  db.query(
    "DELETE FROM links WHERE from_page_id = ? AND to_page_id = ?"
  ).run(from.id, to.id);

  if (opts.json) {
    console.log(JSON.stringify({ action: "unlinked", from: fromSlug, to: toSlug }));
  } else {
    console.log(`Unlinked: ${fromSlug} → ${toSlug}`);
  }
}

export function cmdBacklinks(
  db: Database,
  slug: string,
  opts: { json?: boolean }
): void {
  const page = db
    .query<{ id: number }, [string]>("SELECT id FROM pages WHERE slug = ?")
    .get(slug);

  if (!page) { console.error(`Page not found: ${slug}`); process.exit(1); }

  type Row = { slug: string; title: string; context: string };
  const rows = db
    .query<Row, [number]>(
      `SELECT p.slug, p.title, l.context
       FROM links l JOIN pages p ON p.id = l.from_page_id
       WHERE l.to_page_id = ?
       ORDER BY p.updated_at DESC`
    )
    .all(page.id);

  if (opts.json) {
    console.log(JSON.stringify(rows, null, 2));
    return;
  }

  if (rows.length === 0) {
    console.log("No backlinks.");
    return;
  }

  for (const r of rows) {
    console.log(`${r.slug}  — ${r.context.slice(0, 80)}`);
  }
}
