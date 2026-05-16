# Testing & Video Showcase Guide

> Step-by-step guide to test every feature of `mcp-cost-inspector` and record a compelling demo video.

---

## Quick Start (run this first)

```bash
cd mcp-cost-inspector
node bin/cli.js
```

Browser opens at `http://localhost:4000`. Keep this running for all tests below.

---

## Part 1 — Manual Feature Tests

Run these in order. Each one tests one piece of the tool.

---

### Test 1 — Dashboard loads

**What to check:**
- Page opens with dark theme
- Header shows model dropdown (Sonnet selected by default)
- Summary cards show `—` or `0`
- Table shows "No MCP servers found" message
- Out-of-scope section is visible at the bottom

**Expected:** No errors in browser console (`Cmd+Option+J` to open DevTools).

---

### Test 2 — Inspect a real stdio MCP server

Paste this into the **Command** field in the dashboard:

```
npx -y @modelcontextprotocol/server-filesystem /tmp
```

Click **Inspect**.

**What to check:**
- Spinner appears while connecting
- Row appears in the table: `@modelcontextprotocol/server-filesystem` · `stdio` · tools count · token count · cost
- Status line shows `✓ ... tools, ... tokens`
- Summary cards update (Servers, Tools, Tokens, Cost)
- Context bar fills and shows a %
- Click the row → tool list expands, sorted by token count descending

---

### Test 3 — Inspect a second MCP server (stack them)

Paste this into the **Command** field:

```
npx -y @modelcontextprotocol/server-memory
```

Click **Inspect**.

**What to check:**
- Second row appears in the table
- TOTAL row updates with combined numbers
- Context bar % increases

---

### Test 4 — Inspect a remote HTTP / WebMCP server

Paste this into the **URL** field:

```
https://remote-mcp-server-authless.modelcontextprotocol-samples.workers.dev/mcp
```

Click **Inspect**.

> This is Cloudflare's public demo MCP server — no auth needed.

**What to check:**
- Row appears with `http` transport type
- Has a `manual` badge (purple)
- Token count and cost show real numbers

**If the Cloudflare demo is down**, use any other public MCP endpoint you have, or use a local HTTP server:
```bash
# In a separate terminal:
npx -y @modelcontextprotocol/server-everything
```
Then enter `http://localhost:3000` in the URL field.

---

### Test 5 — Model toggle changes cost live

With at least one server in the table:

1. Switch dropdown from `Sonnet 4.6 — $3/1M` to `Opus 4.7 — $15/1M`
2. Watch the Cost/Turn column and TOTAL row update instantly
3. Switch to `Haiku 4.5 — $0.80/1M` — cost drops

**What to check:**
- Token counts stay the same (they're fixed)
- Only the cost column changes
- Context bar % stays the same

---

### Test 6 — Graceful error for non-MCP URL

Paste this into the **URL** field:

```
https://example.com
```

Click **Inspect**.

**What to check:**
- Row appears with the error message in the last column
- `toolCount: 0`, `tokenCount: 0`
- No crash, no blank screen

---

### Test 7 — Save HTML Report

With servers in the table, click **💾 Save HTML Report**.

**What to check:**
- Status shows `✓ Saved: /path/to/mcp-report-....html`
- Open that file in a browser (no server needed)
- Report shows: context bar, server table, out-of-scope section
- File is fully self-contained (works offline, no external CSS/JS)

```bash
# Quick open from terminal:
open $(ls -t mcp-report-*.html | head -1)
```

---

### Test 8 — Auto-detect from config files

Add a server to your Claude Desktop config to test auto-detection:

```json
// ~/Library/Application Support/Claude/claude_desktop_config.json
{
  "mcpServers": {
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "/Users/YOUR_USERNAME"]
    }
  }
}
```

Then click **↻ Refresh** in the dashboard.

**What to check:**
- `filesystem` row appears with badge `global` (blue)
- Source shown as `global` (from claude_desktop_config.json)

---

### Test 9 — Project-level .mcp.json

In the `mcp-cost-inspector/` directory, create `.mcp.json`:

```json
{
  "mcpServers": {
    "memory": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-memory"]
    }
  }
}
```

Click **↻ Refresh**.

**What to check:**
- `memory` row appears with badge `project` (green)
- Different badge color from `global` servers

---

### Test 10 — Custom port

```bash
# Stop the current server (Ctrl+C), then:
node bin/cli.js --port 5000
```

**What to check:**
- Console prints `Dashboard → http://localhost:5000`
- Dashboard loads at port 5000

---

## Part 2 — API Tests (curl)

These verify the backend directly, useful for showing the tool is composable.

```bash
# All servers + totals
curl http://localhost:4000/api/servers | jq .

# Inspect filesystem server
curl -X POST http://localhost:4000/api/inspect \
  -H "Content-Type: application/json" \
  -d '{"command":"npx","args":["-y","@modelcontextprotocol/server-filesystem","/tmp"]}'

# Inspect remote server
curl -X POST http://localhost:4000/api/inspect \
  -H "Content-Type: application/json" \
  -d '{"url":"https://remote-mcp-server-authless.modelcontextprotocol-samples.workers.dev/mcp"}'

# Generate report
curl -X POST http://localhost:4000/api/report \
  -H "Content-Type: application/json" \
  -d '{"servers":[],"model":"claude-sonnet-4-6"}'
```

---

## Part 3 — Video Script

### Tools needed

| Tool | Purpose | Free? |
|------|---------|-------|
| **QuickTime Player** (macOS built-in) | Screen recording | ✅ |
| **Loom** | Record + share instantly | ✅ freemium |
| **OBS Studio** | Full control, webcam overlay | ✅ |
| **Screen Studio** | Beautiful zooms & highlights | Paid |
| **iMovie / DaVinci Resolve** | Edit clips together | ✅ |

**Recommended for a quick showcase:** Loom — one click to record, generates a shareable link instantly.

---

### Video Structure (5–7 minutes)

---

#### Scene 1 — Hook (0:00–0:30)

**Say:**
> "Every MCP server you add to Claude injects its tool definitions into the context window — on every single conversation turn, before you type a word. The GitHub MCP server alone burns 55,000 tokens. Most engineers have no idea. Let me show you a tool I built to make it visible."

**Show:** A blank terminal. Type `node bin/cli.js`. Browser opens.

---

#### Scene 2 — Dashboard tour (0:30–1:30)

Pan slowly across the dashboard. Point out:
- Header: model selector
- Inspect bar with URL and command inputs
- 4 summary cards
- Context window bar
- Empty server table
- **Out-of-scope section at the bottom** — say: *"I believe in being honest about what a v1 does and doesn't do — it's all documented right in the UI"*

---

#### Scene 3 — Inspect a real server (1:30–3:00)

**Type in the Command field:**
```
npx -y @modelcontextprotocol/server-filesystem /tmp
```

Click Inspect. Let the spinner run. When the row appears:

- Point to the token count: *"This server has X tools consuming Y tokens — that's Z% of your context window, every turn."*
- Click the row to expand the tool list — *"You can see each tool's individual token cost, sorted heaviest first."*
- Switch the model dropdown to Opus: *"Switch to Opus 4.7 and that same setup costs 5× more per turn."*

---

#### Scene 4 — Stack multiple servers (3:00–4:00)

Add a second server:
```
npx -y @modelcontextprotocol/server-memory
```

Point to the TOTAL row and context bar:
> "This is what most engineers are doing — stacking servers without realizing they're eating 20–30% of their context before the first message."

---

#### Scene 5 — Remote URL inspection (4:00–4:45)

Paste the Cloudflare demo URL into the URL field. Click Inspect.

> "This works for any HTTP-based or WebMCP server too — paste a URL, see the cost instantly. No config files needed."

---

#### Scene 6 — Save the report (4:45–5:30)

Click **💾 Save HTML Report**. Open the generated file.

> "One click generates a self-contained HTML report — no server needed to view it. Share it in a PR description, paste it in Notion, email it to your team."

Scroll through the report: context bar, server table, out-of-scope section.

---

#### Scene 7 — Closing (5:30–6:00)

Back to the terminal. Show the project structure:

```bash
ls -1 src/
```

> "The whole thing is about 500 lines of plain JavaScript — no TypeScript, no build step, no React. Every file has one job. If you're learning to build AI tools, this is a pattern worth internalizing."

Show the README briefly.

**End card / link:** GitHub repo URL

---

### Recording Tips

**Before you record:**
- [ ] Hide personal bookmarks bar in browser (`Cmd+Shift+B`)
- [ ] Close Slack, email, notification center
- [ ] Set browser zoom to 110% for readability
- [ ] Use a clean terminal profile (dark background, 14pt font)
- [ ] Have all test commands in a scratch file so you can copy-paste without typos
- [ ] Do one dry run — the `npx` commands download on first run, which adds delay

**During recording:**
- Move mouse slowly and deliberately — fast mouse = confusing video
- Pause 1 second after each click before speaking
- Use `Cmd+K` to clear terminal between scenes
- Zoom in (`Cmd+Option+Plus`) on the table when showing token numbers

**After recording:**
- Trim dead air at start/end
- Speed up the `npx` install spinner (it's boring) — 3×
- Add captions if sharing publicly

---

### Thumbnail / Cover Frame Ideas

- Split screen: Claude chat on left, the context-window bar at 80% (red) on right
- Terminal showing `55,000 tokens` with a big ❌ next to it, then the dashboard with a ✅
- Just the dashboard with a server row highlighted, text overlay: *"How much is your MCP setup costing you?"*

---

## Checklist Before Publishing

- [ ] Test 1–10 all pass
- [ ] HTML report opens offline in a fresh browser window
- [ ] README has accurate usage instructions
- [ ] No personal paths or API keys visible in the recording
- [ ] Out-of-scope section visible in both dashboard and HTML report
- [ ] Video under 7 minutes (attention drops fast)
