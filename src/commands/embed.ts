import type { Database } from "bun:sqlite";
import { embedPage } from "../core/embeddings";

export async function cmdEmbed(
  db: Database,
  slugOrAll: string | null,
  opts: { stale?: boolean; json?: boolean }
): Promise<void> {
  const model =
    db.query<{ value: string }, []>("SELECT value FROM config WHERE key = 'embedding_model'").get()?.value ??
    "text-embedding-3-small";
  const strategy =
    db.query<{ value: string }, []>("SELECT value FROM config WHERE key = 'chunk_strategy'").get()?.value ??
    "section";

  type PageRow = { id: number; slug: string; compiled_truth: string; timeline: string };

  let pages: PageRow[];

  if (slugOrAll === "--all" || slugOrAll === null) {
    if (opts.stale) {
      // Pages updated after their last embedding was generated
      pages = db
        .query<PageRow, []>(
          `SELECT p.id, p.slug, p.compiled_truth, p.timeline FROM pages p
           WHERE p.updated_at > COALESCE(
             (SELECT MAX(e.created_at) FROM page_embeddings e WHERE e.page_id = p.id),
             '1970-01-01'
           )`
        )
        .all();
    } else {
      pages = db
        .query<PageRow, []>("SELECT id, slug, compiled_truth, timeline FROM pages")
        .all();
    }
  } else {
    const p = db
      .query<PageRow, [string]>(
        "SELECT id, slug, compiled_truth, timeline FROM pages WHERE slug = ?"
      )
      .get(slugOrAll);
    if (!p) { console.error(`Page not found: ${slugOrAll}`); process.exit(1); }
    pages = [p];
  }

  let total = 0;
  for (const page of pages) {
    const n = await embedPage(db, page.id, page.compiled_truth, page.timeline, model, strategy);
    total += n;
    if (!opts.json) console.log(`Embedded ${page.slug}: ${n} chunks`);
  }

  if (opts.json) {
    console.log(JSON.stringify({ pages: pages.length, chunks: total }));
  } else {
    console.log(`Done. ${pages.length} pages, ${total} chunks.`);
  }
}
