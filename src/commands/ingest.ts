import type { Database } from "bun:sqlite";

// `gbrain ingest <file>` — stores the raw content and logs it.
// The actual intelligence (entity extraction, page updates) lives in skills/ingest/SKILL.md
// and is driven by Claude Code reading that skill file.

export function cmdIngest(
  db: Database,
  content: string,
  opts: {
    type?: string;
    ref?: string;
    json?: boolean;
  }
): void {
  const sourceType = opts.type ?? "doc";
  const sourceRef = opts.ref ?? `ingest-${Date.now()}`;

  db.query(
    `INSERT INTO ingest_log (source_type, source_ref, pages_updated, summary)
     VALUES (?, ?, '[]', '')`
  ).run(sourceType, sourceRef);

  const id = db
    .query<{ id: number }, []>("SELECT last_insert_rowid() as id")
    .get()!.id;

  if (opts.json) {
    console.log(
      JSON.stringify({
        action: "ingested",
        ingest_log_id: id,
        source_type: sourceType,
        source_ref: sourceRef,
        bytes: content.length,
      })
    );
  } else {
    console.log(
      `Ingested [${sourceType}] ${sourceRef} (${content.length} bytes) → ingest_log #${id}`
    );
    console.log(
      "Run the ingest skill in Claude Code to extract entities and update pages."
    );
  }
}
