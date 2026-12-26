import { beforeEach, describe, test } from "node:test";
import { expect } from "./expect.ts";
import { createKeenableProvider, parseJsonResults } from "../src/providers/keenable.ts";
import { clearCooldowns, getCooldownRemaining } from "../src/util/cooldown.ts";
import { SearchProviderError, type SearchOptions } from "../src/core/types.ts";

const options: SearchOptions = { limit: 5, timeoutMs: 1000 };

beforeEach(clearCooldowns);

describe("keenable provider", () => {
  test("parses results envelope", () => {
    const results = parseJsonResults(JSON.stringify({
      results: [{ title: "K", url: "https://k.test", snippet: "hello", description: "ignored" }],
    }), { limit: 5 });
    expect(results).toEqual([{ title: "K", url: "https://k.test", snippet: "hello" }]);
  });

  test("calls public endpoint with client title and no key", async () => {
    let seenUrl = "";
    let seenHeaders: Record<string, string> = {};
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      seenUrl = String(url);
      seenHeaders = init?.headers as Record<string, string>;
      return new Response(JSON.stringify({ results: [{ title: "A", url: "https://a.test", snippet: "s" }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const response = await createKeenableProvider().search("hello", { ...options, fetchImpl });
    expect(seenUrl).toBe("https://api.keenable.ai/v1/search/public");
    expect(seenHeaders["X-Keenable-Title"]).toBe("pi-web-access");
    expect(seenHeaders["X-API-Key"]).toBeUndefined();
    expect(response.results).toHaveLength(1);
  });

  test("cools down on 429", async () => {
    const fetchImpl = (async () => new Response("rate limit", { status: 429 })) as unknown as typeof fetch;
    try {
      await createKeenableProvider().search("hello", { ...options, fetchImpl });
      throw new Error("expected error");
    } catch (err) {
      expect((err as SearchProviderError).kind).toBe("rate-limited");
    }
    expect(getCooldownRemaining("keenable")).toBeGreaterThan(0);
  });
});
