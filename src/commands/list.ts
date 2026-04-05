import type { Database } from "bun:sqlite";

export function cmdList(
  db: Database,
  opts: { type?: string; tag?: string; limit?: number; json?: boolean }
): void {
  const limit = opts.limit ?? 50;
  let sql: string;
  let params: unknown[];

  if (opts.tag) {
    sql = `
      SELECT p.slug, p.title, p.type, p.updated_at
      FROM pages p
      JOIN tags t ON t.page_id = p.id
      WHERE t.tag = ?
      ${opts.type ? "AND p.type = ?" : ""}
      ORDER BY p.updated_at DESC
      LIMIT ?
    `;
    params = opts.type
      ? [opts.tag, opts.type, limit]
      : [opts.tag, limit];
  } else if (opts.type) {
    sql = `
      SELECT slug, title, type, updated_at FROM pages
      WHERE type = ? ORDER BY updated_at DESC LIMIT ?
    `;
    params = [opts.type, limit];
  } else {
    sql = `
      SELECT slug, title, type, updated_at FROM pages
      ORDER BY updated_at DESC LIMIT ?
    `;
    params = [limit];
  }

  type Row = { slug: string; title: string; type: string; updated_at: string };
  const rows = db.query<Row, unknown[]>(sql).all(...params);

  if (opts.json) {
    console.log(JSON.stringify(rows, null, 2));
    return;
  }

  if (rows.length === 0) {
    console.log("No pages found.");
    return;
  }

  for (const r of rows) {
    console.log(`${r.slug}  [${r.type}]  ${r.updated_at.slice(0, 10)}`);
  }
}
