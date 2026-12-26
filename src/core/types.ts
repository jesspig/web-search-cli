export type Freshness = "day" | "week" | "month" | "year";
export type OutputFormat = "json" | "jsonl" | "md" | "text";

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  publishedAt?: string;
  author?: string;
}

export interface SearchResponse {
  provider: string;
  query: string;
  results: SearchResult[];
}

export interface SearchOptions {
  limit: number;
  freshness?: Freshness;
  domain?: string[];
  excludeDomain?: string[];
  timeoutMs: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

export interface SearchProvider {
  readonly name: string;
  readonly keyless: boolean;
  isAvailable(): boolean;
  search(query: string, options: SearchOptions): Promise<SearchResponse>;
}

export type ErrorKind =
  | "rate-limited"
  | "network"
  | "invalid-response"
  | "timeout"
  | "aborted"
  | "unsupported";

export class SearchProviderError extends Error {
  readonly provider: string;
  readonly kind: ErrorKind;
  constructor(provider: string, kind: ErrorKind, message: string) {
    super(message);
    this.name = "SearchProviderError";
    this.provider = provider;
    this.kind = kind;
  }
}
