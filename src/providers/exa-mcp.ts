import { postJsonRpc } from "../util/http.ts";
import {
  SearchProviderError,
  type SearchOptions,
  type SearchProvider,
  type SearchResponse,
  type SearchResult,
} from "../core/types.ts";

const DEFAULT_URL = "https://mcp.exa.ai/mcp";
const TOOL_NAME = "web_search_exa";
const SOURCE_HEADER = "pi-web-access";
const MAX_SNIPPET_CHARS = 500;
const BODY_HEADER = /\n(?:Text|Highlights):[ \t]*(?:\r?\n)?/;

export interface ExaMcpProviderOptions {
  url?: string;
}

export function createExaMcpProvider(options: ExaMcpProviderOptions = {}): SearchProvider {
  const url = options.url ?? DEFAULT_URL;
  return {
    name: "exa-mcp",
    keyless: true,
    isAvailable: () => true,
    async search(query, searchOptions) {
      const payload = {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: TOOL_NAME,
          arguments: { query: buildQuery(query, searchOptions), numResults: searchOptions.limit },
        },
      };
      const headers = {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "x-exa-source": SOURCE_HEADER,
      };
      const data = await postJsonRpc(
        `${url}?tools=${TOOL_NAME}`,
        payload,
        headers,
        searchOptions.timeoutMs,
        "exa-mcp",
        searchOptions.signal,
        searchOptions.fetchImpl,
      );
      if (data.error) {
        throw new SearchProviderError("exa-mcp", "invalid-response", data.error.message ?? "MCP error");
      }
      const text = data.result?.content?.find(block => block.type === "text")?.text;
      if (!text) {
        throw new SearchProviderError("exa-mcp", "invalid-response", "Missing text content in MCP response");
      }
      const results = parseResults(text, searchOptions.limit);
      if (results.length === 0) {
        throw new SearchProviderError("exa-mcp", "invalid-response", `No parseable results: ${text.slice(0, 160)}`);
      }
      return { provider: "exa-mcp", query, results };
    },
  };
}

export function buildQuery(
  query: string,
  options: Pick<SearchOptions, "freshness" | "domain" | "excludeDomain">,
): string {
  const parts = [query];
  for (const domain of options.domain ?? []) parts.push(`site:${domain}`);
  for (const domain of options.excludeDomain ?? []) parts.push(`-site:${domain}`);
  switch (options.freshness) {
    case "day": parts.push("past 24 hours"); break;
    case "week": parts.push("past week"); break;
    case "month": parts.push("past month"); break;
    case "year": parts.push("past year"); break;
  }
  return parts.join(" ");
}

export function parseResults(text: string, limit: number): SearchResult[] {
  const jsonResults = parseJsonResults(text);
  return (jsonResults ?? parseTextBlocks(text)).slice(0, limit);
}

function parseJsonResults(text: string): SearchResult[] | null {
  try {
    const parsed = JSON.parse(text) as { results?: unknown };
    if (!Array.isArray(parsed.results)) return null;
    return parsed.results.flatMap((item): SearchResult[] => {
      if (item === null || typeof item !== "object") return [];
      const record = item as Record<string, unknown>;
      const url = typeof record.url === "string" ? record.url : "";
      if (!url) return [];
      const text = typeof record.text === "string" ? record.text
        : typeof record.highlights === "string" ? record.highlights : "";
      return [{
        title: typeof record.title === "string" ? record.title : url,
        url,
        snippet: clamp(text.replace(/\s+/g, " ").trim(), MAX_SNIPPET_CHARS),
        ...(isMetadata(record.publishedDate) ? { publishedAt: String(record.publishedDate) } : {}),
        ...(isMetadata(record.author) ? { author: String(record.author) } : {}),
      }];
    });
  } catch {
    return null;
  }
}

function parseTextBlocks(text: string): SearchResult[] {
  return text.split(/(?=^Title: )/m).flatMap((block): SearchResult[] => {
    const bodyStart = block.search(BODY_HEADER);
    const header = bodyStart < 0 ? block : block.slice(0, bodyStart);
    const url = header.match(/^URL: (.+)$/m)?.[1]?.trim();
    if (!url) return [];
    const title = header.match(/^Title: (.+)$/m)?.[1]?.trim() || url;
    const published = cleanMetadata(header.match(/^Published: (.+)$/m)?.[1]);
    const author = cleanMetadata(header.match(/^Author: (.+)$/m)?.[1]);
    const body = bodyStart < 0 ? "" : block.slice(bodyStart)
      .replace(BODY_HEADER, "")
      .replace(/\n---\s*$/, "")
      .trim();
    return [{
      title,
      url,
      snippet: clamp(body.replace(/\s+/g, " ").trim(), MAX_SNIPPET_CHARS),
      ...(published ? { publishedAt: published } : {}),
      ...(author ? { author } : {}),
    }];
  });
}

function clamp(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max).trimEnd()}…` : value;
}

function cleanMetadata(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed && trimmed.toUpperCase() !== "N/A" ? trimmed : undefined;
}

function isMetadata(value: unknown): boolean {
  return typeof value === "string" && cleanMetadata(value) !== undefined;
}
