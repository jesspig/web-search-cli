import { appendDomainQuery, buildDomainFilters, matchesDomain } from "../util/domain.ts";
import { requestText } from "../util/http.ts";
import { markCooldown } from "../util/cooldown.ts";
import { clampText } from "../util/text.ts";
import { SearchProviderError, type Freshness, type SearchOptions, type SearchProvider, type SearchResult } from "../core/types.ts";

const PUBLIC_URL = "https://api.keenable.ai/v1/search/public";
const CLIENT_TITLE = "pi-web-access";
const COOLDOWN_MS = 30_000;
const MAX_SNIPPET_CHARS = 500;

export function createKeenableProvider(options: { url?: string } = {}): SearchProvider {
  const url = options.url ?? PUBLIC_URL;
  return {
    name: "keenable",
    keyless: true,
    isAvailable: () => true,
    async search(query, searchOptions) {
      const body = {
        query: appendDomainQuery(query, searchOptions),
        max_results: searchOptions.limit,
        snippet_max_length: MAX_SNIPPET_CHARS,
        ...(searchOptions.freshness ? { published_after: recencyDate(searchOptions.freshness) } : {}),
      };
      const { status, text } = await requestText(
        url,
        {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "X-Keenable-Title": CLIENT_TITLE,
          },
          body: JSON.stringify(body),
        },
        searchOptions.timeoutMs,
        "keenable",
        searchOptions.signal,
        searchOptions.fetchImpl,
      );
      if (status === 429) {
        markCooldown("keenable", COOLDOWN_MS);
        throw new SearchProviderError("keenable", "rate-limited", "HTTP 429 from keenable");
      }
      if (status !== 200) {
        throw new SearchProviderError("keenable", "network", `HTTP ${status} from keenable`);
      }
      const results = parseJsonResults(text, searchOptions);
      if (results.length === 0) {
        throw new SearchProviderError("keenable", "invalid-response", "Keenable returned no parseable results");
      }
      return { provider: "keenable", query, results };
    },
  };
}

export function parseJsonResults(text: string, options: Pick<SearchOptions, "limit" | "domain" | "excludeDomain">): SearchResult[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SearchProviderError("keenable", "invalid-response", "Keenable returned invalid JSON");
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new SearchProviderError("keenable", "invalid-response", "Keenable expected an object envelope");
  }
  const envelope = raw as Record<string, unknown>;
  if (!Array.isArray(envelope.results)) {
    throw new SearchProviderError("keenable", "invalid-response", "Keenable expected a results array");
  }
  const filters = buildDomainFilters(options);
  return envelope.results.flatMap((item): SearchResult[] => {
    if (item === null || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    const url = typeof record.url === "string" ? record.url : "";
    if (!url || !matchesDomain(url, filters)) return [];
    const snippet = typeof record.snippet === "string" ? record.snippet
      : typeof record.description === "string" ? record.description : "";
    return [{
      title: typeof record.title === "string" ? record.title : url,
      url,
      snippet: clampText(snippet.replace(/\s+/g, " ").trim(), MAX_SNIPPET_CHARS),
    }];
  }).slice(0, options.limit);
}

function recencyDate(freshness: Freshness): string {
  const days = freshness === "day" ? 1 : freshness === "week" ? 7 : freshness === "month" ? 30 : 365;
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}
