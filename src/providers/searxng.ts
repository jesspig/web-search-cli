import { appendDomainQuery, buildDomainFilters, matchesDomain } from "../util/domain.ts";
import { requestText } from "../util/http.ts";
import { markCooldown } from "../util/cooldown.ts";
import { clampText } from "../util/text.ts";
import { SearchProviderError, type SearchOptions, type SearchProvider, type SearchResult } from "../core/types.ts";

const COOLDOWN_MS = 30_000;
const MAX_SNIPPET_CHARS = 500;

export function createSearXNGProvider(options: { baseUrl?: string } = {}): SearchProvider {
  const raw = (options.baseUrl ?? process.env.SEARXNG_BASE_URL ?? "").trim();
  const baseUrl = normalizeBaseUrl(raw);
  return {
    name: "searxng",
    keyless: true,
    isAvailable: () => baseUrl !== null,
    async search(query, searchOptions) {
      if (baseUrl === null) {
        throw new SearchProviderError("searxng", "unsupported", "searxngBaseUrl is not configured");
      }
      const url = new URL(`${baseUrl}/search`);
      url.searchParams.set("q", appendDomainQuery(query, searchOptions));
      url.searchParams.set("format", "json");
      const { status, text } = await requestText(
        url.toString(),
        { method: "GET", headers: { Accept: "application/json" } },
        searchOptions.timeoutMs,
        "searxng",
        searchOptions.signal,
        searchOptions.fetchImpl,
      );
      if (status === 429) {
        markCooldown("searxng", COOLDOWN_MS);
        throw new SearchProviderError("searxng", "rate-limited", "HTTP 429 from searxng");
      }
      if (status !== 200) {
        throw new SearchProviderError("searxng", "network", `HTTP ${status} from searxng`);
      }
      const results = parseJsonResults(text, searchOptions);
      if (results.length === 0) {
        throw new SearchProviderError("searxng", "invalid-response", "SearXNG returned no parseable results");
      }
      return { provider: "searxng", query, results };
    },
  };
}

export function parseJsonResults(text: string, options: Pick<SearchOptions, "limit" | "domain" | "excludeDomain">): SearchResult[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SearchProviderError("searxng", "invalid-response", "SearXNG returned invalid JSON");
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new SearchProviderError("searxng", "invalid-response", "SearXNG expected an object envelope");
  }
  const envelope = raw as Record<string, unknown>;
  if (!Array.isArray(envelope.results)) {
    throw new SearchProviderError("searxng", "invalid-response", "SearXNG expected a results array");
  }
  const filters = buildDomainFilters(options);
  return envelope.results.flatMap((item): SearchResult[] => {
    if (item === null || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    const url = typeof record.url === "string" ? record.url : "";
    if (!url || !matchesDomain(url, filters)) return [];
    const snippet = typeof record.content === "string" ? record.content
      : typeof record.snippet === "string" ? record.snippet : "";
    return [{
      title: typeof record.title === "string" ? record.title : url,
      url,
      snippet: clampText(snippet.replace(/\s+/g, " ").trim(), MAX_SNIPPET_CHARS),
    }];
  }).slice(0, options.limit);
}

function normalizeBaseUrl(value: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    url.pathname = url.pathname.replace(/\/+$/, "");
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}
