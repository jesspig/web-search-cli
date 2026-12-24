import { SearchProviderError, type SearchOptions, type SearchProvider, type SearchResponse } from "./types.ts";

export interface RouteResult {
  response: SearchResponse;
  attempted: string[];
}

export async function routeSearch(
  query: string,
  providers: readonly SearchProvider[],
  options: SearchOptions,
  requested?: string[],
): Promise<RouteResult> {
  const candidates = selectProviders(providers, requested);
  if (candidates.length === 0) {
    throw new Error("No search provider available");
  }
  const attempted: string[] = [];
  const errors: string[] = [];
  for (const provider of candidates) {
    attempted.push(provider.name);
    try {
      const response = await provider.search(query, options);
      return { response, attempted };
    } catch (err) {
      if (err instanceof SearchProviderError && err.kind === "aborted") throw err;
      errors.push(`${provider.name}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  throw new Error(`All providers failed:\n${errors.join("\n")}`);
}

export function selectProviders(
  providers: readonly SearchProvider[],
  requested?: string[],
): SearchProvider[] {
  if (!requested || requested.length === 0) {
    return providers.filter(provider => provider.isAvailable());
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
