import { describe, test } from "node:test";
import { expect } from "./expect.ts";
import { formatErrorOutput, formatSearchOutput, type SearchOutput } from "../src/output/format.ts";

const sample: SearchOutput = {
  query: "bun",
  provider: "exa-mcp",
  results: [{ title: "Bun", url: "https://bun.sh", snippet: "Fast runtime", publishedAt: "2026-01-01" }],
  meta: { durationMs: 12, attempted: ["exa-mcp"], fallbacks: [] },
  warnings: [],
};

describe("formatSearchOutput", () => {
  test("json and jsonl produce valid JSON", () => {
    expect(JSON.parse(formatSearchOutput(sample, "json"))).toEqual(sample);
    expect(JSON.parse(formatSearchOutput(sample, "jsonl"))).toEqual(sample);
    expect(formatSearchOutput(sample, "jsonl")).not.toContain("\n");
  });

  test("md and text include title and url", () => {
    expect(formatSearchOutput(sample, "md")).toContain("[Bun](https://bun.sh)");
    expect(formatSearchOutput(sample, "text")).toContain("https://bun.sh");
  });

  test("error output is always JSON", () => {
    expect(JSON.parse(formatErrorOutput({ error: { code: "TIMEOUT", message: "too slow" } }, "json"))).toEqual({
      error: { code: "TIMEOUT", message: "too slow" },
    });
    expect(formatErrorOutput({ error: { code: "TIMEOUT", message: "too slow" } }, "jsonl")).not.toContain("\n");
  });
});
