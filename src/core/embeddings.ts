import type { Database } from "bun:sqlite";
import { chunkContent } from "./markdown";

// --- Embedding API ---

export async function getEmbedding(
  text: string,
  model: string = "text-embedding-3-small"
): Promise<Float32Array> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY not set");

  const res = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({ input: text, model }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Embedding API error ${res.status}: ${err}`);
  }

  const json = (await res.json()) as { data: [{ embedding: number[] }] };
  return new Float32Array(json.data[0].embedding);
}

// --- Float32Array ↔ BLOB serialization ---

export function embeddingToBlob(vec: Float32Array): Buffer {
  return Buffer.from(vec.buffer);
}

export function blobToEmbedding(blob: Buffer): Float32Array {
  return new Float32Array(blob.buffer, blob.byteOffset, blob.byteLength / 4);
}

// --- Cosine similarity ---

export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0, magA = 0, magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  return dot / (Math.sqrt(magA) * Math.sqrt(magB) + 1e-10);
}

// --- Store embeddings for a page ---

export async function embedPage(
  db: Database,
  pageId: number,
  compiledTruth: string,
  timeline: string,
  model: string = "text-embedding-3-small",
  chunkStrategy: string = "section"
): Promise<number> {
  const chunks = chunkContent(compiledTruth, timeline, chunkStrategy);
  if (chunks.length === 0) return 0;

  // Delete old embeddings for this page
  db.query("DELETE FROM page_embeddings WHERE page_id = ?").run(pageId);

  const insert = db.prepare(
    "INSERT INTO page_embeddings (page_id, chunk_index, chunk_text, embedding, model) VALUES (?, ?, ?, ?, ?)"
  );

  for (let i = 0; i < chunks.length; i++) {
    const vec = await getEmbedding(chunks[i], model);
    insert.run(pageId, i, chunks[i], embeddingToBlob(vec), model);
  }

  return chunks.length;
}

// --- Semantic search ---

export type EmbeddingRow = {
  page_id: number;
  chunk_index: number;
  chunk_text: string;
  embedding: Buffer;
  slug: string;
  title: string;
};

export async function semanticSearch(
  db: Database,
  question: string,
  limit: number = 10,
  model: string = "text-embedding-3-small"
): Promise<Array<{ slug: string; title: string; score: number; chunk: string }>> {
  const queryVec = await getEmbedding(question, model);

  const rows = db
    .query<EmbeddingRow, []>(
      `SELECT e.page_id, e.chunk_index, e.chunk_text, e.embedding,
              p.slug, p.title
       FROM page_embeddings e
       JOIN pages p ON p.id = e.page_id`
    )
    .all();

  const scored = rows.map((row) => {
    const vec = blobToEmbedding(row.embedding);
    const score = cosineSimilarity(queryVec, vec);
    return { slug: row.slug, title: row.title, score, chunk: row.chunk_text };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}
