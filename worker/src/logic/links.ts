// Pure outbound-link extraction (no DOM libs) — used by the discovery script
// and testable without network or cheerio.
export interface OutboundLink {
  href: string;
  text: string;
}

const LINK_RE = /<a\b[^>]*\bhref=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;

export function extractOutboundLinks(html: string): OutboundLink[] {
  const out: OutboundLink[] = [];
  for (const match of html.matchAll(LINK_RE)) {
    const href = match[1]?.trim() ?? "";
    if (!href) continue;
    const rawText = match[2] ?? "";
    const text = rawText.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
    out.push({ href, text });
  }
  return out;
}
