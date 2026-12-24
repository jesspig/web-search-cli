import { SearchProviderError } from "../core/types.ts";

export interface JsonRpcResponse {
  result?: { content?: Array<{ type: string; text?: string }>; isError?: boolean };
  error?: { message?: string };
}

export async function requestText(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  provider: string,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<{ status: number; text: string }> {
  const controller = new AbortController();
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

export async function postJsonRpc(
  url: string,
  payload: unknown,
  headers: Record<string, string>,
  timeoutMs: number,
  provider: string,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<JsonRpcResponse> {
  const { status, text } = await requestText(
    url,
    { method: "POST", headers, body: JSON.stringify(payload) },
    timeoutMs,
    provider,
    signal,
    fetchImpl,
  );
  if (status === 429) {
    throw new SearchProviderError(provider, "rate-limited", `HTTP 429 from ${provider}`);
  }
  if (status !== 200) {
    throw new SearchProviderError(provider, "network", `HTTP ${status} from ${provider}`);
  }
  try {
    return JSON.parse(text) as JsonRpcResponse;
  } catch {
    return parseEventStream(text) as JsonRpcResponse;
  }
}

function parseEventStream(text: string): unknown {
  const lines = text.split("\n").filter(line => line.startsWith("data:")).map(line => line.slice(5).trim());
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line || line === "[DONE]") continue;
    return JSON.parse(line);
  }
  throw new Error("No JSON-RPC payload in response");
}
