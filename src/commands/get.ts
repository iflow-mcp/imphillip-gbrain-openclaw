import type { Database } from "bun:sqlite";
import { renderMarkdown } from "../core/markdown";
import type { Page } from "../core/db";

export function cmdGet(
  db: Database,
  slug: string,
  opts: { json?: boolean }
): void {
  // Try exact, then suffix match
  let page = db
    .query<Page, [string]>("SELECT * FROM pages WHERE slug = ?")
    .get(slug);

  if (!page) {
    page = db
      .query<Page, [string]>("SELECT * FROM pages WHERE slug LIKE ?")
      .get(`%/${slug}`);
  }

  if (!page) {
    console.error(`Page not found: ${slug}`);
    process.exit(1);
  }

  if (opts.json) {
    console.log(JSON.stringify(page, null, 2));
  } else {
    console.log(renderMarkdown(page));
  }
}
