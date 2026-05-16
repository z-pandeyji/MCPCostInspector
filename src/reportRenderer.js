import { writeFileSync } from 'fs';
import { join } from 'path';
import { PRICING, CONTEXT_WINDOW } from './costAnalyzer.js';

export function generateReport(servers, model = 'claude-sonnet-4-6') {
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filepath = join(process.cwd(), `mcp-report-${ts}.html`);

  const totalTokens = servers.reduce((s, r) => s + (r.tokenCount ?? 0), 0);
  const totalCost = servers.reduce((s, r) => s + (r.costPerTurn ?? 0), 0);
  const totalTools = servers.reduce((s, r) => s + (r.toolCount ?? 0), 0);
  const pct = ((totalTokens / CONTEXT_WINDOW) * 100).toFixed(1);
  const barColor = parseFloat(pct) > 50 ? '#ef4444' : parseFloat(pct) > 20 ? '#f59e0b' : '#10b981';

  const rows = servers.map(s => {
    const dupeCount = s.duplicates?.length ?? 0;
    return `
    <tr class="${!s.enabled ? 'dim' : ''} ${s.error ? 'err-row' : ''}">
      <td>
        <strong>${s.name}</strong>
        ${!s.enabled ? '<span class="badge">disabled</span>' : ''}
        ${dupeCount > 0 ? `<span class="badge warn">⚠️ ${dupeCount} dupe${dupeCount > 1 ? 's' : ''}</span>` : ''}
        ${s.source ? `<span class="badge src-${s.source}">${s.source}</span>` : ''}
      </td>
      <td>${s.transport ?? '—'}</td>
      <td>${s.toolCount ?? 0}</td>
      <td>${(s.tokenCount ?? 0).toLocaleString()}</td>
      <td>$${(s.costPerTurn ?? 0).toFixed(6)}</td>
      <td class="err-text">${s.error ?? ''}</td>
    </tr>`;
  }).join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>MCP Cost Report — ${new Date().toLocaleString()}</title>
<style>
  *{box-sizing:border-box}
  body{font-family:system-ui,sans-serif;max-width:980px;margin:40px auto;padding:0 24px;background:#0f1117;color:#e2e8f0}
  h1{color:#7c3aed;margin-bottom:4px;font-size:24px}
  h2{color:#94a3b8;font-size:12px;text-transform:uppercase;letter-spacing:.1em;margin:32px 0 10px}
  .meta{color:#64748b;font-size:13px;margin-bottom:28px}
  table{width:100%;border-collapse:collapse;font-size:14px}
  th{background:#1e2030;padding:10px 13px;text-align:left;color:#94a3b8;font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.06em}
  td{padding:10px 13px;border-bottom:1px solid #1e2030}
  tfoot td{font-weight:700;border-top:2px solid #374151;border-bottom:none;background:#0f1117}
  .dim{opacity:.4}
  .err-row td{color:#f87171}
  .err-text{font-size:12px;color:#f87171}
  .badge{font-size:11px;padding:2px 7px;border-radius:99px;background:#374151;color:#94a3b8;margin-left:5px}
  .badge.warn{background:#451a03;color:#fcd34d}
  .badge.src-global{background:#1e3a5f;color:#60a5fa}
  .badge.src-project{background:#1a3327;color:#34d399}
  .badge.src-manual{background:#2d1f3d;color:#a78bfa}
  .bar-wrap{background:#1e2030;border-radius:8px;height:22px;overflow:hidden;margin:10px 0}
  .bar{height:22px;border-radius:8px;background:${barColor};width:${Math.min(parseFloat(pct), 100)}%}
  .bar-meta{font-size:13px;color:#94a3b8;margin-bottom:24px}
  .oos{background:#1e2030;border-radius:10px;padding:20px 24px;margin-top:40px}
  .oos h3{color:#94a3b8;margin:0 0 14px;font-size:12px;text-transform:uppercase;letter-spacing:.1em}
  .oos-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px}
  .oos-item{background:#0f1117;border-radius:8px;padding:12px 14px}
  .oos-item strong{color:#64748b;font-size:13px;display:block;margin-bottom:4px}
  .oos-item span{color:#475569;font-size:12px;line-height:1.5}
  .footer{color:#475569;font-size:12px;margin-top:32px;padding-top:16px;border-top:1px solid #1e2030}
</style>
</head>
<body>
<h1>🔍 MCP Cost Inspector Report</h1>
<p class="meta">
  Generated: ${new Date().toLocaleString()} &nbsp;·&nbsp;
  Model: <strong>${model}</strong> &nbsp;·&nbsp;
  Price: <strong>$${PRICING[model] ?? 3}/1M input tokens</strong>
</p>

<h2>Context Window Usage</h2>
<div class="bar-wrap"><div class="bar"></div></div>
<p class="bar-meta">
  <strong>${pct}%</strong> of 200k window consumed &nbsp;·&nbsp;
  <strong>${totalTokens.toLocaleString()} tokens</strong> &nbsp;·&nbsp;
  <strong>$${totalCost.toFixed(6)} per conversation turn</strong>
</p>

<h2>Servers (${servers.length})</h2>
<table>
  <thead>
    <tr>
      <th>Server</th><th>Type</th><th>Tools</th>
      <th>Tokens</th><th>Cost / Turn</th><th>Error</th>
    </tr>
  </thead>
  <tbody>${rows}</tbody>
  <tfoot>
    <tr>
      <td>TOTAL</td><td></td>
      <td>${totalTools}</td>
      <td>${totalTokens.toLocaleString()}</td>
      <td>$${totalCost.toFixed(6)}</td>
      <td></td>
    </tr>
  </tfoot>
</table>

<div class="oos">
  <h3>📋 Out of Scope — v1</h3>
  <div class="oos-grid">
    <div class="oos-item">
      <strong>TypeScript / Build Pipeline</strong>
      <span>Plain JS intentionally — every file readable top-to-bottom, no compilation step</span>
    </div>
    <div class="oos-item">
      <strong>OAuth / Remote Auth</strong>
      <span>Remote MCP servers requiring OAuth or API keys — URL entry works for public/local endpoints only</span>
    </div>
    <div class="oos-item">
      <strong>Historical Snapshots</strong>
      <span>SQLite-backed cost history and trend charts across multiple runs</span>
    </div>
    <div class="oos-item">
      <strong>CI/CD Integration</strong>
      <span>Programmatic JSON output, exit codes for cost thresholds, GitHub Actions support</span>
    </div>
    <div class="oos-item">
      <strong>Markdown Export</strong>
      <span>HTML report is sufficient for sharing; Markdown table export planned for v2</span>
    </div>
  </div>
</div>

<div class="footer">Generated by <strong>mcp-cost-inspector</strong></div>
</body>
</html>`;

  writeFileSync(filepath, html, 'utf8');
  return filepath;
}
