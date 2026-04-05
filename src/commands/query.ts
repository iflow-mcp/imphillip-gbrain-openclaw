import type { Database } from "bun:sqlite";
import { ftsSearch } from "../core/fts";
import { semanticSearch } from "../core/embeddings";

export async function cmdQuery(
  db: Database,
  question: string,
  opts: { limit?: number; json?: boolean }
): Promise<void> {
  const limit = opts.limit ?? 10;

  // Check if embeddings exist
  const embCount = db
    .query<{ n: number }, []>("SELECT COUNT(*) as n FROM page_embeddings")
    .get()?.n ?? 0;

  // FTS layer
  const ftsResults = ftsSearch(db, question, undefined, limit);
  const ftsScores = new Map<string, number>();
  for (const r of ftsResults) {
    // Normalize FTS score to 0-1 range (approximate)
    ftsScores.set(r.slug, Math.min(r.score / 50, 1));
  }

  // Vector layer (only if embeddings exist)
  const vecScores = new Map<string, { score: number; chunk: string }>();
  if (embCount > 0) {
    try {
      const vecResults = await semanticSearch(db, question, limit * 2);
      for (const r of vecResults) {
        const existing = vecScores.get(r.slug);
        if (!existing || r.score > existing.score) {
          vecScores.set(r.slug, { score: r.score, chunk: r.chunk });
        }
      }
    } catch (e) {
      // No OPENAI_API_KEY or other error — fall back to FTS only
    }
  }

  // Merge scores: FTS × 0.4 + vector × 0.6
  const allSlugs = new Set([...ftsScores.keys(), ...vecScores.keys()]);
  const merged: Array<{
    slug: string;
    title: string;
    score: number;
    excerpt: string;
  }> = [];

  for (const slug of allSlugs) {
    const fts = ftsScores.get(slug) ?? 0;
    const vec = vecScores.get(slug)?.score ?? 0;
    const combined = fts * 0.4 + vec * 0.6;

    const page = db
      .query<{ title: string; type: string }, [string]>(
        "SELECT title, type FROM pages WHERE slug = ?"
      )
      .get(slug);
    if (!page) continue;

    // Boost person pages for person-intent queries
    const boost =
      /\bwho\b/i.test(question) && page.type === "person" ? 0.05 : 0;

    const excerpt =
      ftsResults.find((r) => r.slug === slug)?.snippet ??
      vecScores.get(slug)?.chunk.slice(0, 150) ??
      "";

    merged.push({
      slug,
      title: page.title,
      score: combined + boost,
      excerpt,
    });
  }

  merged.sort((a, b) => b.score - a.score);
  const top = merged.slice(0, limit);

  if (opts.json) {
    console.log(JSON.stringify(top, null, 2));
    return;
  }

  if (top.length === 0) {
    console.log("No results.");
    return;
  }

  for (const r of top) {
    console.log(`[${r.title}](${r.slug})  score: ${r.score.toFixed(3)}`);
    if (r.excerpt) console.log(`  ${r.excerpt.replace(/\n/g, " ")}`);
  }
}
