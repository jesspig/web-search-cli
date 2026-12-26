#!/usr/bin/env node
import { loadConfig, resolveConfigPath } from "./src/core/config.ts";
import { HELP_TEXT, parseArgs } from "./src/cli/args.ts";
import { CliError, toCliError } from "./src/cli/error.ts";
import { buildProviders } from "./src/core/registry.ts";
import { runSearch } from "./src/commands/search.ts";
import { runFetch } from "./src/commands/fetch.ts";
import { runProviders } from "./src/commands/providers.ts";
import { runDoctor } from "./src/commands/doctor.ts";
import { runConfig } from "./src/commands/config-cmd.ts";
import { runCache } from "./src/commands/cache-cmd.ts";
import { resolveCacheDir } from "./src/util/cache.ts";
import { formatErrorOutput } from "./src/output/format.ts";
import type { OutputFormat } from "./src/core/types.ts";

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function main(): Promise<void> {
  let format: OutputFormat = "json";
  try {
    const args = parseArgs(process.argv.slice(2));
    format = args.format ?? "json";
    if (args.command === "help") {
      process.stdout.write(HELP_TEXT);
      return;
    }
    if (args.command === "version") {
      process.stdout.write("web-search-cli 0.1.0\n");
      return;
    }
    if (args.command === "config") {
      process.stdout.write(`${runConfig(args.action ?? "path", args.configPath ?? resolveConfigPath(), format)}\n`);
      return;
    }
    if (args.command === "cache") {
      process.stdout.write(`${runCache(args.action ?? "stats", format)}\n`);
      return;
    }
    const config = loadConfig(args.configPath ?? resolveConfigPath());
    const providers = buildProviders(config);
    switch (args.command) {
      case "providers":
        process.stdout.write(`${runProviders(providers, format)}\n`);
        return;
      case "doctor": {
        const result = await runDoctor(providers, format, args.timeoutMs ?? config.timeoutMs ?? 10000, () => Date.now());
        process.stdout.write(`${result.text}\n`);
        if (!result.ok) process.exitCode = 3;
        return;
      }
      case "fetch": {
        const text = await runFetch(args, config, { now: () => Date.now(), cacheDir: resolveCacheDir() });
        process.stdout.write(`${text}\n`);
        return;
      }
      case "search": {
        const text = await runSearch(args, config, {
          providers,
          readStdin,
          now: () => Date.now(),
          cacheDir: resolveCacheDir(),
        });
        process.stdout.write(`${text}\n`);
        return;
      }
      default:
        return;
    }
  } catch (err) {
    const cliError = toCliError(err);
    process.stderr.write(`${cliError.message}\n`);
    process.stdout.write(`${formatErrorOutput({ error: { code: cliError.code, message: cliError.message } }, format)}\n`);
    process.exitCode = cliError.exitCode;
  }
}

await main();
