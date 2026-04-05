import type { Database } from "bun:sqlite";
import { ftsSearch } from "../core/fts";

export function cmdSearch(
  db: Database,
  query: string,
  opts: { type?: string; limit?: number; json?: boolean }
): void {
  const results = ftsSearch(db, query, opts.type, opts.limit ?? 20);

  if (opts.json) {
    console.log(JSON.stringify(results, null, 2));
    return;
  }

  if (results.length === 0) {
    console.log("No results.");
    return;
  }

  for (const r of results) {
    console.log(`${r.slug} (score: ${r.score.toFixed(1)})`);
    console.log(`  ${r.snippet}`);
  }
}
