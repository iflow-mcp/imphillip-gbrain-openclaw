import { describe, it, expect, beforeEach } from "bun:test";
import { Database } from "bun:sqlite";
import { initSchema } from "../src/core/db";
import { cmdPut } from "../src/commands/put";
import { cmdGet } from "../src/commands/get";
import { cmdSearch } from "../src/commands/search";
import { cmdStats } from "../src/commands/stats";
import { cmdLink, cmdBacklinks } from "../src/commands/link";
import { cmdTag, cmdTags } from "../src/commands/tags";
import { cmdTimeline, cmdTimelineAdd } from "../src/commands/timeline";
import { parseMarkdown, renderMarkdown } from "../src/core/markdown";

function makeDb(): Database {
  const db = new Database(":memory:");
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  initSchema(db);
  return db;
}

const SAMPLE_PAGE = `---
title: Jane Doe
type: person
tags: [founder, ai]
---
# Jane Doe
> CEO of Acme Corp. YC alum.

## State
Currently building Acme Corp, an AI startup. Based in SF.

## Open Threads
- [ ] Follow up on Series A

---

## Timeline
- **2024-03-01** | meeting — Met at YC demo day. Very impressive.
`;

describe("markdown parsing", () => {
  it("parses frontmatter and splits compiled_truth / timeline", () => {
    const p = parseMarkdown(SAMPLE_PAGE, "people/jane-doe");
    expect(p.title).toBe("Jane Doe");
    expect(p.type).toBe("person");
    expect(p.frontmatter.tags).toEqual(["founder", "ai"]);
    expect(p.compiledTruth).toContain("CEO of Acme Corp");
    expect(p.timeline).toContain("2024-03-01");
    expect(p.compiledTruth).not.toContain("2024-03-01");
  });

  it("round-trips through renderMarkdown", () => {
    const p = parseMarkdown(SAMPLE_PAGE, "people/jane-doe");
    const rendered = renderMarkdown({
      frontmatter: JSON.stringify(p.frontmatter),
      compiled_truth: p.compiledTruth,
      timeline: p.timeline,
    });
    expect(rendered).toContain("title: Jane Doe");
    expect(rendered).toContain("CEO of Acme Corp");
    expect(rendered).toContain("2024-03-01");
  });
});

describe("put / get", () => {
  it("creates and retrieves a page", () => {
    const db = makeDb();
    let output = "";
    const origLog = console.log;
    console.log = (s: string) => { output = s; };

    cmdPut(db, "people/jane-doe", SAMPLE_PAGE, {});
    expect(output).toContain("Created");

    console.log = origLog;

    const page = db
      .query<{ title: string; type: string }, [string]>("SELECT title, type FROM pages WHERE slug = ?")
      .get("people/jane-doe");
    expect(page?.title).toBe("Jane Doe");
    expect(page?.type).toBe("person");
  });

  it("updates an existing page", () => {
    const db = makeDb();
    cmdPut(db, "people/jane-doe", SAMPLE_PAGE, {});

    const updated = SAMPLE_PAGE.replace("CEO of Acme Corp", "CTO of Beta Corp");
    let output = "";
    const origLog = console.log;
    console.log = (s: string) => { output = s; };
    cmdPut(db, "people/jane-doe", updated, {});
    console.log = origLog;

    expect(output).toContain("Updated");
    const page = db
      .query<{ compiled_truth: string }, [string]>("SELECT compiled_truth FROM pages WHERE slug = ?")
      .get("people/jane-doe");
    expect(page?.compiled_truth).toContain("CTO of Beta Corp");
  });
});

describe("tags", () => {
  it("creates tags from frontmatter on put", () => {
    const db = makeDb();
    cmdPut(db, "people/jane-doe", SAMPLE_PAGE, {});
    const tags = db
      .query<{ tag: string }, []>("SELECT tag FROM tags ORDER BY tag")
      .all()
      .map((r) => r.tag);
    expect(tags).toContain("founder");
    expect(tags).toContain("ai");
  });

  it("adds and lists tags", () => {
    const db = makeDb();
    cmdPut(db, "people/jane-doe", SAMPLE_PAGE, {});
    cmdTag(db, "people/jane-doe", "yc-alum", {});

    const tags = db
      .query<{ tag: string }, []>("SELECT tag FROM tags ORDER BY tag")
      .all()
      .map((r) => r.tag);
    expect(tags).toContain("yc-alum");
  });
});

describe("links", () => {
  it("creates and queries backlinks", () => {
    const db = makeDb();
    cmdPut(db, "people/jane-doe", SAMPLE_PAGE, {});
    cmdPut(db, "companies/acme", `---\ntitle: Acme\ntype: company\n---\n# Acme\n> A company.\n`, {});
    cmdLink(db, "people/jane-doe", "companies/acme", { context: "CEO of Acme Corp" });

    const linkCount = db
      .query<{ n: number }, []>("SELECT COUNT(*) as n FROM links")
      .get()!.n;
    expect(linkCount).toBe(1);
  });
});

describe("timeline", () => {
  it("adds timeline entries", () => {
    const db = makeDb();
    cmdPut(db, "people/jane-doe", SAMPLE_PAGE, {});
    cmdTimelineAdd(db, "people/jane-doe", {
      date: "2024-06-01",
      summary: "Follow-up call",
      source: "meeting",
    });

    const count = db
      .query<{ n: number }, []>("SELECT COUNT(*) as n FROM timeline_entries")
      .get()!.n;
    expect(count).toBe(1);
  });
});

describe("stats", () => {
  it("reports correct counts", () => {
    const db = makeDb();
    cmdPut(db, "people/jane-doe", SAMPLE_PAGE, {});
    cmdPut(db, "companies/acme", `---\ntitle: Acme\ntype: company\n---\n# Acme\n> A company.\n`, {});

    const pageCount = db
      .query<{ n: number }, []>("SELECT COUNT(*) as n FROM pages")
      .get()!.n;
    expect(pageCount).toBe(2);
  });
});

describe("search", () => {
  it("finds pages by keyword", () => {
    const db = makeDb();
    cmdPut(db, "people/jane-doe", SAMPLE_PAGE, {});

    const results = db
      .query<{ slug: string }, []>(
        `SELECT p.slug FROM page_fts
         JOIN pages p ON p.id = page_fts.rowid
         WHERE page_fts MATCH '"Jane"'`
      )
      .all();
    expect(results.some((r) => r.slug === "people/jane-doe")).toBe(true);
  });
});
