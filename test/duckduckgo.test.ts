import { beforeEach, describe, test } from "node:test";
import { expect } from "./expect.ts";
import { createDuckDuckGoProvider, parseDuckDuckGoHtml } from "../src/providers/duckduckgo.ts";
import { buildDomainFilters } from "../src/util/domain.ts";
import { clearCooldowns, getCooldownRemaining } from "../src/util/cooldown.ts";
import { SearchProviderError, type SearchOptions } from "../src/core/types.ts";

const options: SearchOptions = { limit: 5, timeoutMs: 1000 };
const html = [
  '<div class="result result--ad"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fad.example%2F">Ad</a></div>',
  '<div class="result results_links">',
  '  <a rel="nofollow" class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fbun.sh%2Fdocs&amp;rut=abc">Bun &amp; Docs</a>',
  '  <a class="result__snippet" href="//duckduckgo.com/l/">Fast <b>JavaScript</b> runtime</a>',
  '</div>',
  '<div class="result results_links">',
  '  <a rel="nofollow" class="result__a" href="https://example.com/page">Example</a>',
  '  <div class="result__snippet">Example snippet</div>',
  '</div>',
].join("\n");

beforeEach(clearCooldowns);

describe("duckduckgo provider", () => {
  test("parses HTML, decodes uddg and entities, skips ads", () => {
    const results = parseDuckDuckGoHtml(html, 5, buildDomainFilters({}));
    expect(results).toHaveLength(2);
    expect(results[0]).toEqual({
      title: "Bun & Docs",
      url: "https://bun.sh/docs",
      snippet: "Fast JavaScript runtime",
    });
    expect(results[1]?.url).toBe("https://example.com/page");
  });

  test("respects domain filters", () => {
    const results = parseDuckDuckGoHtml(html, 5, buildDomainFilters({ domain: ["bun.sh"] }));
    expect(results).toHaveLength(1);
    expect(results[0]?.url).toBe("https://bun.sh/docs");
  });

  test("sends browser UA and cools down on bot check", async () => {
    let seenUA = "";
    const fetchImpl = (async (_url: string, init?: RequestInit) => {
      seenUA = String((init?.headers as Record<string, string>)["User-Agent"]);
      return new Response('<div class="anomaly-modal__box">challenge</div>', { status: 202 });
    }) as unknown as typeof fetch;
    const provider = createDuckDuckGoProvider();
    try {
      await provider.search("hello", { ...options, fetchImpl });
      throw new Error("expected error");
    } catch (err) {
      expect((err as SearchProviderError).kind).toBe("rate-limited");
    }
    expect(seenUA).toContain("Mozilla");
    expect(getCooldownRemaining("duckduckgo")).toBeGreaterThan(0);
  });

  test("returns results from a normal 200 response", async () => {
    const fetchImpl = (async () => new Response(html, { status: 200 })) as unknown as typeof fetch;
    const response = await createDuckDuckGoProvider().search("bun", { ...options, fetchImpl });
    expect(response.results).toHaveLength(2);
  });
});
