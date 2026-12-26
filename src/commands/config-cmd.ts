import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { CliError } from "../cli/error.ts";
import type { OutputFormat } from "../core/types.ts";

const SAMPLE_CONFIG = `{
  "provider": "exa-mcp,duckduckgo,keenable,degoog",
  "limit": 5,
  "timeoutMs": 20000,
  "searxngBaseUrl": ""
}
`;

export function runConfig(action: string, configPath: string, format: OutputFormat): string {
  switch (action) {
    case "path":
      return format === "json" || format === "jsonl"
        ? JSON.stringify({ path: configPath }, null, format === "json" ? 2 : 0)
        : configPath;
    case "init": {
      if (existsSync(configPath)) {
        throw new CliError(2, "CONFIG_EXISTS", `Config already exists: ${configPath}`);
      }
      mkdirSync(dirname(configPath), { recursive: true });
      writeFileSync(configPath, SAMPLE_CONFIG, "utf8");
      return format === "json" || format === "jsonl"
        ? JSON.stringify({ path: configPath, created: true }, null, format === "json" ? 2 : 0)
        : `Created ${configPath}`;
    }
    default:
      throw new CliError(2, "INVALID_ARGUMENTS", `Unknown config action: ${action}. Use path or init.`);
  }
}
