# web-search-cli

[![CI/CD](https://github.com/jesspig/web-search-cli/actions/workflows/ci.yml/badge.svg)](https://github.com/jesspig/web-search-cli/actions/workflows/ci.yml)

面向没有内置联网搜索能力（或联网搜索不可用）的 Agent 的命令行联网工具。基于 Bun + TypeScript，**零 API Key、零登录**即可搜索，Agent 只需能执行 shell 命令即可获取实时网络信息。

## 特性

- **免 Key 多引擎与自动回退**：`searxng`（配置后优先）→ `exa-mcp` → `duckduckgo` → `keenable` → `degoog`；单引擎超时、限流或反爬时自动切换，并记录回退原因与冷却状态。
- **Agent 友好输出**：默认向 stdout 输出纯 JSON，诊断信息走 stderr；失败时 stdout 仍是合法 JSON 错误对象，并配套固定退出码。
- **网页正文抓取**：`fetch` 将 HTML 页面转为 Markdown，含 SSRF 校验、重定向约束与内容大小/类型限制。
- **短 TTL 缓存**：默认 10 分钟本地缓存，可单次绕过或手动统计/清理。
- **零运行时第三方依赖**：仅依赖 Bun 内置能力与 Node 标准库。

## 安装（Bun）

需要 Bun ≥ 1.2，运行时零第三方依赖。

```bash
# 从 GitHub 全局安装
bun install -g github:jesspig/web-search-cli
web-search-cli search '今天北京的天气' --limit 5

# 或克隆源码后本地链接
git clone https://github.com/jesspig/web-search-cli.git
cd web-search-cli
bun install
bun link
```

### 直接用 bunx 执行

无需全局安装，可直接通过 `bunx` 从 GitHub 运行：

```bash
bunx github:jesspig/web-search-cli search '今天北京的天气' --limit 5 --format md
# 若已全局安装或执行过 bun link，也可直接：
bunx web-search-cli search '今天北京的天气' --format json
```

## 运行源码 / 编译单文件

不需要 `npm install` 即可直接运行：

```bash
bun index.ts search 'Bun JavaScript runtime' --limit 5 --format json
```

也可编译为单文件分发给 Agent 环境：

```bash
bun run build          # 生成 dist/web-search-cli.exe（或对应平台可执行文件）
dist/web-search-cli.exe search 'rust async runtime' -n 3
```

## 命令

| 命令 | 说明 |
| --- | --- |
| `search <query>` | 联网搜索；`--stdin` 时逐行读取多个查询并输出 JSONL |
| `fetch <url>` | 抓取网页正文并转换为 Markdown |
| `providers` | 列出所有 provider 的免 Key 状态、可用性与冷却剩余时间 |
| `doctor` | 对已启用 provider 发探针查询，输出健康检查（有失败则退出码 3） |
| `config <path\|init>` | 显示配置路径 / 生成示例配置（不覆盖已有文件） |
| `cache <stats\|clear>` | 查看或清空本地缓存 |
| `help` / `version` | 帮助与版本 |

常用选项：

| 选项 | 说明 |
| --- | --- |
| `-p, --provider <name[,name]>` | 指定 provider 及顺序；默认按自动回退链 |
| `-n, --limit <1..20>` | 每个查询的结果数，默认 5 |
| `--freshness <day\|week\|month\|year>` | 时效过滤 |
| `--domain` / `--exclude-domain` | 限定或排除域名 |
| `--no-fallback` | 只尝试第一个 provider |
| `--no-cache` | 本次绕过缓存 |
| `--stdin` | 从 stdin 逐行读取查询，输出 JSONL |
| `--format <json\|jsonl\|md\|text>` | 输出格式，默认 `json` |
| `--timeout <ms>` | 单次请求预算，默认 20000 |
| `--redirects same-origin` | `fetch` 拒绝跨域重定向 |
| `--max-chars <n>` | `fetch` 输出字符上限，默认 100000 |
| `--config <path>` | 指定配置文件 |

示例：

```bash
bun index.ts search 'TypeScript 5.9 release' -n 3 --freshness month --format md
bun index.ts search 'rust async' --provider duckduckgo,keenable --timeout 10000
printf 'bun docs\nbun test\n' | bun index.ts search --stdin --limit 2
bun index.ts fetch 'https://bun.sh/docs' --max-chars 4000 --format md
bun index.ts providers
bun index.ts doctor
```

## 预期结果

`search` 成功输出（JSON 默认）：

```json
{
  "query": "Bun JavaScript runtime",
  "provider": "exa-mcp",
  "results": [
    { "title": "Bun — A fast all-in-one JavaScript runtime", "url": "https://bun.com/", "snippet": "..." }
  ],
  "meta": { "durationMs": 758, "attempted": ["exa-mcp"], "fallbacks": [], "cached": false },
  "warnings": []
}
```

失败时 stdout 仍为 JSON：`{"error":{"code":"ALL_PROVIDERS_FAILED","message":"..."}}`，同时 stderr 输出可读原因。

退出码：`0` 成功；`2` 参数/配置或 URL 不安全；`3` 全部 provider 或抓取失败；`4` 超时/取消；`1` 内部错误。

## 配置与环境变量

配置文件默认位于 `~/.config/web-search-cli/config.json`（`XDG_CONFIG_HOME` 或 `WEB_SEARCH_CLI_CONFIG` 可覆盖）。可用 `bun index.ts config init` 生成示例：

```json
{
  "provider": "exa-mcp,duckduckgo,keenable,degoog",
  "limit": 5,
  "timeoutMs": 20000,
  "searxngBaseUrl": ""
}
```

- `searxngBaseUrl`：配置自托管 SearXNG 地址后，它成为自动回退链的第一顺位；为空则不启用。
- `degoogBaseUrl` / `DEGOOG_URL`：指向私有 degoog 实例，空字符串可显式禁用。
- `exaMcpUrl` / `keenableUrl`：覆盖对应公共端点。
- `WEB_SEARCH_CLI_CACHE_DIR`：覆盖缓存目录（默认 `~/.cache/web-search-cli`）。

缓存条目 10 分钟过期；macOS/Linux 下缓存目录与文件使用 `0700` / `0600` 权限。

## Agent 集成建议

在 Agent 提示词中加入一条规则即可：

> 遇到时效性或无法确认的信息时，执行 `bun index.ts search "<查询>" --format json`，读取 `results` 后再回答；需要读取原文时用 `bun index.ts fetch "<URL>" --format md`。

## 开发

```bash
bun run typecheck   # bun check
bun run test        # bun test
bun run build       # 编译单文件可执行文件
```

## 已知限制

- 公共免 Key 端点存在速率、每日配额与反爬限制；「免 Key」不等于无限免费，请求失败时会自动回退到下一引擎。
- DuckDuckGo HTML 端点在部分网络环境下可能触发验证页或超时，`doctor` 会如实报告。
- SearXNG 需自托管或自行指定可用公共实例；本项目不内置公共 SearXNG 地址。
- `fetch` 仅接受 HTTP(S) 文本类响应，拒绝私网/回环地址及其 DNS 解析结果，最大响应 2 MiB。
