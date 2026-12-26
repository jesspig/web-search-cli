import { appendDomainQuery, buildDomainFilters, matchesDomain } from "../util/domain.ts";
import { requestText } from "../util/http.ts";
import { markCooldown } from "../util/cooldown.ts";
import { clampText } from "../util/text.ts";
import { SearchProviderError, type SearchOptions, type SearchProvider, type SearchResult } from "../core/types.ts";

const DEFAULT_URL = "https://degoog.org";
const COOLDOWN_MS = 30_000;
const MAX_SNIPPET_CHARS = 500;

export function createDegoogProvider(options: { baseUrl?: string } = {}): SearchProvider {
  const configured = options.baseUrl ?? process.env.DEGOOG_URL ?? DEFAULT_URL;
  const baseUrl = normalizeBaseUrl(configured);
  return {
    name: "degoog",
    keyless: true,
    isAvailable: () => baseUrl !== null,
    async search(query, searchOptions) {
      if (baseUrl === null) {
        throw new SearchProviderError("degoog", "unsupported", "degoog base URL is disabled");
      }
      const body = {
        query: appendDomainQuery(query, searchOptions),
        type: "web",
        page: 1,
        ...(searchOptions.freshness ? { time: searchOptions.freshness } : {}),
      };
      const { status, text } = await requestText(
        `${baseUrl}/api/search`,
        { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify(body) },
        searchOptions.timeoutMs,
        "degoog",
        searchOptions.signal,
        searchOptions.fetchImpl,
      );
      if (status === 401) {
        throw new SearchProviderError("degoog", "unsupported", "degoog instance requires an API key; configure degoogBaseUrl to a public instance");
      }
      if (status === 429) {
        markCooldown("degoog", COOLDOWN_MS);
        throw new SearchProviderError("degoog", "rate-limited", "HTTP 429 from degoog");
      }
      if (status !== 200) {
        throw new SearchProviderError("degoog", "network", `HTTP ${status} from degoog`);
      }
      const results = parseJsonResults(text, searchOptions);
      if (results.length === 0) {
        throw new SearchProviderError("degoog", "invalid-response", "degoog returned no parseable results");
      }
      return { provider: "degoog", query, results };
    },
  };
}

export function parseJsonResults(text: string, options: Pick<SearchOptions, "limit" | "domain" | "excludeDomain">): SearchResult[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SearchProviderError("degoog", "invalid-response", "degoog returned invalid JSON");
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new SearchProviderError("degoog", "invalid-response", "degoog expected an object envelope");
  }
  const envelope = raw as Record<string, unknown>;
  if (!Array.isArray(envelope.results)) {
    throw new SearchProviderError("degoog", "invalid-response", "degoog expected a results array");
  }
  const filters = buildDomainFilters(options);
  return envelope.results.flatMap((item): SearchResult[] => {
    if (item === null || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    const url = typeof record.url === "string" ? record.url : "";
    if (!url || !matchesDomain(url, filters)) return [];
    const snippet = typeof record.snippet === "string" ? record.snippet
      : typeof record.content === "string" ? record.content : "";
    return [{
      title: typeof record.title === "string" ? record.title : url,
      url,
      snippet: clampText(snippet.replace(/\s+/g, " ").trim(), MAX_SNIPPET_CHARS),
    }];
  }).slice(0, options.limit);
}

function normalizeBaseUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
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
