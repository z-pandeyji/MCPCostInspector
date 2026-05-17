import { writeFileSync } from 'fs';
import { join } from 'path';
import { PRICING, CONTEXT_WINDOW } from './costAnalyzer.js';

export function generateReport(servers, model = 'claude-sonnet-4-6') {
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filepath = join(process.cwd(), `mcp-report-${ts}.html`);

  const totalTokens = servers.reduce((s, r) => s + (r.tokenCount ?? 0), 0);
  const totalCost   = servers.reduce((s, r) => s + (r.costPerTurn ?? 0), 0);
  const totalTools  = servers.reduce((s, r) => s + (r.toolCount ?? 0), 0);
  const pct         = ((totalTokens / CONTEXT_WINDOW) * 100).toFixed(1);
  const barColor    = parseFloat(pct) > 50 ? '#ef4444' : parseFloat(pct) > 20 ? '#f59e0b' : '#10b981';

  const rows = servers.map(s => {
    const dupeCount = s.duplicates?.length ?? 0;
    const bd        = s.tokenBreakdown ?? {};
    const capNote   = [
      s.resourceCount > 0 && `📄 ${s.resourceCount} res`,
      s.promptCount   > 0 && `💬 ${s.promptCount} prompts`,
    ].filter(Boolean).join('  ') || '';
    return `
    <tr class="${!s.enabled ? 'dim' : ''}">
      <td>
        <strong>${s.name}</strong>
        ${!s.enabled ? '<span class="badge">disabled</span>' : ''}
        ${dupeCount > 0 ? `<span class="badge warn">⚠ ${dupeCount} dupe${dupeCount > 1 ? 's' : ''}</span>` : ''}
        ${s.source ? `<span class="badge src-${s.source}">${s.source}</span>` : ''}
        ${capNote ? `<br><span style="font-size:11px;color:#9ca3af;margin-top:2px;display:inline-block">${capNote}</span>` : ''}
      </td>
      <td><code>${s.transport ?? '—'}</code></td>
      <td>
        🔧 ${s.toolCount ?? 0}
        ${s.resourceCount > 0 ? `<br><span style="font-size:11px;color:#9ca3af">📄 ${s.resourceCount}</span>` : ''}
        ${s.promptCount   > 0 ? `<br><span style="font-size:11px;color:#9ca3af">💬 ${s.promptCount}</span>` : ''}
      </td>
      <td>
        ${(s.tokenCount ?? 0).toLocaleString()}
        ${bd.resourceTokens > 0 ? `<br><span style="font-size:11px;color:#9ca3af">+${bd.resourceTokens.toLocaleString()} resources</span>` : ''}
        ${bd.promptTokens   > 0 ? `<br><span style="font-size:11px;color:#9ca3af">+${bd.promptTokens.toLocaleString()} prompts</span>` : ''}
      </td>
      <td>$${(s.costPerTurn ?? 0).toFixed(6)}</td>
      <td style="font-size:12px;color:#ef4444">${s.error ?? ''}</td>
    </tr>`;
  }).join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>MCP Cost Report — ${new Date().toLocaleString()}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif;background:#f8f9fc;color:#111827;font-size:14px;line-height:1.5}
  .wrap{max-width:960px;margin:40px auto;padding:0 24px}
  .header{background:#fff;border:1px solid #e8eaf0;border-radius:12px;padding:24px 28px;margin-bottom:20px;box-shadow:0 1px 3px rgba(0,0,0,.06)}
  .header h1{font-size:20px;font-weight:700;color:#111827;margin-bottom:4px;display:flex;align-items:center;gap:8px}
  .header .meta{font-size:13px;color:#6b7280}
  .header .meta strong{color:#374151}
  .card{background:#fff;border:1px solid #e8eaf0;border-radius:12px;padding:20px 24px;margin-bottom:16px;box-shadow:0 1px 3px rgba(0,0,0,.06)}
  .card h2{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:#9ca3af;margin-bottom:12px}
  .bar-track{background:#f3f4f6;border-radius:99px;height:10px;overflow:hidden;margin:8px 0 6px}
  .bar-fill{height:10px;border-radius:99px;background:${barColor};width:${Math.min(parseFloat(pct), 100)}%}
  .bar-meta{font-size:13px;color:#6b7280}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th{padding:10px 14px;text-align:left;font-size:11px;font-weight:600;color:#9ca3af;text-transform:uppercase;letter-spacing:.06em;background:#f8f9fc;border-bottom:1px solid #e8eaf0}
  td{padding:11px 14px;border-bottom:1px solid #e8eaf0}
  tr:last-child td{border-bottom:none}
  tfoot td{font-weight:700;background:#f8f9fc;border-top:1px solid #d1d5db}
  .dim{opacity:.4}
  .badge{font-size:10px;font-weight:600;padding:2px 7px;border-radius:99px;margin-left:5px}
  .badge{background:#f3f4f6;color:#6b7280}
  .badge.warn{background:#fef3c7;color:#92400e}
  .badge.src-global{background:#ede9fe;color:#5b21b6}
  .badge.src-project{background:#d1fae5;color:#065f46}
  .badge.src-manual{background:#e0e7ff;color:#3730a3}
  code{font-family:monospace;font-size:12px;background:#f3f4f6;padding:1px 5px;border-radius:4px;color:#6366f1}
  .oos-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px}
  .oos-item{border:1px solid #e8eaf0;border-radius:8px;padding:12px 14px;background:#f8f9fc}
  .oos-name{font-size:12px;font-weight:600;color:#6b7280;margin-bottom:3px}
  .oos-desc{font-size:12px;color:#9ca3af;line-height:1.5}
  .footer{text-align:center;font-size:12px;color:#9ca3af;margin-top:24px;padding-top:16px;border-top:1px solid #e8eaf0}
</style>
</head>
<body>
<div class="wrap">

  <div class="header">
    <h1>🔍 MCP Cost Report</h1>
    <p class="meta">
      Generated <strong>${new Date().toLocaleString()}</strong> &nbsp;·&nbsp;
      Model <strong>${model}</strong> &nbsp;·&nbsp;
      Price <strong>$${PRICING[model] ?? 3} / 1M input tokens</strong>
    </p>
  </div>

  <div class="card">
    <h2>Context Window Usage</h2>
    <div class="bar-track"><div class="bar-fill"></div></div>
    <p class="bar-meta">
      <strong>${pct}%</strong> of 200k window &nbsp;·&nbsp;
      <strong>${totalTokens.toLocaleString()} tokens</strong> &nbsp;·&nbsp;
      <strong>$${totalCost.toFixed(6)} per conversation turn</strong>
    </p>
  </div>

  <div class="card">
    <h2>Servers — ${servers.length}</h2>
    <table>
      <thead><tr><th>Server</th><th>Type</th><th>Tools</th><th>Tokens</th><th>Cost / Turn</th><th>Error</th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr>
        <td>Total</td><td></td>
        <td>${totalTools}</td>
        <td>${totalTokens.toLocaleString()}</td>
        <td>$${totalCost.toFixed(6)}</td>
        <td></td>
      </tr></tfoot>
    </table>
  </div>

  <div class="card">
    <h2>Out of Scope — v1</h2>
    <div class="oos-grid">
      <div class="oos-item"><div class="oos-name">TypeScript / Build Pipeline</div><div class="oos-desc">Plain JS intentionally — readable top-to-bottom, no compilation needed</div></div>
      <div class="oos-item"><div class="oos-name">OAuth / Remote Auth</div><div class="oos-desc">Servers requiring OAuth or API keys — works for public endpoints only</div></div>
      <div class="oos-item"><div class="oos-name">Historical Snapshots</div><div class="oos-desc">SQLite-backed cost history and trend charts over multiple runs</div></div>
      <div class="oos-item"><div class="oos-name">CI/CD Integration</div><div class="oos-desc">Programmatic JSON output and exit codes for cost threshold checks</div></div>
      <div class="oos-item"><div class="oos-name">Markdown Export</div><div class="oos-desc">HTML report is sufficient; Markdown table export planned for v2</div></div>
    </div>
  </div>

  <div class="footer">Generated by <strong>mcp-cost-inspector</strong></div>

</div>
</body>
</html>`;

  writeFileSync(filepath, html, 'utf8');
  return filepath;
}
