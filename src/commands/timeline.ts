import type { Database } from "bun:sqlite";

type TimelineEntry = {
  id: number;
  date: string;
  source: string;
  summary: string;
  detail: string;
  created_at: string;
};

export function cmdTimeline(
  db: Database,
  slug: string,
  opts: { limit?: number; json?: boolean }
): void {
  const page = db
    .query<{ id: number }, [string]>("SELECT id FROM pages WHERE slug = ?")
    .get(slug);
  if (!page) { console.error(`Page not found: ${slug}`); process.exit(1); }

  const entries = db
    .query<TimelineEntry, [number, number]>(
      `SELECT id, date, source, summary, detail, created_at
       FROM timeline_entries WHERE page_id = ?
       ORDER BY date DESC LIMIT ?`
    )
    .all(page.id, opts.limit ?? 50);

  if (opts.json) {
    console.log(JSON.stringify(entries, null, 2));
    return;
  }

  if (entries.length === 0) {
    console.log("No timeline entries.");
    return;
  }

  for (const e of entries) {
    const src = e.source ? ` | ${e.source}` : "";
    console.log(`- **${e.date}**${src} — ${e.summary}`);
    if (e.detail) {
      for (const line of e.detail.split("\n")) {
        console.log(`  ${line}`);
      }
    }
  }
}

export function cmdTimelineAdd(
  db: Database,
  slug: string,
  opts: {
    date: string;
    summary: string;
    source?: string;
    detail?: string;
    json?: boolean;
  }
): void {
  const page = db
    .query<{ id: number }, [string]>("SELECT id FROM pages WHERE slug = ?")
    .get(slug);
  if (!page) { console.error(`Page not found: ${slug}`); process.exit(1); }

  db.query(
    `INSERT INTO timeline_entries (page_id, date, source, summary, detail)
     VALUES (?, ?, ?, ?, ?)`
  ).run(page.id, opts.date, opts.source ?? "", opts.summary, opts.detail ?? "");

  // Also append to the page's markdown timeline column
  const current = db
    .query<{ timeline: string }, [number]>("SELECT timeline FROM pages WHERE id = ?")
    .get(page.id)!;

  const src = opts.source ? ` | ${opts.source}` : "";
  const newEntry = `- **${opts.date}**${src} — ${opts.summary}${opts.detail ? "\n  " + opts.detail : ""}`;
  const updated = newEntry + (current.timeline ? "\n" + current.timeline : "");

  db.query(
    "UPDATE pages SET timeline = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?"
  ).run(updated, page.id);

  if (opts.json) {
    console.log(JSON.stringify({ action: "timeline-add", slug, date: opts.date }));
  } else {
    console.log(`Added timeline entry to ${slug} [${opts.date}]: ${opts.summary}`);
  }
}
