import type { OutputFormat, SearchProvider } from "../core/types.ts";

export function runProviders(providers: readonly SearchProvider[], format: OutputFormat): string {
  const list = providers.map(provider => ({
    name: provider.name,
    keyless: provider.keyless,
    available: provider.isAvailable(),
  }));
  if (format === "md" || format === "text") {
    return list.map(item => `${item.name}\tkeyless=${item.keyless}\tavailable=${item.available}`).join("\n");
  }
  return format === "jsonl" ? JSON.stringify(list) : JSON.stringify({ providers: list }, null, 2);
}
