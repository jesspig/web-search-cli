import { SearchProviderError } from "../core/types.ts";

export class CliError extends Error {
  readonly exitCode: number;
  readonly code: string;
  constructor(exitCode: number, code: string, message: string) {
    super(message);
    this.name = "CliError";
    this.exitCode = exitCode;
    this.code = code;
  }
}

export function toCliError(err: unknown): CliError {
  if (err instanceof CliError) return err;
  if (err instanceof SearchProviderError) {
    if (err.kind === "aborted") return new CliError(4, "ABORTED", err.message);
    if (err.kind === "timeout") return new CliError(4, "TIMEOUT", err.message);
    return new CliError(3, "PROVIDER_FAILED", err.message);
  }
  const message = err instanceof Error ? err.message : String(err);
  if (message.startsWith("All providers failed:") || message.startsWith("No search provider available")) {
    return new CliError(3, "ALL_PROVIDERS_FAILED", message);
  }
  return new CliError(1, "INTERNAL_ERROR", message);
}
