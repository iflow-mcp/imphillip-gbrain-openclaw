import matter from "gray-matter";
import { stringify as yamlStringify } from "yaml";

export type ParsedPage = {
  slug: string;
  title: string;
  type: string;
  frontmatter: Record<string, unknown>;
  compiledTruth: string;
  timeline: string;
};

export function parseMarkdown(content: string, slug: string): ParsedPage {
  const parsed = matter(content);
  const fm = parsed.data as Record<string, unknown>;
  const body = parsed.content.trimStart();

  // Split at first horizontal rule (--- on its own line)
  const hrMatch = body.match(/^([\s\S]*?)\n---\n([\s\S]*)$/m);
  let compiledTruth: string;
  let timeline: string;

  if (hrMatch) {
    compiledTruth = hrMatch[1].trim();
    timeline = hrMatch[2].trim();
  } else {
    compiledTruth = body.trim();
    timeline = "";
  }

  // Derive title from frontmatter or first H1
  let title = (fm.title as string) ?? "";
  if (!title) {
    const h1 = compiledTruth.match(/^#\s+(.+)$/m);
    title = h1 ? h1[1].trim() : slug.split("/").pop() ?? slug;
  }

  // Derive type from frontmatter or slug prefix
  let type = (fm.type as string) ?? "";
  if (!type) {
    const prefix = slug.split("/")[0];
    type = slugPrefixToType(prefix) ?? "concept";
  }

  return { slug, title, type, frontmatter: fm, compiledTruth, timeline };
}

export function renderMarkdown(page: {
  frontmatter: string;
  compiled_truth: string;
  timeline: string;
}): string {
  const fm = JSON.parse(page.frontmatter);
  const yamlStr = yamlStringify(fm, { lineWidth: 0 });
  let body = page.compiled_truth;
  if (page.timeline) {
    body += "\n\n---\n\n" + page.timeline;
  }
  return `---\n${yamlStr}---\n\n${body}\n`;
}

export function slugPrefixToType(prefix: string): string {
  const map: Record<string, string> = {
    people: "person",
    person: "person",
    companies: "company",
    company: "company",
    deals: "deal",
    deal: "deal",
    yc: "yc",
    civic: "civic",
    projects: "project",
    project: "project",
    concepts: "concept",
    concept: "concept",
    sources: "source",
    source: "source",
    media: "media",
    meetings: "source",
    programs: "source",
  };
  return map[prefix] ?? "concept";
}

export function chunkContent(
  compiledTruth: string,
  timeline: string,
  strategy: string = "section"
): string[] {
  const full = [compiledTruth, timeline].filter(Boolean).join("\n\n---\n\n");

  if (strategy === "page") {
    return full ? [full] : [];
  }

  if (strategy === "section") {
    // Split on ## headers
    const sections = full.split(/(?=^## )/m).filter((s) => s.trim());
    if (sections.length === 0) return full ? [full] : [];
    // Chunk sections that are too long (~500 token boundary ~2000 chars)
    return sections.flatMap((s) => chunkBySize(s, 2000));
  }

  // paragraph
  return full.split(/\n\n+/).filter((s) => s.trim());
}

function chunkBySize(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    chunks.push(text.slice(start, start + maxChars));
    start += maxChars;
  }
  return chunks;
}
