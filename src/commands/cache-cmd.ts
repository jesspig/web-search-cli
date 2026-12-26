import { CliError } from "../cli/error.ts";
import type { OutputFormat } from "../core/types.ts";
import { cacheStats, clearCache, resolveCacheDir } from "../util/cache.ts";

export function runCache(action: string, format: OutputFormat, dir = resolveCacheDir()): string {
  switch (action) {
    case "stats": {
      const stats = cacheStats(dir);
      return format === "md" || format === "text"
        ? `dir=${stats.dir}\tentries=${stats.entries}\tbytes=${stats.bytes}\tttlMs=${stats.ttlMs}`
        : format === "jsonl" ? JSON.stringify(stats) : JSON.stringify(stats, null, 2);
    }
    case "clear": {
      const removed = clearCache(dir);
      return format === "md" || format === "text"
        ? `Removed ${removed} entries`
        : format === "jsonl" ? JSON.stringify({ removed }) : JSON.stringify({ removed }, null, 2);
    }
    default:
      throw new CliError(2, "INVALID_ARGUMENTS", `Unknown cache action: ${action}. Use stats or clear.`);
  }
}
