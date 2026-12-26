import { buildDomainFilters, matchesDomain, type DomainFilters } from "../util/domain.ts";
import { requestText } from "../util/http.ts";
import { markCooldown } from "../util/cooldown.ts";
import { clampText, stripTags } from "../util/text.ts";
import { SearchProviderError, type SearchOptions, type SearchProvider, type SearchResult } from "../core/types.ts";

const SEARCH_URL = "https://html.duckduckgo.com/html/";
const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const BOT_CHECK_COOLDOWN_MS = 60_000;
const MAX_SNIPPET_CHARS = 500;

export function createDuckDuckGoProvider(): SearchProvider {
  return {
    name: "duckduckgo",
    keyless: true,
    isAvailable: () => true,
    async search(query, options) {
      const filters = buildDomainFilters(options);
      const url = new URL(SEARCH_URL);
      url.searchParams.set("q", appendRecency(query, options));
      const { status, text } = await requestText(
        url.toString(),
        { method: "GET", headers: { Accept: "text/html", "User-Agent": USER_AGENT } },
        options.timeoutMs,
        "duckduckgo",
        options.signal,
        options.fetchImpl,
      );
      if (status === 429 || status === 202 || /anomaly-modal__box|challenge-form/.test(text)) {
        markCooldown("duckduckgo", BOT_CHECK_COOLDOWN_MS);
        throw new SearchProviderError("duckduckgo", "rate-limited", `DuckDuckGo bot check or rate limit (HTTP ${status})`);
      }
      if (status !== 200) {
        throw new SearchProviderError("duckduckgo", "network", `HTTP ${status} from duckduckgo`);
      }
      const results = parseDuckDuckGoHtml(text, options.limit, filters);
      if (results.length === 0 && !/no-results__message/.test(text)) {
        throw new SearchProviderError("duckduckgo", "invalid-response", "DuckDuckGo returned no parseable results");
      }
      return { provider: "duckduckgo", query, results };
    },
  };
}

export function parseDuckDuckGoHtml(html: string, limit: number, filters: DomainFilters): SearchResult[] {
  const cleaned = html.replace(/<div[^>]*class="[^"]*result--ad[^"]*"[^>]*>[\s\S]*?<\/div>/g, "");
  const anchorRE = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const results: SearchResult[] = [];
  let match: RegExpExecArray | null;
  while ((match = anchorRE.exec(cleaned)) !== null && results.length < limit) {
    const title = stripTags(match[2] ?? "");
    const url = decodeResultUrl(match[1] ?? "");
    if (!title || !url || !matchesDomain(url, filters)) continue;
    const rest = cleaned.slice(match.index + match[0].length);
    const nextAnchor = rest.search(/<a[^>]*class="[^"]*result__a[^"]*"/i);
    const window = nextAnchor < 0 ? rest : rest.slice(0, nextAnchor);
    const snippetMatch = /class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/i.exec(window);
    results.push({
      title,
      url,
      snippet: clampText(snippetMatch ? stripTags(snippetMatch[1] ?? "") : "", MAX_SNIPPET_CHARS),
    });
  }
  return results;
}

function decodeResultUrl(href: string): string | null {
  try {
    const link = new URL(href, SEARCH_URL);
    const destination = link.searchParams.get("uddg") ?? link.href;
    const parsed = new URL(destination);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}

function appendRecency(query: string, options: Pick<SearchOptions, "freshness" | "domain" | "excludeDomain">): string {
  const parts = [query];
  for (const domain of options.domain ?? []) parts.push(`site:${domain.trim()}`);
  for (const domain of options.excludeDomain ?? []) parts.push(`-site:${domain.trim()}`);
  if (options.freshness === "day") parts.push("past 24 hours");
  if (options.freshness === "week") parts.push("past week");
  return parts.join(" ");
}
