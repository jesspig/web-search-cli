import type { OutputFormat, SearchProvider } from "../core/types.ts";
import { selectProviders } from "../core/router.ts";

export interface DoctorCheck {
  provider: string;
  ok: boolean;
  durationMs: number;
  results: number;
  error: string | null;
}

export interface DoctorResult {
  text: string;
  ok: boolean;
}

export async function runDoctor(
  providers: readonly SearchProvider[],
  format: OutputFormat,
  timeoutMs: number,
  now: () => number,
): Promise<DoctorResult> {
  const active = selectProviders(providers);
  const checks: DoctorCheck[] = [];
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
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  const ok = checks.length > 0 && checks.every(check => check.ok);
  const text = format === "md" || format === "text"
    ? checks.map(c => `${c.provider}\t${c.ok ? "ok" : "fail"}\t${c.durationMs}ms\t${c.error ?? ""}`).join("\n")
    : format === "jsonl" ? checks.map(c => JSON.stringify(c)).join("\n")
      : JSON.stringify({ ok, checks }, null, 2);
  return { text, ok };
}
