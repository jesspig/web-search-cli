import { afterEach, beforeEach, describe, test } from "node:test";
import { expect } from "./expect.ts";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runConfig } from "../src/commands/config-cmd.ts";
import { runCache } from "../src/commands/cache-cmd.ts";
import { runSearch } from "../src/commands/search.ts";
import { parseArgs } from "../src/cli/args.ts";
import type { SearchProvider } from "../src/core/types.ts";

let dir: string;

beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "wsc-cmd-")); });
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

describe("config and cache commands", () => {
  test("config path/init writes sample once without overwriting", () => {
    const path = join(dir, "nested", "config.json");
    expect(JSON.parse(runConfig("path", path, "json")).path).toBe(path);
    expect(JSON.parse(runConfig("init", path, "json")).created).toBe(true);
    expect(() => runConfig("init", path, "json")).toThrow("already exists");
    expect(() => runConfig("bogus", path, "json")).toThrow("Unknown config action");
  });

  test("cache stats and clear", () => {
    expect(JSON.parse(runCache("stats", "json", dir)).entries).toBe(0);
    expect(JSON.parse(runCache("clear", "json", dir)).removed).toBe(0);
  });

  test("search caches results and honors --no-cache", async () => {
    let calls = 0;
    const provider: SearchProvider = {
      name: "stub",
      keyless: true,
      isAvailable: () => true,
      async search(query) {
        calls++;
        return { provider: "stub", query, results: [{ title: "T", url: "https://t.test", snippet: "s" }] };
      },
    };
    const deps = { providers: [provider], readStdin: async () => "", now: () => Date.now(), cacheDir: dir };
    const first = JSON.parse(await runSearch(parseArgs(["search", "bun"]), {}, deps));
    const second = JSON.parse(await runSearch(parseArgs(["search", "bun"]), {}, deps));
    expect(calls).toBe(1);
    expect(first.meta.cached).toBe(false);
    expect(second.meta.cached).toBe(true);
    expect(second.results).toEqual(first.results);

    await runSearch(parseArgs(["search", "bun", "--no-cache"]), {}, deps);
    expect(calls).toBe(2);
  });
});
