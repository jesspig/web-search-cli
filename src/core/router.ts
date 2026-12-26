import { getCooldownRemaining, markCooldown } from "../util/cooldown.ts";
import { SearchProviderError, type SearchOptions, type SearchProvider, type SearchResponse } from "./types.ts";

const RATE_LIMIT_COOLDOWN_MS = 30_000;

export interface RouteFallback {
  provider: string;
  error: string;
}

export interface RouteResult {
  response: SearchResponse;
  attempted: string[];
  fallbacks: RouteFallback[];
}

export async function routeSearch(
  query: string,
  providers: readonly SearchProvider[],
  options: SearchOptions,
  requested?: string[],
  maxCandidates?: number,
): Promise<RouteResult> {
  const candidates = selectProviders(providers, requested).slice(0, maxCandidates);
  if (candidates.length === 0) {
    throw new Error("No search provider available");
  }
  const attempted: string[] = [];
  const fallbacks: RouteFallback[] = [];
  for (const provider of candidates) {
    attempted.push(provider.name);
    try {
      const response = await provider.search(query, options);
      return { response, attempted, fallbacks };
    } catch (err) {
      if (err instanceof SearchProviderError && err.kind === "aborted") throw err;
      const reason = err instanceof Error ? err.message : String(err);
      fallbacks.push({ provider: provider.name, error: reason });
      if (err instanceof SearchProviderError && err.kind === "rate-limited") {
        markCooldown(provider.name, RATE_LIMIT_COOLDOWN_MS);
      }
    }
  }
  throw new Error(`All providers failed:\n${fallbacks.map(item => `${item.provider}: ${item.error}`).join("\n")}`);
}

export function selectProviders(
  providers: readonly SearchProvider[],
  requested?: string[],
): SearchProvider[] {
  if (!requested || requested.length === 0) {
    return providers.filter(provider => provider.isAvailable() && getCooldownRemaining(provider.name) === 0);
  }
  const byName = new Map(providers.map(provider => [provider.name, provider]));
  return requested.map(name => {
    const provider = byName.get(name);
    if (!provider) {
      throw new Error(`Unknown provider: ${name}. Available: ${providers.map(p => p.name).join(", ")}`);
    }
    if (!provider.isAvailable()) {
      throw new Error(`Provider unavailable: ${name}`);
    }
    return provider;
  });
}
