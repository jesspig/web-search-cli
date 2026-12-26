#!/usr/bin/env node

// src/core/config.ts
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
function resolveConfigPath() {
  const explicit = process.env.WEB_SEARCH_CLI_CONFIG;
  if (explicit)
    return explicit;
  const xdg = process.env.XDG_CONFIG_HOME;
  return xdg ? join(xdg, "web-search-cli", "config.json") : join(homedir(), ".config", "web-search-cli", "config.json");
}
function loadConfig(path = resolveConfigPath(), readText = (p) => readFileSync(p, "utf8")) {
  if (!existsSync(path))
    return {};
  const raw = JSON.parse(readText(path));
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`Invalid config in ${path}: expected a JSON object`);
  }
  return raw;
}

// src/core/types.ts
class SearchProviderError extends Error {
  provider;
  kind;
  constructor(provider, kind, message) {
    super(message);
    this.name = "SearchProviderError";
    this.provider = provider;
    this.kind = kind;
  }
}

// src/cli/error.ts
class CliError extends Error {
  exitCode;
  code;
  constructor(exitCode, code, message) {
    super(message);
    this.name = "CliError";
    this.exitCode = exitCode;
    this.code = code;
  }
}
function toCliError(err) {
  if (err instanceof CliError)
    return err;
  if (err instanceof SearchProviderError) {
    if (err.kind === "aborted")
      return new CliError(4, "ABORTED", err.message);
    if (err.kind === "timeout")
      return new CliError(4, "TIMEOUT", err.message);
    return new CliError(3, "PROVIDER_FAILED", err.message);
  }
  const message = err instanceof Error ? err.message : String(err);
  if (message.startsWith("All providers failed:") || message.startsWith("No search provider available")) {
    return new CliError(3, "ALL_PROVIDERS_FAILED", message);
  }
  return new CliError(1, "INTERNAL_ERROR", message);
}

// src/cli/args.ts
var HELP_TEXT = `web-search-cli - keyless web search for agents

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
var FRESHNESS_VALUES = ["day", "week", "month", "year"];
var FORMAT_VALUES = ["json", "jsonl", "md", "text"];
var ACTIONS = {
  config: ["path", "init"],
  cache: ["stats", "clear"]
};
function emptyArgs(command) {
  return { command, noCache: false, stdin: false, noFallback: false };
}
function parseArgs(argv) {
  if (argv.length === 0)
    return emptyArgs("help");
  const first = argv[0];
  if (first === "help" || first === "-h" || first === "--help")
    return emptyArgs("help");
  if (first === "version" || first === "-v" || first === "--version")
    return emptyArgs("version");
  if (first !== "search" && first !== "fetch" && first !== "providers" && first !== "doctor" && first !== "config" && first !== "cache") {
    throw new CliError(2, "INVALID_ARGUMENTS", `Unknown command: ${first}`);
  }
  const args = emptyArgs(first);
  const positional = [];
  for (let i = 1;i < argv.length; i++) {
    const token = argv[i];
    if (token === undefined)
      continue;
    if (token === "--help" || token === "-h")
      return emptyArgs("help");
    if (token === "--version" || token === "-v")
      return emptyArgs("version");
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
    const value = () => {
      if (inline !== undefined)
        return inline;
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
        if (!FRESHNESS_VALUES.includes(v)) {
          throw new CliError(2, "INVALID_ARGUMENTS", `--freshness must be one of: ${FRESHNESS_VALUES.join(", ")}`);
        }
        args.freshness = v;
        break;
      }
      case "--domain":
        args.domain = [...args.domain ?? [], ...splitList(value())];
        break;
      case "--exclude-domain":
        args.excludeDomain = [...args.excludeDomain ?? [], ...splitList(value())];
        break;
      case "--format": {
        const v = value();
        if (!FORMAT_VALUES.includes(v)) {
          throw new CliError(2, "INVALID_ARGUMENTS", `--format must be one of: ${FORMAT_VALUES.join(", ")}`);
        }
        args.format = v;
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
function splitList(value) {
  return value.split(",").map((item) => item.trim()).filter((item) => item.length > 0);
}

// src/util/domain.ts
function buildDomainFilters(options) {
  return {
    allow: (options.domain ?? []).map(cleanDomain).filter((item) => item.length > 0),
    block: (options.excludeDomain ?? []).map(cleanDomain).filter((item) => item.length > 0)
  };
}
function matchesDomain(url, filters) {
  if (filters.allow.length === 0 && filters.block.length === 0)
    return true;
  let host;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (filters.block.some((domain) => host === domain || host.endsWith(`.${domain}`)))
    return false;
  return filters.allow.length === 0 || filters.allow.some((domain) => host === domain || host.endsWith(`.${domain}`));
}
function appendDomainQuery(query, options) {
  const parts = [query];
  for (const domain of options.domain ?? []) {
    const clean = cleanDomain(domain);
    if (clean)
      parts.push(`site:${clean}`);
  }
  for (const domain of options.excludeDomain ?? []) {
    const clean = cleanDomain(domain);
    if (clean)
      parts.push(`-site:${clean}`);
  }
  return parts.join(" ");
}
function cleanDomain(value) {
  return value.trim().toLowerCase().replace(/^\.+/, "").replace(/\/.*$/, "");
}

// src/util/http.ts
async function requestText(url, init, timeoutMs, provider, signal, fetchImpl = fetch) {
  const controller = new AbortController;
  const timer = setTimeout(() => controller.abort(new Error("timeout")), timeoutMs);
  const onAbort = () => controller.abort(signal?.reason);
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const response = await fetchImpl(url, { ...init, signal: controller.signal });
    return { status: response.status, text: await response.text() };
  } catch (err) {
    if (controller.signal.aborted && controller.signal.reason instanceof Error && controller.signal.reason.message === "timeout") {
      throw new SearchProviderError(provider, "timeout", `${provider} request exceeded ${timeoutMs} ms`);
    }
    if (signal?.aborted) {
      throw new SearchProviderError(provider, "aborted", `${provider} request cancelled`);
    }
    throw new SearchProviderError(provider, "network", err instanceof Error ? err.message : String(err));
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}
async function postJsonRpc(url, payload, headers, timeoutMs, provider, signal, fetchImpl = fetch) {
  const { status, text } = await requestText(url, { method: "POST", headers, body: JSON.stringify(payload) }, timeoutMs, provider, signal, fetchImpl);
  if (status === 429) {
    throw new SearchProviderError(provider, "rate-limited", `HTTP 429 from ${provider}`);
  }
  if (status !== 200) {
    throw new SearchProviderError(provider, "network", `HTTP ${status} from ${provider}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    return parseEventStream(text);
  }
}
function parseEventStream(text) {
  const lines = text.split(`
`).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim());
  for (let i = lines.length - 1;i >= 0; i--) {
    const line = lines[i];
    if (!line || line === "[DONE]")
      continue;
    return JSON.parse(line);
  }
  throw new Error("No JSON-RPC payload in response");
}

// src/util/cooldown.ts
var cooldowns = new Map;
function markCooldown(provider, durationMs, now = Date.now()) {
  cooldowns.set(provider, now + durationMs);
}
function getCooldownRemaining(provider, now = Date.now()) {
  const until = cooldowns.get(provider);
  if (until === undefined)
    return 0;
  if (until <= now) {
    cooldowns.delete(provider);
    return 0;
  }
  return until - now;
}

// src/util/text.ts
var ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  "#39": "'",
  "#x27": "'"
};
function decodeHtmlEntities(text) {
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (match, name) => {
    const named = ENTITIES[name];
    if (named !== undefined)
      return named;
    try {
      if (name.startsWith("#x"))
        return String.fromCodePoint(parseInt(name.slice(2), 16));
      if (name.startsWith("#"))
        return String.fromCodePoint(parseInt(name.slice(1), 10));
    } catch {
      return match;
    }
    return match;
  });
}
function stripTags(html) {
  return decodeHtmlEntities(html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ")).trim();
}
function clampText(value, max) {
  return value.length > max ? `${value.slice(0, max).trimEnd()}…` : value;
}

// src/providers/searxng.ts
var COOLDOWN_MS = 30000;
var MAX_SNIPPET_CHARS = 500;
function createSearXNGProvider(options = {}) {
  const raw = (options.baseUrl ?? process.env.SEARXNG_BASE_URL ?? "").trim();
  const baseUrl = normalizeBaseUrl(raw);
  return {
    name: "searxng",
    keyless: true,
    isAvailable: () => baseUrl !== null,
    async search(query, searchOptions) {
      if (baseUrl === null) {
        throw new SearchProviderError("searxng", "unsupported", "searxngBaseUrl is not configured");
      }
      const url = new URL(`${baseUrl}/search`);
      url.searchParams.set("q", appendDomainQuery(query, searchOptions));
      url.searchParams.set("format", "json");
      const { status, text } = await requestText(url.toString(), { method: "GET", headers: { Accept: "application/json" } }, searchOptions.timeoutMs, "searxng", searchOptions.signal, searchOptions.fetchImpl);
      if (status === 429) {
        markCooldown("searxng", COOLDOWN_MS);
        throw new SearchProviderError("searxng", "rate-limited", "HTTP 429 from searxng");
      }
      if (status !== 200) {
        throw new SearchProviderError("searxng", "network", `HTTP ${status} from searxng`);
      }
      const results = parseJsonResults(text, searchOptions);
      if (results.length === 0) {
        throw new SearchProviderError("searxng", "invalid-response", "SearXNG returned no parseable results");
      }
      return { provider: "searxng", query, results };
    }
  };
}
function parseJsonResults(text, options) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SearchProviderError("searxng", "invalid-response", "SearXNG returned invalid JSON");
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new SearchProviderError("searxng", "invalid-response", "SearXNG expected an object envelope");
  }
  const envelope = raw;
  if (!Array.isArray(envelope.results)) {
    throw new SearchProviderError("searxng", "invalid-response", "SearXNG expected a results array");
  }
  const filters = buildDomainFilters(options);
  return envelope.results.flatMap((item) => {
    if (item === null || typeof item !== "object")
      return [];
    const record = item;
    const url = typeof record.url === "string" ? record.url : "";
    if (!url || !matchesDomain(url, filters))
      return [];
    const snippet = typeof record.content === "string" ? record.content : typeof record.snippet === "string" ? record.snippet : "";
    return [{
      title: typeof record.title === "string" ? record.title : url,
      url,
      snippet: clampText(snippet.replace(/\s+/g, " ").trim(), MAX_SNIPPET_CHARS)
    }];
  }).slice(0, options.limit);
}
function normalizeBaseUrl(value) {
  if (!value)
    return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:")
      return null;
    if (url.username || url.password)
      return null;
    url.pathname = url.pathname.replace(/\/+$/, "");
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

// src/providers/exa-mcp.ts
var DEFAULT_URL = "https://mcp.exa.ai/mcp";
var TOOL_NAME = "web_search_exa";
var SOURCE_HEADER = "pi-web-access";
var MAX_SNIPPET_CHARS2 = 500;
var BODY_HEADER = /\n(?:Text|Highlights):[ \t]*(?:\r?\n)?/;
function createExaMcpProvider(options = {}) {
  const url = options.url ?? DEFAULT_URL;
  return {
    name: "exa-mcp",
    keyless: true,
    isAvailable: () => true,
    async search(query, searchOptions) {
      const payload = {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: TOOL_NAME,
          arguments: { query: buildQuery(query, searchOptions), numResults: searchOptions.limit }
        }
      };
      const headers = {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "x-exa-source": SOURCE_HEADER
      };
      const data = await postJsonRpc(`${url}?tools=${TOOL_NAME}`, payload, headers, searchOptions.timeoutMs, "exa-mcp", searchOptions.signal, searchOptions.fetchImpl);
      if (data.error) {
        throw new SearchProviderError("exa-mcp", "invalid-response", data.error.message ?? "MCP error");
      }
      const text = data.result?.content?.find((block) => block.type === "text")?.text;
      if (!text) {
        throw new SearchProviderError("exa-mcp", "invalid-response", "Missing text content in MCP response");
      }
      const results = parseResults(text, searchOptions.limit);
      if (results.length === 0) {
        throw new SearchProviderError("exa-mcp", "invalid-response", `No parseable results: ${text.slice(0, 160)}`);
      }
      return { provider: "exa-mcp", query, results };
    }
  };
}
function buildQuery(query, options) {
  const parts = [query];
  for (const domain of options.domain ?? [])
    parts.push(`site:${domain}`);
  for (const domain of options.excludeDomain ?? [])
    parts.push(`-site:${domain}`);
  switch (options.freshness) {
    case "day":
      parts.push("past 24 hours");
      break;
    case "week":
      parts.push("past week");
      break;
    case "month":
      parts.push("past month");
      break;
    case "year":
      parts.push("past year");
      break;
  }
  return parts.join(" ");
}
function parseResults(text, limit) {
  const jsonResults = parseJsonResults2(text);
  return (jsonResults ?? parseTextBlocks(text)).slice(0, limit);
}
function parseJsonResults2(text) {
  try {
    const parsed = JSON.parse(text);
    if (!Array.isArray(parsed.results))
      return null;
    return parsed.results.flatMap((item) => {
      if (item === null || typeof item !== "object")
        return [];
      const record = item;
      const url = typeof record.url === "string" ? record.url : "";
      if (!url)
        return [];
      const text = typeof record.text === "string" ? record.text : typeof record.highlights === "string" ? record.highlights : "";
      return [{
        title: typeof record.title === "string" ? record.title : url,
        url,
        snippet: clamp(text.replace(/\s+/g, " ").trim(), MAX_SNIPPET_CHARS2),
        ...isMetadata(record.publishedDate) ? { publishedAt: String(record.publishedDate) } : {},
        ...isMetadata(record.author) ? { author: String(record.author) } : {}
      }];
    });
  } catch {
    return null;
  }
}
function parseTextBlocks(text) {
  return text.split(/(?=^Title: )/m).flatMap((block) => {
    const bodyStart = block.search(BODY_HEADER);
    const header = bodyStart < 0 ? block : block.slice(0, bodyStart);
    const url = header.match(/^URL: (.+)$/m)?.[1]?.trim();
    if (!url)
      return [];
    const title = header.match(/^Title: (.+)$/m)?.[1]?.trim() || url;
    const published = cleanMetadata(header.match(/^Published: (.+)$/m)?.[1]);
    const author = cleanMetadata(header.match(/^Author: (.+)$/m)?.[1]);
    const body = bodyStart < 0 ? "" : block.slice(bodyStart).replace(BODY_HEADER, "").replace(/\n---\s*$/, "").trim();
    return [{
      title,
      url,
      snippet: clamp(body.replace(/\s+/g, " ").trim(), MAX_SNIPPET_CHARS2),
      ...published ? { publishedAt: published } : {},
      ...author ? { author } : {}
    }];
  });
}
function clamp(value, max) {
  return value.length > max ? `${value.slice(0, max).trimEnd()}…` : value;
}
function cleanMetadata(value) {
  const trimmed = value?.trim();
  return trimmed && trimmed.toUpperCase() !== "N/A" ? trimmed : undefined;
}
function isMetadata(value) {
  return typeof value === "string" && cleanMetadata(value) !== undefined;
}

// src/providers/duckduckgo.ts
var SEARCH_URL = "https://html.duckduckgo.com/html/";
var USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
var BOT_CHECK_COOLDOWN_MS = 60000;
var MAX_SNIPPET_CHARS3 = 500;
function createDuckDuckGoProvider() {
  return {
    name: "duckduckgo",
    keyless: true,
    isAvailable: () => true,
    async search(query, options) {
      const filters = buildDomainFilters(options);
      const url = new URL(SEARCH_URL);
      url.searchParams.set("q", appendRecency(query, options));
      const { status, text } = await requestText(url.toString(), { method: "GET", headers: { Accept: "text/html", "User-Agent": USER_AGENT } }, options.timeoutMs, "duckduckgo", options.signal, options.fetchImpl);
      if (status === 429 || status === 202 || /anomaly-modal__box|challenge-form/.test(text)) {
        markCooldown("duckduckgo", BOT_CHECK_COOLDOWN_MS);
        throw new SearchProviderError("duckduckgo", "rate-limited", `DuckDuckGo bot check or rate limit (HTTP ${status})`);
      }
      if (status !== 200) {
        throw new SearchProviderError("duckduckgo", "network", `HTTP ${status} from duckduckgo`);
      }
      const results = parseDuckDuckGoHtml(text, options.limit, filters);
      if (results.length === 0 && !/no-results__message/.test(text)) {
        throw new SearchProviderError("duckduckgo", "invalid-response", "DuckDuckGo returned no parseable results");
      }
      return { provider: "duckduckgo", query, results };
    }
  };
}
function parseDuckDuckGoHtml(html, limit, filters) {
  const cleaned = html.replace(/<div[^>]*class="[^"]*result--ad[^"]*"[^>]*>[\s\S]*?<\/div>/g, "");
  const anchorRE = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const results = [];
  let match;
  while ((match = anchorRE.exec(cleaned)) !== null && results.length < limit) {
    const title = stripTags(match[2] ?? "");
    const url = decodeResultUrl(match[1] ?? "");
    if (!title || !url || !matchesDomain(url, filters))
      continue;
    const rest = cleaned.slice(match.index + match[0].length);
    const nextAnchor = rest.search(/<a[^>]*class="[^"]*result__a[^"]*"/i);
    const window = nextAnchor < 0 ? rest : rest.slice(0, nextAnchor);
    const snippetMatch = /class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/i.exec(window);
    results.push({
      title,
      url,
      snippet: clampText(snippetMatch ? stripTags(snippetMatch[1] ?? "") : "", MAX_SNIPPET_CHARS3)
    });
  }
  return results;
}
function decodeResultUrl(href) {
  try {
    const link = new URL(href, SEARCH_URL);
    const destination = link.searchParams.get("uddg") ?? link.href;
    const parsed = new URL(destination);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.href : null;
  } catch {
    return null;
  }
}
function appendRecency(query, options) {
  const parts = [query];
  for (const domain of options.domain ?? [])
    parts.push(`site:${domain.trim()}`);
  for (const domain of options.excludeDomain ?? [])
    parts.push(`-site:${domain.trim()}`);
  if (options.freshness === "day")
    parts.push("past 24 hours");
  if (options.freshness === "week")
    parts.push("past week");
  return parts.join(" ");
}

// src/providers/keenable.ts
var PUBLIC_URL = "https://api.keenable.ai/v1/search/public";
var CLIENT_TITLE = "pi-web-access";
var COOLDOWN_MS2 = 30000;
var MAX_SNIPPET_CHARS4 = 500;
function createKeenableProvider(options = {}) {
  const url = options.url ?? PUBLIC_URL;
  return {
    name: "keenable",
    keyless: true,
    isAvailable: () => true,
    async search(query, searchOptions) {
      const body = {
        query: appendDomainQuery(query, searchOptions),
        max_results: searchOptions.limit,
        snippet_max_length: MAX_SNIPPET_CHARS4,
        ...searchOptions.freshness ? { published_after: recencyDate(searchOptions.freshness) } : {}
      };
      const { status, text } = await requestText(url, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-Keenable-Title": CLIENT_TITLE
        },
        body: JSON.stringify(body)
      }, searchOptions.timeoutMs, "keenable", searchOptions.signal, searchOptions.fetchImpl);
      if (status === 429) {
        markCooldown("keenable", COOLDOWN_MS2);
        throw new SearchProviderError("keenable", "rate-limited", "HTTP 429 from keenable");
      }
      if (status !== 200) {
        throw new SearchProviderError("keenable", "network", `HTTP ${status} from keenable`);
      }
      const results = parseJsonResults3(text, searchOptions);
      if (results.length === 0) {
        throw new SearchProviderError("keenable", "invalid-response", "Keenable returned no parseable results");
      }
      return { provider: "keenable", query, results };
    }
  };
}
function parseJsonResults3(text, options) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SearchProviderError("keenable", "invalid-response", "Keenable returned invalid JSON");
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new SearchProviderError("keenable", "invalid-response", "Keenable expected an object envelope");
  }
  const envelope = raw;
  if (!Array.isArray(envelope.results)) {
    throw new SearchProviderError("keenable", "invalid-response", "Keenable expected a results array");
  }
  const filters = buildDomainFilters(options);
  return envelope.results.flatMap((item) => {
    if (item === null || typeof item !== "object")
      return [];
    const record = item;
    const url = typeof record.url === "string" ? record.url : "";
    if (!url || !matchesDomain(url, filters))
      return [];
    const snippet = typeof record.snippet === "string" ? record.snippet : typeof record.description === "string" ? record.description : "";
    return [{
      title: typeof record.title === "string" ? record.title : url,
      url,
      snippet: clampText(snippet.replace(/\s+/g, " ").trim(), MAX_SNIPPET_CHARS4)
    }];
  }).slice(0, options.limit);
}
function recencyDate(freshness) {
  const days = freshness === "day" ? 1 : freshness === "week" ? 7 : freshness === "month" ? 30 : 365;
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}

// src/providers/degoog.ts
var DEFAULT_URL2 = "https://degoog.org";
var COOLDOWN_MS3 = 30000;
var MAX_SNIPPET_CHARS5 = 500;
function createDegoogProvider(options = {}) {
  const configured = options.baseUrl ?? process.env.DEGOOG_URL ?? DEFAULT_URL2;
  const baseUrl = normalizeBaseUrl2(configured);
  return {
    name: "degoog",
    keyless: true,
    isAvailable: () => baseUrl !== null,
    async search(query, searchOptions) {
      if (baseUrl === null) {
        throw new SearchProviderError("degoog", "unsupported", "degoog base URL is disabled");
      }
      const body = {
        query: appendDomainQuery(query, searchOptions),
        type: "web",
        page: 1,
        ...searchOptions.freshness ? { time: searchOptions.freshness } : {}
      };
      const { status, text } = await requestText(`${baseUrl}/api/search`, { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify(body) }, searchOptions.timeoutMs, "degoog", searchOptions.signal, searchOptions.fetchImpl);
      if (status === 401) {
        throw new SearchProviderError("degoog", "unsupported", "degoog instance requires an API key; configure degoogBaseUrl to a public instance");
      }
      if (status === 429) {
        markCooldown("degoog", COOLDOWN_MS3);
        throw new SearchProviderError("degoog", "rate-limited", "HTTP 429 from degoog");
      }
      if (status !== 200) {
        throw new SearchProviderError("degoog", "network", `HTTP ${status} from degoog`);
      }
      const results = parseJsonResults4(text, searchOptions);
      if (results.length === 0) {
        throw new SearchProviderError("degoog", "invalid-response", "degoog returned no parseable results");
      }
      return { provider: "degoog", query, results };
    }
  };
}
function parseJsonResults4(text, options) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SearchProviderError("degoog", "invalid-response", "degoog returned invalid JSON");
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new SearchProviderError("degoog", "invalid-response", "degoog expected an object envelope");
  }
  const envelope = raw;
  if (!Array.isArray(envelope.results)) {
    throw new SearchProviderError("degoog", "invalid-response", "degoog expected a results array");
  }
  const filters = buildDomainFilters(options);
  return envelope.results.flatMap((item) => {
    if (item === null || typeof item !== "object")
      return [];
    const record = item;
    const url = typeof record.url === "string" ? record.url : "";
    if (!url || !matchesDomain(url, filters))
      return [];
    const snippet = typeof record.snippet === "string" ? record.snippet : typeof record.content === "string" ? record.content : "";
    return [{
      title: typeof record.title === "string" ? record.title : url,
      url,
      snippet: clampText(snippet.replace(/\s+/g, " ").trim(), MAX_SNIPPET_CHARS5)
    }];
  }).slice(0, options.limit);
}
function normalizeBaseUrl2(value) {
  const trimmed = value.trim();
  if (!trimmed)
    return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "http:" && url.protocol !== "https:")
      return null;
    if (url.username || url.password)
      return null;
    url.pathname = url.pathname.replace(/\/+$/, "");
    url.search = "";
    url.hash = "";
    return url.toString().replace(/\/+$/, "");
  } catch {
    return null;
  }
}

// src/core/registry.ts
function buildProviders(config) {
  return [
    createSearXNGProvider({ baseUrl: config.searxngBaseUrl }),
    createExaMcpProvider({ url: config.exaMcpUrl || undefined }),
    createDuckDuckGoProvider(),
    createKeenableProvider({ url: config.keenableUrl || undefined }),
    createDegoogProvider({ baseUrl: config.degoogBaseUrl })
  ];
}

// src/core/router.ts
var RATE_LIMIT_COOLDOWN_MS = 30000;
async function routeSearch(query, providers, options, requested, maxCandidates) {
  const candidates = selectProviders(providers, requested).slice(0, maxCandidates);
  if (candidates.length === 0) {
    throw new Error("No search provider available");
  }
  const attempted = [];
  const fallbacks = [];
  for (const provider of candidates) {
    attempted.push(provider.name);
    try {
      const response = await provider.search(query, options);
      return { response, attempted, fallbacks };
    } catch (err) {
      if (err instanceof SearchProviderError && err.kind === "aborted")
        throw err;
      const reason = err instanceof Error ? err.message : String(err);
      fallbacks.push({ provider: provider.name, error: reason });
      if (err instanceof SearchProviderError && err.kind === "rate-limited") {
        markCooldown(provider.name, RATE_LIMIT_COOLDOWN_MS);
      }
    }
  }
  throw new Error(`All providers failed:
${fallbacks.map((item) => `${item.provider}: ${item.error}`).join(`
`)}`);
}
function selectProviders(providers, requested) {
  if (!requested || requested.length === 0) {
    return providers.filter((provider) => provider.isAvailable() && getCooldownRemaining(provider.name) === 0);
  }
  const byName = new Map(providers.map((provider) => [provider.name, provider]));
  return requested.map((name) => {
    const provider = byName.get(name);
    if (!provider) {
      throw new Error(`Unknown provider: ${name}. Available: ${providers.map((p) => p.name).join(", ")}`);
    }
    if (!provider.isAvailable()) {
      throw new Error(`Provider unavailable: ${name}`);
    }
    return provider;
  });
}

// src/output/format.ts
function formatSearchOutput(output, format) {
  switch (format) {
    case "json":
      return JSON.stringify(output, null, 2);
    case "jsonl":
      return JSON.stringify(output);
    case "md":
      return formatMarkdown(output);
    case "text":
      return formatText(output);
  }
}
function formatErrorOutput(output, format) {
  return format === "jsonl" ? JSON.stringify(output) : JSON.stringify(output, null, 2);
}
function formatMarkdown(output) {
  const lines = [`# ${output.query}`, "", `Provider: ${output.provider}`, ""];
  output.results.forEach((result, index) => {
    lines.push(`${index + 1}. [${result.title}](${result.url})`);
    if (result.snippet)
      lines.push(`   ${result.snippet}`);
  });
  return lines.join(`
`);
}
function formatText(output) {
  const lines = [`Query: ${output.query}`, `Provider: ${output.provider}`, ""];
  output.results.forEach((result, index) => {
    lines.push(`${index + 1}. ${result.title}`);
    lines.push(`   ${result.url}`);
    if (result.snippet)
      lines.push(`   ${result.snippet}`);
  });
  return lines.join(`
`);
}

// src/util/cache.ts
import { createHash } from "node:crypto";
import { chmodSync, existsSync as existsSync2, mkdirSync, readFileSync as readFileSync2, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir as homedir2 } from "node:os";
import { join as join2 } from "node:path";
var DEFAULT_CACHE_TTL_MS = 600000;
var KEY_PATTERN = /^[a-f0-9]{32}\.json$/;
function resolveCacheDir() {
  return process.env.WEB_SEARCH_CLI_CACHE_DIR || join2(homedir2(), ".cache", "web-search-cli");
}
function cacheKey(kind, payload) {
  return createHash("sha256").update(`${kind}:${JSON.stringify(payload)}`).digest("hex").slice(0, 32);
}
function readCache(key, dir = resolveCacheDir(), now = Date.now(), ttlMs = DEFAULT_CACHE_TTL_MS) {
  const path = join2(dir, `${key}.json`);
  if (!existsSync2(path))
    return null;
  try {
    const entry = JSON.parse(readFileSync2(path, "utf8"));
    if (typeof entry.createdAt !== "number" || now - entry.createdAt > ttlMs) {
      rmSync(path, { force: true });
      return null;
    }
    return entry.data;
  } catch {
    rmSync(path, { force: true });
    return null;
  }
}
function writeCache(key, data, dir = resolveCacheDir(), now = Date.now()) {
  mkdirSync(dir, { recursive: true });
  if (process.platform !== "win32")
    chmodSync(dir, 448);
  const path = join2(dir, `${key}.json`);
  writeFileSync(path, JSON.stringify({ createdAt: now, data }), "utf8");
  if (process.platform !== "win32")
    chmodSync(path, 384);
}
function cacheStats(dir = resolveCacheDir(), now = Date.now(), ttlMs = DEFAULT_CACHE_TTL_MS) {
  const stats = { dir, entries: 0, bytes: 0, ttlMs };
  if (!existsSync2(dir))
    return stats;
  for (const name of readdirSync(dir)) {
    if (!KEY_PATTERN.test(name))
      continue;
    const path = join2(dir, name);
    try {
      const entry = JSON.parse(readFileSync2(path, "utf8"));
      if (typeof entry.createdAt !== "number" || now - entry.createdAt > ttlMs) {
        rmSync(path, { force: true });
        continue;
      }
      stats.entries++;
      stats.bytes += statSync(path).size;
    } catch {
      rmSync(path, { force: true });
    }
  }
  return stats;
}
function clearCache(dir = resolveCacheDir()) {
  if (!existsSync2(dir))
    return 0;
  let removed = 0;
  for (const name of readdirSync(dir)) {
    if (!KEY_PATTERN.test(name))
      continue;
    rmSync(join2(dir, name), { force: true });
    removed++;
  }
  return removed;
}

// src/commands/search.ts
async function runSearch(args, config, deps) {
  const limit = args.limit ?? config.limit ?? 5;
  const timeoutMs = args.timeoutMs ?? config.timeoutMs ?? 20000;
  const format = args.format ?? "json";
  const requested = args.provider ?? (config.provider ? splitProviders(config.provider) : undefined);
  const queries = args.stdin ? deps.readStdin().then((text) => text.split(/\r?\n/).map((q) => q.trim()).filter((q) => q.length > 0)) : Promise.resolve(args.query ? [args.query] : []);
  const queryList = await queries;
  if (queryList.length === 0) {
    throw new Error("Missing query. Usage: web-search-cli search <query>");
  }
  const lines = [];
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
      noFallback: args.noFallback
    });
    let output = args.noCache ? null : readCache(key, deps.cacheDir, started);
    if (output) {
      output = { ...output, meta: { ...output.meta, durationMs: 0, cached: true } };
    } else {
      const { response, attempted, fallbacks } = await routeSearch(query, deps.providers, {
        limit,
        timeoutMs,
        freshness: args.freshness,
        domain: args.domain,
        excludeDomain: args.excludeDomain
      }, requested, args.noFallback ? 1 : undefined);
      output = {
        query: response.query,
        provider: response.provider,
        results: response.results,
        meta: { durationMs: deps.now() - started, attempted, fallbacks, cached: false },
        warnings: fallbacks.map((item) => `${item.provider} failed: ${item.error.split(`
`)[0]}`)
      };
      if (!args.noCache)
        writeCache(key, output, deps.cacheDir, deps.now());
    }
    lines.push(formatSearchOutput(output, args.stdin ? "jsonl" : format));
  }
  return lines.join(`
`);
}
function splitProviders(value) {
  return value.split(",").map((item) => item.trim()).filter((item) => item.length > 0);
}

// src/util/html-to-markdown.ts
function htmlToMarkdown(html, maxChars = 1e5) {
  const title = stripTags(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  let body = html.replace(/<(script|style|noscript|svg|nav|footer|header|iframe)[^>]*>[\s\S]*?<\/\1>/gi, "").replace(/<!--[\s\S]*?-->/g, "");
  const main = /<(main|article)[^>]*>([\s\S]*?)<\/\1>/i.exec(body);
  if (main?.[2]) {
    body = main[2];
  } else {
    const bodyMatch = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(body);
    if (bodyMatch?.[1])
      body = bodyMatch[1];
  }
  let markdown = body.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, level, inner) => `

${"#".repeat(Number(level))} ${inlineToMarkdown(inner)}

`).replace(/<(?:p|div|section|tr)[^>]*>([\s\S]*?)<\/(?:p|div|section|tr)>/gi, (_m, inner) => `

${inlineToMarkdown(inner)}

`).replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_m, inner) => `
- ${inlineToMarkdown(inner)}`).replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner) => `

> ${inlineToMarkdown(inner)}

`).replace(/<pre[^>]*><code[^>]*>([\s\S]*?)<\/code><\/pre>/gi, (_m, inner) => `

\`\`\`
${stripTags(inner)}
\`\`\`

`).replace(/<hr[^>]*>/gi, `

---

`).replace(/<br\s*\/?>/gi, `
`).replace(/<\/(?:p|div|section|ul|ol|h[1-6]|blockquote|tr)>/gi, `

`).replace(/<[^>]+>/g, "");
  markdown = decodeHtmlEntities(markdown).replace(/[ \t]+\n/g, `
`).replace(/\n{3,}/g, `

`).trim();
  return { title, markdown: clampText(markdown, maxChars) };
}
function inlineToMarkdown(html) {
  return html.replace(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href, text) => {
    const target = decodeHtmlEntities(href.trim());
    const label = stripTags(text);
    if (/^(?:javascript|data):/i.test(target))
      return label;
    return label ? `[${label}](${target})` : target;
  }).replace(/<img[^>]*src="([^"]+)"[^>]*alt="([^"]*)"[^>]*>/gi, (_m, src, alt) => {
    const target = decodeHtmlEntities(src.trim());
    return /^data:/i.test(target) ? "" : `![${stripTags(alt)}](${target})`;
  }).replace(/<(?:strong|b)[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, "**$1**").replace(/<(?:em|i)[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, "*$1*").replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, "`$1`").replace(/<[^>]+>/g, "");
}

// src/util/ssrf.ts
import { lookup } from "node:dns/promises";

class UnsafeUrlError extends Error {
  constructor(message) {
    super(message);
    this.name = "UnsafeUrlError";
  }
}
async function validateRemoteUrl(raw, checkDns = true) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeUrlError(`Invalid URL: ${raw}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new UnsafeUrlError(`Unsupported protocol: ${url.protocol}`);
  }
  if (url.username || url.password) {
    throw new UnsafeUrlError("Credentials in URL are not allowed");
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
    throw new UnsafeUrlError(`Blocked internal hostname: ${host}`);
  }
  if (isPrivateIp(host)) {
    throw new UnsafeUrlError(`Blocked internal address: ${host}`);
  }
  if (checkDns && !isIpLiteral(host)) {
    const addresses = await lookup(host, { all: true });
    for (const address of addresses) {
      if (isPrivateIp(address.address)) {
        throw new UnsafeUrlError(`Blocked internal address resolved for ${host}: ${address.address}`);
      }
    }
  }
  return url;
}
function isPrivateIp(ip) {
  const lower = ip.toLowerCase();
  if (lower.includes(":")) {
    if (lower.startsWith("::ffff:"))
      return isPrivateIpv4(lower.slice(7));
    return lower === "::1" || lower === "::" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80:");
  }
  return isPrivateIpv4(lower);
}
function isIpLiteral(host) {
  return /^\d+\.\d+\.\d+\.\d+$/.test(host) || host.includes(":");
}
function isPrivateIpv4(ip) {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255))
    return false;
  const [a, b] = parts;
  return a === 0 || a === 10 || a === 127 || a >= 224 || a === 169 && b === 254 || a === 172 && b >= 16 && b <= 31 || a === 192 && b === 168 || a === 100 && b >= 64 && b <= 127;
}

// src/commands/fetch.ts
var MAX_REDIRECTS = 5;
var MAX_BYTES = 2 * 1024 * 1024;
var DEFAULT_MAX_CHARS = 1e5;
var REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
var USER_AGENT2 = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
async function runFetch(args, config, deps) {
  if (!args.url) {
    throw new CliError(2, "INVALID_ARGUMENTS", "Missing URL. Usage: web-search-cli fetch <url>");
  }
  const format = args.format ?? "json";
  const timeoutMs = args.timeoutMs ?? config.timeoutMs ?? 20000;
  const maxChars = args.maxChars ?? DEFAULT_MAX_CHARS;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const started = deps.now();
  const key = cacheKey("fetch", { url: args.url, maxChars, redirects: args.redirects });
  try {
    if (!args.noCache) {
      const cached = readCache(key, deps.cacheDir, started);
      if (cached) {
        return formatFetchOutput({ ...cached, meta: { ...cached.meta, durationMs: 0, cached: true } }, format);
      }
    }
    let current = await validateRemoteUrl(args.url, deps.checkDns ?? true);
    for (let hop = 0;hop <= MAX_REDIRECTS; hop++) {
      const response = await fetchImpl(current.href, {
        method: "GET",
        redirect: "manual",
        headers: {
          Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
          "User-Agent": USER_AGENT2
        },
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (REDIRECT_STATUSES.has(response.status)) {
        const location = response.headers.get("location");
        if (!location)
          throw new Error(`Redirect ${response.status} without Location header`);
        let next;
        try {
          next = await validateRemoteUrl(new URL(location, current).href, deps.checkDns ?? true);
        } catch (err) {
          if (err instanceof UnsafeUrlError)
            throw new CliError(3, "FETCH_FAILED", err.message);
          throw err;
        }
        if (args.redirects === "same-origin" && next.origin !== current.origin) {
          throw new Error("Cross-origin redirect refused by --redirects same-origin");
        }
        current = next;
        continue;
      }
      if (response.status !== 200) {
        throw new Error(`HTTP ${response.status} fetching ${current.href}`);
      }
      const contentType = response.headers.get("content-type") ?? "";
      if (!/^(?:text\/|application\/(?:json|xml|xhtml\+xml)|.*\+xml)/i.test(contentType)) {
        throw new Error(`Unsupported content type: ${contentType || "unknown"}`);
      }
      const declared = Number(response.headers.get("content-length"));
      if (Number.isFinite(declared) && declared > MAX_BYTES) {
        throw new Error(`Response too large: ${declared} bytes exceeds ${MAX_BYTES}`);
      }
      const raw = clampText(await response.text(), MAX_BYTES);
      const document = /html/i.test(contentType) ? htmlToMarkdown(raw, maxChars) : { title: "", markdown: clampText(raw, maxChars) };
      const output = {
        url: args.url,
        finalUrl: current.href,
        title: document.title,
        contentType,
        content: document.markdown,
        meta: { durationMs: deps.now() - started, status: response.status, chars: document.markdown.length, cached: false }
      };
      if (!args.noCache)
        writeCache(key, output, deps.cacheDir, deps.now());
      return formatFetchOutput(output, format);
    }
    throw new Error(`Too many redirects (max ${MAX_REDIRECTS})`);
  } catch (err) {
    if (err instanceof CliError)
      throw err;
    if (err instanceof UnsafeUrlError)
      throw new CliError(2, "INVALID_ARGUMENTS", err.message);
    throw new CliError(3, "FETCH_FAILED", err instanceof Error ? err.message : String(err));
  }
}
function formatFetchOutput(output, format) {
  if (format === "json" || format === "jsonl" || format === undefined) {
    return format === "jsonl" ? JSON.stringify(output) : JSON.stringify(output, null, 2);
  }
  const heading = output.title ? `# ${output.title}

` : "";
  return `${heading}${output.content}`;
}

// src/commands/providers.ts
function runProviders(providers, format, now = Date.now()) {
  const list = providers.map((provider) => ({
    name: provider.name,
    keyless: provider.keyless,
    available: provider.isAvailable(),
    cooldownMs: getCooldownRemaining(provider.name, now)
  }));
  if (format === "md" || format === "text") {
    return list.map((item) => `${item.name}	keyless=${item.keyless}	available=${item.available}	cooldownMs=${item.cooldownMs}`).join(`
`);
  }
  return format === "jsonl" ? JSON.stringify(list) : JSON.stringify({ providers: list }, null, 2);
}

// src/commands/doctor.ts
async function runDoctor(providers, format, timeoutMs, now) {
  const active = selectProviders(providers);
  const checks = [];
  for (const provider of active) {
    const started = now();
    try {
      const response = await provider.search("test", { limit: 1, timeoutMs });
      checks.push({ provider: provider.name, ok: true, durationMs: now() - started, results: response.results.length, error: null });
    } catch (err) {
      checks.push({
        provider: provider.name,
        ok: false,
        durationMs: now() - started,
        results: 0,
        error: err instanceof Error ? err.message : String(err)
      });
    }
  }
  const ok = checks.length > 0 && checks.every((check) => check.ok);
  const text = format === "md" || format === "text" ? checks.map((c) => `${c.provider}	${c.ok ? "ok" : "fail"}	${c.durationMs}ms	${c.error ?? ""}`).join(`
`) : format === "jsonl" ? checks.map((c) => JSON.stringify(c)).join(`
`) : JSON.stringify({ ok, checks }, null, 2);
  return { text, ok };
}

// src/commands/config-cmd.ts
import { existsSync as existsSync3, mkdirSync as mkdirSync2, writeFileSync as writeFileSync2 } from "node:fs";
import { dirname } from "node:path";
var SAMPLE_CONFIG = `{
  "provider": "exa-mcp,duckduckgo,keenable,degoog",
  "limit": 5,
  "timeoutMs": 20000,
  "searxngBaseUrl": ""
}
`;
function runConfig(action, configPath, format) {
  switch (action) {
    case "path":
      return format === "json" || format === "jsonl" ? JSON.stringify({ path: configPath }, null, format === "json" ? 2 : 0) : configPath;
    case "init": {
      if (existsSync3(configPath)) {
        throw new CliError(2, "CONFIG_EXISTS", `Config already exists: ${configPath}`);
      }
      mkdirSync2(dirname(configPath), { recursive: true });
      writeFileSync2(configPath, SAMPLE_CONFIG, "utf8");
      return format === "json" || format === "jsonl" ? JSON.stringify({ path: configPath, created: true }, null, format === "json" ? 2 : 0) : `Created ${configPath}`;
    }
    default:
      throw new CliError(2, "INVALID_ARGUMENTS", `Unknown config action: ${action}. Use path or init.`);
  }
}

// src/commands/cache-cmd.ts
function runCache(action, format, dir = resolveCacheDir()) {
  switch (action) {
    case "stats": {
      const stats = cacheStats(dir);
      return format === "md" || format === "text" ? `dir=${stats.dir}	entries=${stats.entries}	bytes=${stats.bytes}	ttlMs=${stats.ttlMs}` : format === "jsonl" ? JSON.stringify(stats) : JSON.stringify(stats, null, 2);
    }
    case "clear": {
      const removed = clearCache(dir);
      return format === "md" || format === "text" ? `Removed ${removed} entries` : format === "jsonl" ? JSON.stringify({ removed }) : JSON.stringify({ removed }, null, 2);
    }
    default:
      throw new CliError(2, "INVALID_ARGUMENTS", `Unknown cache action: ${action}. Use stats or clear.`);
  }
}

// index.ts
async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}
async function main() {
  let format = "json";
  try {
    const args = parseArgs(process.argv.slice(2));
    format = args.format ?? "json";
    if (args.command === "help") {
      process.stdout.write(HELP_TEXT);
      return;
    }
    if (args.command === "version") {
      process.stdout.write(`web-search-cli 0.1.0
`);
      return;
    }
    if (args.command === "config") {
      process.stdout.write(`${runConfig(args.action ?? "path", args.configPath ?? resolveConfigPath(), format)}
`);
      return;
    }
    if (args.command === "cache") {
      process.stdout.write(`${runCache(args.action ?? "stats", format)}
`);
      return;
    }
    const config = loadConfig(args.configPath ?? resolveConfigPath());
    const providers = buildProviders(config);
    switch (args.command) {
      case "providers":
        process.stdout.write(`${runProviders(providers, format)}
`);
        return;
      case "doctor": {
        const result = await runDoctor(providers, format, args.timeoutMs ?? config.timeoutMs ?? 1e4, () => Date.now());
        process.stdout.write(`${result.text}
`);
        if (!result.ok)
          process.exitCode = 3;
        return;
      }
      case "fetch": {
        const text = await runFetch(args, config, { now: () => Date.now(), cacheDir: resolveCacheDir() });
        process.stdout.write(`${text}
`);
        return;
      }
      case "search": {
        const text = await runSearch(args, config, {
          providers,
          readStdin,
          now: () => Date.now(),
          cacheDir: resolveCacheDir()
        });
        process.stdout.write(`${text}
`);
        return;
      }
      default:
        return;
    }
  } catch (err) {
    const cliError = toCliError(err);
    process.stderr.write(`${cliError.message}
`);
    process.stdout.write(`${formatErrorOutput({ error: { code: cliError.code, message: cliError.message } }, format)}
`);
    process.exitCode = cliError.exitCode;
  }
}
await main();
