import type { CliConfig } from "../core/config.ts";
import type { ParsedArgs } from "../cli/args.ts";
import type { SearchProvider } from "../core/types.ts";
import { routeSearch } from "../core/router.ts";
import { formatSearchOutput, type SearchOutput } from "../output/format.ts";
import { cacheKey, readCache, writeCache } from "../util/cache.ts";

export interface SearchDeps {
  providers: SearchProvider[];
  readStdin: () => Promise<string>;
  now: () => number;
  cacheDir?: string;
}

export async function runSearch(args: ParsedArgs, config: CliConfig, deps: SearchDeps): Promise<string> {
  const limit = args.limit ?? config.limit ?? 5;
  const timeoutMs = args.timeoutMs ?? config.timeoutMs ?? 20000;
  const format = args.format ?? "json";
  const requested = args.provider ?? (config.provider ? splitProviders(config.provider) : undefined);
  const queries = args.stdin
    ? deps.readStdin().then(text => text.split(/\r?\n/).map(q => q.trim()).filter(q => q.length > 0))
    : Promise.resolve(args.query ? [args.query] : []);
  const queryList = await queries;
  if (queryList.length === 0) {
    throw new Error("Missing query. Usage: web-search-cli search <query>");
  }

  const lines: string[] = [];
  for (const query of queryList) {
    const started = deps.now();
    const key = cacheKey("search", {
      query,
      limit,
      timeoutMs,
      freshness: args.freshness,
      domain: args.domain,
      excludeDomain: args.excludeDomain,
      provider: requested,
      noFallback: args.noFallback,
    });
    let output: SearchOutput | null = args.noCache ? null : readCache<SearchOutput>(key, deps.cacheDir, started);
    if (output) {
      output = { ...output, meta: { ...output.meta, durationMs: 0, cached: true } };
    } else {
      const { response, attempted, fallbacks } = await routeSearch(
        query,
        deps.providers,
        {
          limit,
          timeoutMs,
          freshness: args.freshness,
          domain: args.domain,
          excludeDomain: args.excludeDomain,
        },
        requested,
        args.noFallback ? 1 : undefined,
      );
      output = {
        query: response.query,
        provider: response.provider,
        results: response.results,
        meta: { durationMs: deps.now() - started, attempted, fallbacks, cached: false },
        warnings: fallbacks.map(item => `${item.provider} failed: ${item.error.split("\n")[0]}`),
      };
      if (!args.noCache) writeCache(key, output, deps.cacheDir, deps.now());
    }
    lines.push(formatSearchOutput(output, args.stdin ? "jsonl" : format));
  }
  return lines.join("\n");
}

function splitProviders(value: string): string[] {
  return value.split(",").map(item => item.trim()).filter(item => item.length > 0);
}
