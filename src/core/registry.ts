import type { CliConfig } from "./config.ts";
import type { SearchProvider } from "./types.ts";
import { createSearXNGProvider } from "../providers/searxng.ts";
import { createExaMcpProvider } from "../providers/exa-mcp.ts";
import { createDuckDuckGoProvider } from "../providers/duckduckgo.ts";
import { createKeenableProvider } from "../providers/keenable.ts";
import { createDegoogProvider } from "../providers/degoog.ts";

export function buildProviders(config: CliConfig): SearchProvider[] {
  return [
    createSearXNGProvider({ baseUrl: config.searxngBaseUrl }),
    createExaMcpProvider({ url: config.exaMcpUrl || undefined }),
    createDuckDuckGoProvider(),
    createKeenableProvider({ url: config.keenableUrl || undefined }),
    createDegoogProvider({ baseUrl: config.degoogBaseUrl }),
  ];
}
