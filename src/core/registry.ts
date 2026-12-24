import type { CliConfig } from "./config.ts";
import type { SearchProvider } from "./types.ts";
import { createExaMcpProvider } from "../providers/exa-mcp.ts";
import { createDuckDuckGoProvider } from "../providers/duckduckgo.ts";
import { createKeenableProvider } from "../providers/keenable.ts";
import { createDegoogProvider } from "../providers/degoog.ts";

export const DEFAULT_PROVIDER_ORDER = ["exa-mcp", "duckduckgo", "keenable", "degoog"] as const;

export function buildProviders(config: CliConfig): SearchProvider[] {
  return [
    createExaMcpProvider({ url: config.exaMcpUrl }),
    createDuckDuckGoProvider(),
    createKeenableProvider({ url: config.keenableUrl }),
    createDegoogProvider({ baseUrl: config.degoogBaseUrl }),
  ];
}
