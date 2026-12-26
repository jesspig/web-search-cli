import { afterEach, beforeEach, describe, test } from "node:test";
import { expect } from "./expect.ts";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cacheKey, cacheStats, clearCache, readCache, writeCache } from "../src/util/cache.ts";

let dir: string;

beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "wsc-cache-")); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

describe("cache", () => {
  test("writes, reads and clears entries", () => {
    const key = cacheKey("search", { query: "bun" });
    expect(readCache(key, dir, 1000)).toBeNull();
    writeCache(key, { provider: "exa-mcp" }, dir, 1000);
    expect(readCache(key, dir, 2000)).toEqual({ provider: "exa-mcp" });
    expect(cacheStats(dir, 2000).entries).toBe(1);
    expect(cacheStats(dir, 2000).bytes).toBeGreaterThan(0);
    expect(clearCache(dir)).toBe(1);
    expect(readCache(key, dir, 2000)).toBeNull();
  });

  test("expires entries after TTL", () => {
    const key = cacheKey("fetch", { url: "https://bun.sh" });
    writeCache(key, { content: "hi" }, dir, 1000);
    expect(readCache(key, dir, 1000 + 599_000)).toEqual({ content: "hi" });
    expect(readCache(key, dir, 1000 + 601_000)).toBeNull();
    expect(cacheStats(dir, 1000 + 601_000).entries).toBe(0);
  });
});
