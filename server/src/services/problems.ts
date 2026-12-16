const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);

/** Trims, lowercases and de-duplicates topics, keeping the first occurrence of each. */
export function normalizeTopics(topics: string[]): string[] {
  const normalized = topics.map((topic) => topic.trim().toLowerCase());
  return [...new Set(normalized)];
}

/**
 * Returns the canonical form of an http(s) URL: lowercase host, no fragment,
 * no trailing slash on the path, query kept. Returns null if it is not a valid http(s) URL.
 */
export function normalizeUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (!ALLOWED_PROTOCOLS.has(url.protocol)) return null;

  const path = url.pathname.replace(/\/$/, "");
  return `${url.protocol}//${url.host}${path}${url.search}`;
}
