import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface CliConfig {
  provider?: string;
  limit?: number;
  timeoutMs?: number;
  searxngBaseUrl?: string;
  exaMcpUrl?: string;
  keenableUrl?: string;
  degoogBaseUrl?: string;
}

export function resolveConfigPath(): string {
  const explicit = process.env.WEB_SEARCH_CLI_CONFIG;
  if (explicit) return explicit;
  const xdg = process.env.XDG_CONFIG_HOME;
  return xdg
    ? join(xdg, "web-search-cli", "config.json")
    : join(homedir(), ".config", "web-search-cli", "config.json");
}

export function loadConfig(
  path: string = resolveConfigPath(),
  readText: (path: string) => string = (p) => readFileSync(p, "utf8"),
): CliConfig {
  if (!existsSync(path)) return {};
  const raw: unknown = JSON.parse(readText(path));
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`Invalid config in ${path}: expected a JSON object`);
  }
  return raw as CliConfig;
}
