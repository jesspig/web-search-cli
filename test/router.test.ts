import { beforeEach, describe, test } from "node:test";
import { expect } from "./expect.ts";
import { routeSearch, selectProviders } from "../src/core/router.ts";
import { clearCooldowns, markCooldown } from "../src/util/cooldown.ts";
import { SearchProviderError, type SearchOptions, type SearchProvider, type SearchResponse } from "../src/core/types.ts";

const options: SearchOptions = { limit: 5, timeoutMs: 100 };

beforeEach(clearCooldowns);

function provider(name: string, impl: () => Promise<SearchResponse>, available = true): SearchProvider {
  return { name, keyless: true, isAvailable: () => available, search: impl };
}

describe("router", () => {
  test("filters available and cooling-down providers in auto mode", () => {
    const providers = [
      provider("a", async () => ({ provider: "a", query: "q", results: [] })),
      provider("b", async () => ({ provider: "b", query: "q", results: [] }), false),
      provider("c", async () => ({ provider: "c", query: "q", results: [] })),
    ];
    expect(selectProviders(providers).map(p => p.name)).toEqual(["a", "c"]);
    markCooldown("a", 10_000);
    expect(selectProviders(providers).map(p => p.name)).toEqual(["c"]);
    expect(selectProviders(providers, ["a"]).map(p => p.name)).toEqual(["a"]);
  });

  test("rejects unknown names", () => {
    expect(() => selectProviders([provider("a", async () => ({ provider: "a", query: "q", results: [] }))], ["missing"]))
      .toThrow("Unknown provider");
  });

  test("falls back to next provider and records attempts and fallbacks", async () => {
    const providers = [
      provider("first", async () => { throw new SearchProviderError("first", "rate-limited", "429"); }),
      provider("second", async () => ({ provider: "second", query: "q", results: [{ title: "T", url: "https://t.test", snippet: "s" }] })),
    ];
    const result = await routeSearch("q", providers, options);
    expect(result.response.provider).toBe("second");
    expect(result.attempted).toEqual(["first", "second"]);
    expect(result.fallbacks).toHaveLength(1);
    expect(result.fallbacks[0]?.provider).toBe("first");
  });

  test("respects maxCandidates for --no-fallback", async () => {
    const providers = [
      provider("first", async () => { throw new SearchProviderError("first", "network", "down"); }),
      provider("second", async () => ({ provider: "second", query: "q", results: [] })),
    ];
    await expect(routeSearch("q", providers, options, undefined, 1)).rejects.toThrow("All providers failed");
  });

  test("does not fall back on abort", async () => {
    const providers = [
      provider("first", async () => { throw new SearchProviderError("first", "aborted", "cancelled"); }),
      provider("second", async () => ({ provider: "second", query: "q", results: [] })),
    ];
    await expect(routeSearch("q", providers, options)).rejects.toThrow("cancelled");
  });
});
