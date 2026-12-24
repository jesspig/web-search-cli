import { describe, expect, test } from "bun:test";
import { routeSearch, selectProviders } from "../src/core/router.ts";
import { SearchProviderError, type SearchOptions, type SearchProvider, type SearchResponse } from "../src/core/types.ts";

const options: SearchOptions = { limit: 5, timeoutMs: 100 };

function provider(name: string, impl: () => Promise<SearchResponse>, available = true): SearchProvider {
  return { name, keyless: true, isAvailable: () => available, search: impl };
}

describe("router", () => {
  test("filters available providers and rejects unknown names", () => {
    const providers = [
      provider("a", async () => ({ provider: "a", query: "q", results: [] })),
      provider("b", async () => ({ provider: "b", query: "q", results: [] }), false),
    ];
    expect(selectProviders(providers).map(p => p.name)).toEqual(["a"]);
    expect(() => selectProviders(providers, ["missing"])).toThrow("Unknown provider");
    expect(() => selectProviders(providers, ["b"])).toThrow("unavailable");
  });

  test("falls back to next provider and records attempts", async () => {
    const providers = [
      provider("first", async () => { throw new SearchProviderError("first", "rate-limited", "429"); }),
      provider("second", async () => ({ provider: "second", query: "q", results: [{ title: "T", url: "https://t.test", snippet: "s" }] })),
    ];
    const result = await routeSearch("q", providers, options);
    expect(result.response.provider).toBe("second");
    expect(result.attempted).toEqual(["first", "second"]);
  });

  test("does not fall back on abort", async () => {
    const providers = [
      provider("first", async () => { throw new SearchProviderError("first", "aborted", "cancelled"); }),
      provider("second", async () => ({ provider: "second", query: "q", results: [] })),
    ];
    await expect(routeSearch("q", providers, options)).rejects.toThrow("cancelled");
  });
});
