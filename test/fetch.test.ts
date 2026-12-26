import { describe, test } from "node:test";
import { expect } from "./expect.ts";
import { runFetch } from "../src/commands/fetch.ts";
import { parseArgs } from "../src/cli/args.ts";
import { CliError } from "../src/cli/error.ts";

const config = {};
const deps = { now: () => 1000, checkDns: false };

describe("fetch command", () => {
  test("fetches HTML and converts to markdown JSON", async () => {
    const fetchImpl = (async () => new Response("<html><head><title>Docs</title></head><body><h1>Hello</h1><p>World</p></body></html>", {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    })) as unknown as typeof fetch;
    const args = parseArgs(["fetch", "https://bun.sh/docs"]);
    const output = JSON.parse(await runFetch(args, config, { ...deps, fetchImpl }));
    expect(output.title).toBe("Docs");
    expect(output.content).toContain("# Hello");
    expect(output.finalUrl).toBe("https://bun.sh/docs");
    expect(output.meta.status).toBe(200);
  });

  test("refuses cross-origin redirect with same-origin policy", async () => {
    const fetchImpl = (async () => new Response("", { status: 302, headers: { location: "https://other.example/page" } })) as unknown as typeof fetch;
    const args = parseArgs(["fetch", "https://bun.sh/docs", "--redirects", "same-origin"]);
    await expect(runFetch(args, config, { ...deps, fetchImpl })).rejects.toThrow("Cross-origin redirect refused");
  });

  test("rejects binary content type and private targets", async () => {
    const fetchImpl = (async () => new Response("binary", { status: 200, headers: { "content-type": "application/octet-stream" } })) as unknown as typeof fetch;
    const args = parseArgs(["fetch", "https://bun.sh/file"]);
    await expect(runFetch(args, config, { ...deps, fetchImpl })).rejects.toMatchObject({ code: "FETCH_FAILED", exitCode: 3 });

    const privateArgs = parseArgs(["fetch", "http://127.0.0.1/admin"]);
    await expect(runFetch(privateArgs, config, { ...deps, fetchImpl })).rejects.toBeInstanceOf(CliError);
  });
});
