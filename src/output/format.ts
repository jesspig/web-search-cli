import type { OutputFormat, SearchResult } from "../core/types.ts";
import type { RouteFallback } from "../core/router.ts";

export interface SearchOutput {
  query: string;
  provider: string;
  results: SearchResult[];
  meta: { durationMs: number; attempted: string[]; fallbacks: RouteFallback[]; cached?: boolean };
  warnings: string[];
}

export interface ErrorOutput {
  error: { code: string; message: string; attempted?: string[] };
}

export function formatSearchOutput(output: SearchOutput, format: OutputFormat): string {
  switch (format) {
    case "json": return JSON.stringify(output, null, 2);
    case "jsonl": return JSON.stringify(output);
    case "md": return formatMarkdown(output);
    case "text": return formatText(output);
  }
}

export function formatErrorOutput(output: ErrorOutput, format: OutputFormat): string {
  return format === "jsonl" ? JSON.stringify(output) : JSON.stringify(output, null, 2);
}

function formatMarkdown(output: SearchOutput): string {
  const lines = [`# ${output.query}`, "", `Provider: ${output.provider}`, ""];
  output.results.forEach((result, index) => {
    lines.push(`${index + 1}. [${result.title}](${result.url})`);
    if (result.snippet) lines.push(`   ${result.snippet}`);
  });
  return lines.join("\n");
}

function formatText(output: SearchOutput): string {
  const lines = [`Query: ${output.query}`, `Provider: ${output.provider}`, ""];
  output.results.forEach((result, index) => {
    lines.push(`${index + 1}. ${result.title}`);
    lines.push(`   ${result.url}`);
    if (result.snippet) lines.push(`   ${result.snippet}`);
  });
  return lines.join("\n");
}
