import { describe, test } from "node:test";
import { expect } from "./expect.ts";
import { buildQuery, createExaMcpProvider, parseResults } from "../src/providers/exa-mcp.ts";
import { SearchProviderError, type SearchOptions } from "../src/core/types.ts";

const baseOptions: SearchOptions = { limit: 5, timeoutMs: 1000 };

function mockFetch(body: string, status = 200): typeof fetch {
  return (async () => new Response(body, { status })) as unknown as typeof fetch;
}

describe("exa-mcp provider", () => {
  test("buildQuery appends filters", () => {
    expect(buildQuery("rust", {
      freshness: "week",
      domain: ["github.com"],
      excludeDomain: ["spam.com"],
    })).toBe("rust site:github.com -site:spam.com past week");
  });

  test("parses formatted text blocks", () => {
    const text = [
      "Title: Bun docs",
      "URL: https://bun.sh/docs",
      "Published: 2026-01-02",
      "Text: Bun is a fast JavaScript runtime.",
      "",
      "Title: Bun blog",
      "URL: https://bun.sh/blog",
      "Highlights:",
      "Latest release notes",
    ].join("\n");
    const results = parseResults(text, 5);
    expect(results).toHaveLength(2);
    expect(results[0]?.title).toBe("Bun docs");
    expect(results[0]?.publishedAt).toBe("2026-01-02");
    expect(results[0]?.snippet).toBe("Bun is a fast JavaScript runtime.");
    expect(results[1]?.snippet).toBe("Latest release notes");
  });

  test("parses JSON results", () => {
    const results = parseResults(JSON.stringify({
      results: [{ title: "Example", url: "https://example.com", text: "Hello world" }],
    }), 5);
    expect(results).toEqual([{ title: "Example", url: "https://example.com", snippet: "Hello world" }]);
  });

  test("sends JSON-RPC request without credentials", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const payload = JSON.stringify({
      result: { content: [{ type: "text", text: "Title: A\nURL: https://a.test\nText: body" }] },
    });
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      return new Response(payload, { status: 200 });
    }) as unknown as typeof fetch;
    const provider = createExaMcpProvider();
    const response = await provider.search("hello", { ...baseOptions, fetchImpl });
    expect(response.provider).toBe("exa-mcp");
    expect(response.results[0]?.url).toBe("https://a.test");
    expect(calls[0]?.url).toBe("https://mcp.exa.ai/mcp?tools=web_search_exa");
    const headers = calls[0]?.init?.headers as Record<string, string>;
    expect(headers["x-exa-source"]).toBe("pi-web-access");
    expect(headers.Authorization).toBeUndefined();
  });

  test("parses SSE response", async () => {
    const payload = "event: message\ndata: " + JSON.stringify({
      result: { content: [{ type: "text", text: "Title: S\nURL: https://s.test\nText: sse" }] },
    }) + "\n\n";
    const provider = createExaMcpProvider();
    const response = await provider.search("hello", { ...baseOptions, fetchImpl: mockFetch(payload) });
    expect(response.results[0]?.title).toBe("S");
  });

  test("classifies HTTP 429 and timeout", async () => {
    const provider = createExaMcpProvider();
    try {
      await provider.search("hello", { ...baseOptions, fetchImpl: mockFetch("", 429) });
      throw new Error("expected error");
    } catch (err) {
      expect(err).toBeInstanceOf(SearchProviderError);
      expect((err as SearchProviderError).kind).toBe("rate-limited");
    }

    const hangingFetch = (async (_url: string, init?: RequestInit) => {
      await new Promise<void>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      });
      return new Response("{}");
    }) as unknown as typeof fetch;
    try {
      await provider.search("hello", { ...baseOptions, timeoutMs: 20, fetchImpl: hangingFetch });
      throw new Error("expected error");
    } catch (err) {
      expect((err as SearchProviderError).kind).toBe("timeout");
    }
  });
});
