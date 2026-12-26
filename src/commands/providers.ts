import { getCooldownRemaining } from "../util/cooldown.ts";
import type { OutputFormat, SearchProvider } from "../core/types.ts";

export function runProviders(
  providers: readonly SearchProvider[],
  format: OutputFormat,
  now = Date.now(),
): string {
  const list = providers.map(provider => ({
    name: provider.name,
    keyless: provider.keyless,
    available: provider.isAvailable(),
    cooldownMs: getCooldownRemaining(provider.name, now),
  }));
  if (format === "md" || format === "text") {
    return list.map(item => `${item.name}\tkeyless=${item.keyless}\tavailable=${item.available}\tcooldownMs=${item.cooldownMs}`).join("\n");
  }
  return format === "jsonl" ? JSON.stringify(list) : JSON.stringify({ providers: list }, null, 2);
}
