import type { Database } from "bun:sqlite";

export function cmdStats(db: Database, opts: { json?: boolean }): void {
  const pageCount = db
    .query<{ n: number }, []>("SELECT COUNT(*) as n FROM pages")
    .get()!.n;

  const byType = db
    .query<{ type: string; n: number }, []>(
      "SELECT type, COUNT(*) as n FROM pages GROUP BY type ORDER BY n DESC"
    )
    .all();

  const linkCount = db
    .query<{ n: number }, []>("SELECT COUNT(*) as n FROM links")
    .get()!.n;

  const tagCount = db
    .query<{ n: number }, []>("SELECT COUNT(DISTINCT tag) as n FROM tags")
    .get()!.n;

  const rawCount = db
    .query<{ n: number }, []>("SELECT COUNT(*) as n FROM raw_data")
    .get()!.n;

  const timelineCount = db
    .query<{ n: number }, []>("SELECT COUNT(*) as n FROM timeline_entries")
    .get()!.n;

  const embCount = db
    .query<{ n: number }, []>("SELECT COUNT(*) as n FROM page_embeddings")
    .get()!.n;

  if (opts.json) {
    console.log(
      JSON.stringify(
        { pages: pageCount, byType, links: linkCount, tags: tagCount, raw_data: rawCount, timeline_entries: timelineCount, embeddings: embCount },
        null,
        2
      )
    );
    return;
  }

  console.log(`Pages:            ${pageCount}`);
  for (const { type, n } of byType) {
    console.log(`  ${type.padEnd(14)} ${n}`);
  }
  console.log(`Links:            ${linkCount}`);
  console.log(`Tags:             ${tagCount}`);
  console.log(`Raw data:         ${rawCount}`);
  console.log(`Timeline entries: ${timelineCount}`);
  console.log(`Embeddings:       ${embCount}`);
}
