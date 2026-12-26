import { beforeEach, describe, test } from "node:test";
import { expect } from "./expect.ts";
import { createDegoogProvider, parseJsonResults } from "../src/providers/degoog.ts";
import { clearCooldowns } from "../src/util/cooldown.ts";
import { SearchProviderError, type SearchOptions } from "../src/core/types.ts";

const options: SearchOptions = { limit: 5, timeoutMs: 1000 };

beforeEach(clearCooldowns);

describe("degoog provider", () => {
  test("parses results with snippet or content", () => {
    const results = parseJsonResults(JSON.stringify({
      results: [
        { title: "A", url: "https://a.test", snippet: "first" },
        { title: "B", url: "https://b.test", content: "second" },
      ],
    }), { limit: 5 });
    expect(results.map(r => r.snippet)).toEqual(["first", "second"]);
  });

  test("posts to public /api/search by default", async () => {
    let seenUrl = "";
    let seenBody = "";
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      seenUrl = String(url);
      seenBody = String(init?.body);
      return new Response(JSON.stringify({ results: [{ title: "D", url: "https://d.test", snippet: "s" }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const provider = createDegoogProvider();
    expect(provider.isAvailable()).toBe(true);
    const response = await provider.search("hello", { ...options, fetchImpl });
    expect(seenUrl).toBe("https://degoog.org/api/search");
    expect(JSON.parse(seenBody)).toEqual({ query: "hello", type: "web", page: 1 });
    expect(response.results).toHaveLength(1);
  });

  test("rejects disabled base URL and 401 protected instances", async () => {
    const disabled = createDegoogProvider({ baseUrl: "" });
    expect(disabled.isAvailable()).toBe(false);

    const fetchImpl = (async () => new Response("unauthorized", { status: 401 })) as unknown as typeof fetch;
    try {
      await createDegoogProvider({ baseUrl: "https://private.example" }).search("hello", { ...options, fetchImpl });
      throw new Error("expected error");
    } catch (err) {
      expect((err as SearchProviderError).kind).toBe("unsupported");
    }
  });
});
