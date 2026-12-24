import type { Freshness, OutputFormat } from "../core/types.ts";
import { CliError } from "./error.ts";

export type CommandName = "search" | "fetch" | "providers" | "doctor" | "config" | "cache" | "help" | "version";

export interface ParsedArgs {
  command: CommandName;
  action?: string;
  query?: string;
  url?: string;
  redirects?: "same-origin";
  maxChars?: number;
  noCache: boolean;
  stdin: boolean;
  noFallback: boolean;
  provider?: string[];
  limit?: number;
  freshness?: Freshness;
  domain?: string[];
  excludeDomain?: string[];
  format?: OutputFormat;
  timeoutMs?: number;
  configPath?: string;
}

export const HELP_TEXT = `web-search-cli - keyless web search for agents

Usage:
  web-search-cli search <query> [options]
  web-search-cli fetch <url> [options]
  web-search-cli providers [options]
  web-search-cli doctor [options]
  web-search-cli config <path|init>
  web-search-cli cache <stats|clear>
  web-search-cli help
  web-search-cli version

Keyless providers (auto fallback order):
  searxng (when configured), exa-mcp, duckduckgo, keenable, degoog

Options:
  -p, --provider <name[,name]>   Provider order (default: auto)
  -n, --limit <1..20>            Results per query (default: 5)
  --freshness <day|week|month|year>
  --domain <domain[,domain]>     Restrict to domains (site:)
  --exclude-domain <domain>      Exclude domains (-site:)
  --no-fallback                  Try only the first selected provider
  --no-cache                     Bypass cache for this call
  --stdin                        Read one query per line from stdin (jsonl output)
  --format <json|jsonl|md|text>  Output format (default: json)
  --timeout <ms>                 Request timeout (default: 20000)
  --redirects <same-origin>      Refuse cross-origin redirects (fetch)
  --max-chars <n>                Max output characters (fetch)
  --config <path>                Config file override
  -h, --help
  -v, --version
`;

const FRESHNESS_VALUES: readonly Freshness[] = ["day", "week", "month", "year"];
const FORMAT_VALUES: readonly OutputFormat[] = ["json", "jsonl", "md", "text"];
const ACTIONS: Record<string, readonly string[]> = {
  config: ["path", "init"],
  cache: ["stats", "clear"],
};

function emptyArgs(command: CommandName): ParsedArgs {
  return { command, noCache: false, stdin: false, noFallback: false };
}

export function parseArgs(argv: readonly string[]): ParsedArgs {
  if (argv.length === 0) return emptyArgs("help");
  const first = argv[0];
  if (first === "help" || first === "-h" || first === "--help") return emptyArgs("help");
  if (first === "version" || first === "-v" || first === "--version") return emptyArgs("version");
  if (first !== "search" && first !== "fetch" && first !== "providers" && first !== "doctor" && first !== "config" && first !== "cache") {
    throw new CliError(2, "INVALID_ARGUMENTS", `Unknown command: ${first}`);
  }

  const args = emptyArgs(first);
  const positional: string[] = [];

  for (let i = 1; i < argv.length; i++) {
    const token = argv[i];
    if (token === undefined) continue;
    if (token === "--help" || token === "-h") return emptyArgs("help");
    if (token === "--version" || token === "-v") return emptyArgs("version");
    if (token === "--stdin") {
      args.stdin = true;
      continue;
    }
    if (token === "--no-fallback") {
      args.noFallback = true;
      continue;
    }
    if (token === "--no-cache") {
      args.noCache = true;
      continue;
    }
    if (!token.startsWith("-")) {
      positional.push(token);
      continue;
    }
    const eq = token.indexOf("=");
    const flag = eq < 0 ? token : token.slice(0, eq);
    const inline = eq < 0 ? undefined : token.slice(eq + 1);
    const value = (): string => {
      if (inline !== undefined) return inline;
      const next = argv[++i];
      if (next === undefined || next.startsWith("-")) {
        throw new CliError(2, "INVALID_ARGUMENTS", `Missing value for ${flag}`);
      }
      return next;
    };
    switch (flag) {
      case "-p":
      case "--provider":
        args.provider = splitList(value());
        break;
      case "-n":
      case "--limit": {
        const n = Number(value());
        if (!Number.isInteger(n) || n < 1 || n > 20) {
          throw new CliError(2, "INVALID_ARGUMENTS", "--limit must be an integer between 1 and 20");
        }
        args.limit = n;
        break;
      }
      case "--freshness": {
        const v = value();
        if (!FRESHNESS_VALUES.includes(v as Freshness)) {
          throw new CliError(2, "INVALID_ARGUMENTS", `--freshness must be one of: ${FRESHNESS_VALUES.join(", ")}`);
        }
        args.freshness = v as Freshness;
        break;
      }
      case "--domain":
        args.domain = [...(args.domain ?? []), ...splitList(value())];
        break;
      case "--exclude-domain":
        args.excludeDomain = [...(args.excludeDomain ?? []), ...splitList(value())];
        break;
      case "--format": {
        const v = value();
        if (!FORMAT_VALUES.includes(v as OutputFormat)) {
          throw new CliError(2, "INVALID_ARGUMENTS", `--format must be one of: ${FORMAT_VALUES.join(", ")}`);
        }
        args.format = v as OutputFormat;
        break;
      }
      case "--timeout": {
        const n = Number(value());
        if (!Number.isInteger(n) || n < 1) {
          throw new CliError(2, "INVALID_ARGUMENTS", "--timeout must be a positive integer");
        }
        args.timeoutMs = n;
        break;
      }
      case "--redirects": {
        const v = value();
        if (v !== "same-origin") {
          throw new CliError(2, "INVALID_ARGUMENTS", '--redirects must be "same-origin"');
        }
        args.redirects = v;
        break;
      }
      case "--max-chars": {
        const n = Number(value());
        if (!Number.isInteger(n) || n < 1) {
          throw new CliError(2, "INVALID_ARGUMENTS", "--max-chars must be a positive integer");
        }
        args.maxChars = n;
        break;
      }
      case "--config":
        args.configPath = value();
        break;
      default:
        throw new CliError(2, "INVALID_ARGUMENTS", `Unknown option: ${flag}`);
    }
  }

  if (args.command === "search") {
    args.query = positional.join(" ").trim() || undefined;
    if (args.stdin && args.query) {
      throw new CliError(2, "INVALID_ARGUMENTS", "--stdin cannot be combined with a positional query");
    }
  } else if (args.command === "fetch") {
    if (positional.length !== 1) {
      throw new CliError(2, "INVALID_ARGUMENTS", "fetch requires exactly one URL");
    }
    args.url = positional[0];
  } else if (args.command === "config" || args.command === "cache") {
    if (positional.length !== 1 || !ACTIONS[args.command]?.includes(positional[0] ?? "")) {
      throw new CliError(2, "INVALID_ARGUMENTS", `${args.command} requires one of: ${ACTIONS[args.command]?.join(", ")}`);
    }
    args.action = positional[0];
  } else if (positional.length > 0) {
    throw new CliError(2, "INVALID_ARGUMENTS", `Unexpected argument: ${positional[0]}`);
  }
  return args;
}

function splitList(value: string): string[] {
  return value.split(",").map(item => item.trim()).filter(item => item.length > 0);
}
