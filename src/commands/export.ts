import type { Database } from "bun:sqlite";
import { renderMarkdown } from "../core/markdown";
import { mkdirSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import type { Page } from "../core/db";

export function cmdExport(
  db: Database,
  dir: string = "./export",
  opts: { json?: boolean }
): void {
  const pages = db.query<Page, []>("SELECT * FROM pages").all();
  let count = 0;

  for (const page of pages) {
    const filePath = join(dir, page.slug + ".md");
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, renderMarkdown(page), "utf-8");

    // Reconstruct .raw/ sidecar
    type RawRow = { source: string; data: string };
    const raws = db
      .query<RawRow, [number]>(
        "SELECT source, data FROM raw_data WHERE page_id = ?"
      )
      .all(page.id);

    if (raws.length > 0) {
      const dir2 = dirname(filePath);
      const base = page.slug.split("/").pop()!;
      const rawDir = join(dir2, ".raw");
      mkdirSync(rawDir, { recursive: true });
      const sidecar: Record<string, unknown> = { sources: {} };
      for (const r of raws) {
        (sidecar.sources as Record<string, unknown>)[r.source] = JSON.parse(r.data);
      }
      writeFileSync(join(rawDir, base + ".json"), JSON.stringify(sidecar, null, 2), "utf-8");
    }

    count++;
  }

  if (opts.json) {
    console.log(JSON.stringify({ exported: count, dir }));
  } else {
    console.log(`Exported ${count} pages to ${dir}`);
  }
}
