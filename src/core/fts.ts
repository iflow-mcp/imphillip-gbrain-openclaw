import type { Database } from "bun:sqlite";

export type FtsResult = {
  id: number;
  slug: string;
  title: string;
  type: string;
  score: number;
  snippet: string;
};

export function ftsSearch(
  db: Database,
  query: string,
  type?: string,
  limit: number = 20
): FtsResult[] {
  // Escape FTS5 special characters
  const escaped = query.replace(/["]/g, '""');
  const ftsQuery = `"${escaped}"`;

  let sql: string;
  let params: unknown[];

  if (type) {
    sql = `
      SELECT p.id, p.slug, p.title, p.type,
             -rank AS score,
             snippet(page_fts, 1, '[', ']', '...', 20) AS snippet
      FROM page_fts
      JOIN pages p ON p.id = page_fts.rowid
      WHERE page_fts MATCH ? AND p.type = ?
      ORDER BY rank
      LIMIT ?
    `;
    params = [ftsQuery, type, limit];
  } else {
    sql = `
      SELECT p.id, p.slug, p.title, p.type,
             -rank AS score,
             snippet(page_fts, 1, '[', ']', '...', 20) AS snippet
      FROM page_fts
      JOIN pages p ON p.id = page_fts.rowid
      WHERE page_fts MATCH ?
      ORDER BY rank
      LIMIT ?
    `;
    params = [ftsQuery, limit];
  }

  try {
    return db.query<FtsResult, unknown[]>(sql).all(...params);
  } catch {
    // FTS5 can throw on malformed queries — return empty
    return [];
  }
}
