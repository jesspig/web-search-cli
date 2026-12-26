import { beforeEach, describe, test } from "node:test";
import { expect } from "./expect.ts";
import { createSearXNGProvider, parseJsonResults } from "../src/providers/searxng.ts";
import { clearCooldowns, getCooldownRemaining } from "../src/util/cooldown.ts";
import { SearchProviderError, type SearchOptions } from "../src/core/types.ts";

const options: SearchOptions = { limit: 5, timeoutMs: 1000 };

beforeEach(clearCooldowns);

describe("searxng provider", () => {
  test("is disabled without baseUrl and parses JSON envelope", () => {
    expect(createSearXNGProvider().isAvailable()).toBe(false);
    const results = parseJsonResults(JSON.stringify({
      results: [{ title: "S", url: "https://s.test", content: "snippet" }],
    }), { limit: 5 });
    expect(results).toEqual([{ title: "S", url: "https://s.test", snippet: "snippet" }]);
  });

  test("requests /search?format=json from configured instance", async () => {
    let seenUrl = "";
    const fetchImpl = (async (url: string) => {
      seenUrl = String(url);
      return new Response(JSON.stringify({ results: [{ title: "X", url: "https://x.test", content: "c" }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const provider = createSearXNGProvider({ baseUrl: "https://search.example/" });
    expect(provider.isAvailable()).toBe(true);
    const response = await provider.search("hello", { ...options, fetchImpl });
    expect(seenUrl).toBe("https://search.example/search?q=hello&format=json");
    expect(response.results).toHaveLength(1);
  });

  test("cools down on 429", async () => {
    const fetchImpl = (async () => new Response("", { status: 429 })) as unknown as typeof fetch;
    try {
      await createSearXNGProvider({ baseUrl: "https://search.example" }).search("hello", { ...options, fetchImpl });
      throw new Error("expected error");
    } catch (err) {
      expect((err as SearchProviderError).kind).toBe("rate-limited");
    }
    expect(getCooldownRemaining("searxng")).toBeGreaterThan(0);
  });
});
