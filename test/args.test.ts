import { describe, expect, test } from "bun:test";
import { parseArgs } from "../src/cli/args.ts";

describe("parseArgs", () => {
  test("parses search query and options", () => {
    const args = parseArgs([
      "search", "Bun", "TypeScript", "--limit=3", "-p", "exa-mcp,duckduckgo",
      "--freshness", "week", "--domain", "bun.sh,github.com", "--format", "md", "--timeout", "5000",
    ]);
    expect(args.command).toBe("search");
    expect(args.query).toBe("Bun TypeScript");
    expect(args.limit).toBe(3);
    expect(args.provider).toEqual(["exa-mcp", "duckduckgo"]);
    expect(args.freshness).toBe("week");
    expect(args.domain).toEqual(["bun.sh", "github.com"]);
    expect(args.format).toBe("md");
    expect(args.timeoutMs).toBe(5000);
  });

  test("defaults to help with no arguments", () => {
    expect(parseArgs([]).command).toBe("help");
    expect(parseArgs(["--help"]).command).toBe("help");
    expect(parseArgs(["-v"]).command).toBe("version");
    expect(parseArgs(["help"]).command).toBe("help");
    expect(parseArgs(["version"]).command).toBe("version");
  });

  test("rejects invalid values", () => {
    expect(() => parseArgs(["search", "q", "--limit", "0"])).toThrow("--limit");
    expect(() => parseArgs(["search", "q", "--freshness", "hour"])).toThrow("--freshness");
    expect(() => parseArgs(["search", "q", "--format", "xml"])).toThrow("--format");
    expect(() => parseArgs(["search", "q", "--unknown"])).toThrow("Unknown option");
    expect(() => parseArgs(["bogus"])).toThrow("Unknown command");
    expect(() => parseArgs(["search", "q", "--stdin"])).toThrow("--stdin cannot be combined");
  });
});
