import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const DEFAULT_CACHE_TTL_MS = 600_000;
const KEY_PATTERN = /^[a-f0-9]{32}\.json$/;

interface CacheEntry<T> {
  createdAt: number;
  data: T;
}

export interface CacheStats {
  dir: string;
  entries: number;
  bytes: number;
  ttlMs: number;
}

export function resolveCacheDir(): string {
  return process.env.WEB_SEARCH_CLI_CACHE_DIR || join(homedir(), ".cache", "web-search-cli");
}

export function cacheKey(kind: string, payload: unknown): string {
  return createHash("sha256").update(`${kind}:${JSON.stringify(payload)}`).digest("hex").slice(0, 32);
}

export function readCache<T>(
  key: string,
  dir: string = resolveCacheDir(),
  now = Date.now(),
  ttlMs = DEFAULT_CACHE_TTL_MS,
): T | null {
  const path = join(dir, `${key}.json`);
  if (!existsSync(path)) return null;
  try {
    const entry = JSON.parse(readFileSync(path, "utf8")) as CacheEntry<T>;
    if (typeof entry.createdAt !== "number" || now - entry.createdAt > ttlMs) {
      rmSync(path, { force: true });
      return null;
    }
    return entry.data;
  } catch {
    rmSync(path, { force: true });
    return null;
  }
}

export function writeCache<T>(key: string, data: T, dir: string = resolveCacheDir(), now = Date.now()): void {
  mkdirSync(dir, { recursive: true });
  if (process.platform !== "win32") chmodSync(dir, 0o700);
  const path = join(dir, `${key}.json`);
  writeFileSync(path, JSON.stringify({ createdAt: now, data } satisfies CacheEntry<T>), "utf8");
  if (process.platform !== "win32") chmodSync(path, 0o600);
}

export function cacheStats(
  dir: string = resolveCacheDir(),
  now = Date.now(),
  ttlMs = DEFAULT_CACHE_TTL_MS,
): CacheStats {
  const stats: CacheStats = { dir, entries: 0, bytes: 0, ttlMs };
  if (!existsSync(dir)) return stats;
  for (const name of readdirSync(dir)) {
    if (!KEY_PATTERN.test(name)) continue;
    const path = join(dir, name);
    try {
      const entry = JSON.parse(readFileSync(path, "utf8")) as CacheEntry<unknown>;
      if (typeof entry.createdAt !== "number" || now - entry.createdAt > ttlMs) {
        rmSync(path, { force: true });
        continue;
      }
      stats.entries++;
      stats.bytes += statSync(path).size;
    } catch {
      rmSync(path, { force: true });
    }
  }
  return stats;
}

export function clearCache(dir: string = resolveCacheDir()): number {
  if (!existsSync(dir)) return 0;
  let removed = 0;
  for (const name of readdirSync(dir)) {
    if (!KEY_PATTERN.test(name)) continue;
    rmSync(join(dir, name), { force: true });
    removed++;
  }
  return removed;
}
