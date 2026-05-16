# mcp-cost-inspector

> Web dashboard to inspect MCP / WebMCP servers — see token costs, context window usage, duplicate tools, and save shareable HTML reports.

## Why

Every MCP tool schema loads into Claude's context window **on every conversation turn** before you type a single word. The GitHub MCP server alone consumes ~55,000 tokens. Most engineers have no idea what their MCP setup costs.

This tool makes it visible.

## Usage

```bash
npx mcp-cost-inspector
```

Opens a dashboard at `http://localhost:4000`. Auto-detects all configured MCP servers.

```bash
npx mcp-cost-inspector --port 5000
```

## What it shows

| Feature | Detail |
|---------|--------|
| **Auto-detection** | Reads `claude_desktop_config.json` + `.mcp.json` + `~/.claude.json` |
| **Token count** | Actual tokens consumed by all tool schemas, per server |
| **Cost / turn** | USD cost per conversation turn — tools reload every turn |
| **Context bar** | Visual % of 200k context window consumed |
| **Duplicate tools** | Tools with the same name across multiple servers (wasted tokens) |
| **Remote URL** | Paste any HTTP / WebMCP endpoint URL to inspect it live |
| **stdio inspect** | Enter any `npx ...` or local command to connect and analyze |
| **HTML report** | One-click export of a self-contained shareable report file |

## How token cost is calculated

```
tokens_per_server = sum(encode(JSON.stringify(tool)) for each tool)
cost_per_turn = total_tokens × (model_price_per_million / 1_000_000)
```

Tools reload on every turn, so multiply by expected conversation length for true cost.

## Competitive landscape

| Tool | Web UI | Token Cost | Remote URL | HTML Export |
|------|--------|-----------|------------|-------------|
| `@modelcontextprotocol/inspector` | ✅ React | ❌ | ❌ | ❌ |
| `mcp-checkup` | ❌ CLI | ✅ | ❌ | ❌ |
| `MCPJam Inspector` | ✅ Complex | ❌ | ❌ | ❌ |
| **mcp-cost-inspector** | ✅ Simple | ✅ | ✅ | ✅ |

## Stack

- Node.js (ESM, no build step)
- Express 4
- `@modelcontextprotocol/sdk` — official MCP client
- `gpt-tokenizer` — token counting (~95% accurate for Claude)
- Vanilla HTML / CSS / JS — no React, no webpack

## Out of scope — v1

- TypeScript / build pipeline
- OAuth / authentication for remote MCP servers
- Historical snapshots / cost trends (SQLite)
- CI/CD integration / programmatic JSON output
- Markdown export

## License

MIT
