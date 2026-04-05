import type { Database } from "bun:sqlite";

// Match [Display Text](../path/to/page.md) or [Display Text](path/to/page.md)
const LINK_RE = /\[([^\]]+)\]\((\.\.\/)*([^)]+)\.md\)/g;

export type ExtractedLink = {
  toSlug: string;
  context: string;
  display: string;
};

export function extractLinks(content: string): ExtractedLink[] {
  const links: ExtractedLink[] = [];
  const lines = content.split("\n");

  for (const line of lines) {
    let match: RegExpExecArray | null;
    LINK_RE.lastIndex = 0;
    while ((match = LINK_RE.exec(line)) !== null) {
      const display = match[1];
      const rawPath = match[3];
      // Normalize slug: strip leading slashes, collapse ../ traversals
      const toSlug = rawPath.replace(/^\/+/, "").replace(/\.\.\//g, "");
      links.push({ toSlug, context: line.trim(), display });
    }
  }

  return links;
}

export function syncLinks(
  db: Database,
  fromPageId: number,
  content: string
): void {
  const extracted = extractLinks(content);

  // Delete old outbound links from this page
  db.query("DELETE FROM links WHERE from_page_id = ?").run(fromPageId);

  for (const { toSlug, context } of extracted) {
    const target = db
      .query<{ id: number }, [string]>("SELECT id FROM pages WHERE slug = ?")
      .get(toSlug);
    if (!target) continue;
    db.query(
      "INSERT OR IGNORE INTO links (from_page_id, to_page_id, context) VALUES (?, ?, ?)"
    ).run(fromPageId, target.id, context);
  }
}
