import type { CliConfig } from "../core/config.ts";
import { CliError } from "../cli/error.ts";
import type { ParsedArgs } from "../cli/args.ts";
import { htmlToMarkdown } from "../util/html-to-markdown.ts";
import { UnsafeUrlError, validateRemoteUrl } from "../util/ssrf.ts";
import { clampText } from "../util/text.ts";
import { cacheKey, readCache, writeCache } from "../util/cache.ts";

const MAX_REDIRECTS = 5;
const MAX_BYTES = 2 * 1024 * 1024;
const DEFAULT_MAX_CHARS = 100_000;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export interface FetchOutput {
  url: string;
  finalUrl: string;
  title: string;
  contentType: string;
  content: string;
  meta: { durationMs: number; status: number; chars: number; cached?: boolean };
}

export interface FetchDeps {
  fetchImpl?: typeof fetch;
  now: () => number;
  checkDns?: boolean;
  cacheDir?: string;
}

export async function runFetch(args: ParsedArgs, config: CliConfig, deps: FetchDeps): Promise<string> {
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
      const cached = readCache<FetchOutput>(key, deps.cacheDir, started);
      if (cached) {
        return formatFetchOutput({ ...cached, meta: { ...cached.meta, durationMs: 0, cached: true } }, format);
      }
    }
    let current = await validateRemoteUrl(args.url, deps.checkDns ?? true);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const response = await fetchImpl(current.href, {
        method: "GET",
        redirect: "manual",
        headers: {
          Accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
          "User-Agent": USER_AGENT,
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (REDIRECT_STATUSES.has(response.status)) {
        const location = response.headers.get("location");
        if (!location) throw new Error(`Redirect ${response.status} without Location header`);
        let next: URL;
        try {
          next = await validateRemoteUrl(new URL(location, current).href, deps.checkDns ?? true);
        } catch (err) {
          if (err instanceof UnsafeUrlError) throw new CliError(3, "FETCH_FAILED", err.message);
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
      const output: FetchOutput = {
        url: args.url,
        finalUrl: current.href,
        title: document.title,
        contentType,
        content: document.markdown,
        meta: { durationMs: deps.now() - started, status: response.status, chars: document.markdown.length, cached: false },
      };
      if (!args.noCache) writeCache(key, output, deps.cacheDir, deps.now());
      return formatFetchOutput(output, format);
    }
    throw new Error(`Too many redirects (max ${MAX_REDIRECTS})`);
  } catch (err) {
    if (err instanceof CliError) throw err;
    if (err instanceof UnsafeUrlError) throw new CliError(2, "INVALID_ARGUMENTS", err.message);
    throw new CliError(3, "FETCH_FAILED", err instanceof Error ? err.message : String(err));
  }
}

function formatFetchOutput(output: FetchOutput, format: ParsedArgs["format"]): string {
  if (format === "json" || format === "jsonl" || format === undefined) {
    return format === "jsonl" ? JSON.stringify(output) : JSON.stringify(output, null, 2);
  }
  const heading = output.title ? `# ${output.title}\n\n` : "";
  return `${heading}${output.content}`;
}
