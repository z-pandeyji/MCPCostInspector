const PRICING = {
  'claude-opus-4-7': 15.00,
  'claude-sonnet-4-6': 3.00,
  'claude-haiku-4-5': 0.80,
};
const CONTEXT_WINDOW = 200_000;

let allServers = [];

const $ = id => document.getElementById(id);

function getModel() { return $('modelSelect').value; }
function fmt(n)     { return Number(n).toLocaleString(); }
function fmtCost(n) { return `$${Number(n).toFixed(6)}`; }

function recalcCosts(servers, model) {
  const price = PRICING[model] ?? 3.00;
  return servers.map(s => ({ ...s, costPerTurn: (s.tokenCount ?? 0) * (price / 1_000_000) }));
}

// ─── Summary + bar ───────────────────────────────────────────────────────────

function updateSummary(servers) {
  const totalTokens = servers.reduce((s, r) => s + (r.tokenCount ?? 0), 0);
  const totalCost   = servers.reduce((s, r) => s + (r.costPerTurn ?? 0), 0);
  const totalTools  = servers.reduce((s, r) => s + (r.toolCount ?? 0), 0);
  const pct = (totalTokens / CONTEXT_WINDOW) * 100;

  $('totalServers').textContent = servers.length;
  $('totalTools').textContent   = fmt(totalTools);

  const tokEl = $('totalTokens');
  tokEl.textContent = fmt(totalTokens);
  tokEl.className   = 'stat-value ' + (pct > 50 ? 'danger' : pct > 20 ? 'warn' : '');

  $('totalCost').textContent = fmtCost(totalCost);

  const bar = $('ctxBar');
  bar.style.width = Math.min(pct, 100) + '%';
  bar.className   = 'bar-fill' + (pct > 50 ? ' danger' : pct > 20 ? ' warn' : '');

  $('ctxMeta').textContent =
    `${pct.toFixed(1)}% used  ·  ${fmt(totalTokens)} of ${fmt(CONTEXT_WINDOW)} tokens  ·  ${fmtCost(totalCost)} per conversation turn`;
}

// ─── Table ───────────────────────────────────────────────────────────────────

function renderDetail(s) {
  if (s.error) return `<p style="font-size:13px;color:var(--red);padding:4px 0">${s.error}</p>`;
  if (!s.tools?.length) return `<p style="font-size:13px;color:var(--text3)">No tools returned.</p>`;
  const items = [...s.tools]
    .sort((a, b) => b.tokenCount - a.tokenCount)
    .map(t => `<div class="tool-chip">
      <div class="tool-name">${t.name}</div>
      <div class="tool-tok">${fmt(t.tokenCount)} tokens</div>
    </div>`)
    .join('');
  return `<div class="tool-grid">${items}</div>`;
}

function toggleDetail(i) {
  const el = document.getElementById(`detail-${i}`);
  if (el) el.classList.toggle('open');
}

function renderTable(servers) {
  const tbody = $('serverBody');
  const tfoot = $('serverFoot');

  if (!servers.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty">
      No MCP servers found in config files.<br>
      Use the Inspect bar above to add a server, or add one to your <code>claude_desktop_config.json</code>.
    </td></tr>`;
    tfoot.innerHTML = '';
    updateSummary([]);
    return;
  }

  tbody.innerHTML = servers.map((s, i) => {
    const dupeCount = s.duplicates?.length ?? 0;
    const srcBadge  = `<span class="badge badge-${s.source ?? 'manual'}">${s.source ?? 'manual'}</span>`;
    const dupeBadge = dupeCount > 0 ? `<span class="badge badge-warn">⚠ ${dupeCount} dupe${dupeCount > 1 ? 's' : ''}</span>` : '';
    const disBadge  = !s.enabled ? `<span class="badge badge-default">disabled</span>` : '';
    const noteCell  = s.error
      ? `<span class="err-text">${s.error}</span>`
      : (dupeCount ? `${dupeCount} duplicate${dupeCount > 1 ? 's' : ''}` : '—');

    return `
      <tr class="server-row ${!s.enabled ? 'disabled-row' : ''} ${s.error ? 'error-row' : ''}"
          onclick="toggleDetail(${i})" title="Click to expand tools">
        <td><strong>${s.name}</strong>${disBadge}${dupeBadge}${srcBadge}</td>
        <td><span style="font-family:monospace;font-size:12px">${s.transport ?? '—'}</span></td>
        <td>${s.toolCount ?? 0}</td>
        <td>${fmt(s.tokenCount ?? 0)}</td>
        <td>${fmtCost(s.costPerTurn ?? 0)}</td>
        <td style="font-size:12px">${noteCell}</td>
      </tr>
      <tr class="detail-row">
        <td colspan="6"><div class="detail-inner" id="detail-${i}">${renderDetail(s)}</div></td>
      </tr>`;
  }).join('');

  const totalTokens = servers.reduce((s, r) => s + (r.tokenCount ?? 0), 0);
  const totalCost   = servers.reduce((s, r) => s + (r.costPerTurn ?? 0), 0);
  const totalTools  = servers.reduce((s, r) => s + (r.toolCount ?? 0), 0);

  tfoot.innerHTML = `<tr>
    <td>Total — ${servers.length} server${servers.length !== 1 ? 's' : ''}</td>
    <td></td><td>${totalTools}</td>
    <td><strong>${fmt(totalTokens)}</strong></td>
    <td><strong>${fmtCost(totalCost)}</strong></td>
    <td></td>
  </tr>`;

  updateSummary(servers);
}

// ─── Load servers ─────────────────────────────────────────────────────────────

async function loadServers() {
  $('serverBody').innerHTML = `<tr><td colspan="6" class="empty"><span class="spinner"></span>&nbsp; Connecting to servers…</td></tr>`;
  $('serverFoot').innerHTML = '';

  try {
    const res  = await fetch(`/api/servers?model=${getModel()}`);
    const data = await res.json();
    allServers = data.servers ?? [];
    renderTable(allServers);
  } catch (err) {
    $('serverBody').innerHTML = `<tr><td colspan="6" class="empty" style="color:var(--red)">Failed to load: ${err.message}</td></tr>`;
  }
}

// ─── Inspect server ───────────────────────────────────────────────────────────

async function inspectServer() {
  const url    = $('urlInput').value.trim();
  const cmd    = $('cmdInput').value.trim();
  const status = $('inspectStatus');

  if (!url && !cmd) {
    status.textContent = 'Enter a URL or command first.';
    status.className   = 'status-msg err';
    return;
  }

  status.innerHTML = '<span class="spinner"></span>&nbsp; Connecting…';
  status.className = 'status-msg';

  try {
    const body = url
      ? { url, model: getModel() }
      : { command: cmd.split(' ')[0], args: cmd.split(' ').slice(1), model: getModel() };

    const res    = await fetch('/api/inspect', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const server = await res.json();

    allServers = allServers.filter(s => s.name !== server.name);
    allServers.push(server);
    renderTable(allServers);

    status.textContent = server.error
      ? `⚠ ${server.name}: ${server.error}`
      : `✓ ${server.name} — ${server.toolCount} tools, ${fmt(server.tokenCount)} tokens`;
    status.className = server.error ? 'status-msg err' : 'status-msg ok';
  } catch (err) {
    status.textContent = `✗ ${err.message}`;
    status.className   = 'status-msg err';
  }
}

// ─── Website scanner ──────────────────────────────────────────────────────────

function renderScanResult(data) {
  const hasActive = data.endpoints.some(e => e.found);
  const hasWebMcp = data.webmcp?.webmcpScript || data.webmcp?.hasMcpLink || data.webmcp?.metaMcp;

  // Header
  let headerClass, headerIcon, headerText;
  if (data.platformHint && !data.mcpEnabled) {
    headerClass = 'hint'; headerIcon = '💡';
    headerText  = data.platformHint;
  } else if (data.mcpEnabled) {
    headerClass = 'ok'; headerIcon = '✅';
    headerText  = `${data.hostname} has MCP enabled`;
  } else {
    headerClass = 'fail'; headerIcon = '❌';
    headerText  = `No MCP found on ${data.hostname}`;
  }

  const probeRows = data.endpoints.map(e => `
    <div class="probe-row">
      <div class="probe-dot ${e.found ? 'on' : 'off'}"></div>
      <div class="probe-label ${e.found ? 'found' : ''}">${e.label}
        ${e.found && e.serverInfo ? `<span class="probe-server">· ${e.serverInfo.name ?? ''} ${e.serverInfo.version ?? ''}</span>` : ''}
      </div>
      <div style="font-size:11px;color:var(--text3);font-family:monospace">${e.path}</div>
    </div>`).join('');

  const signals = [
    data.webmcp?.webmcpScript  && ['🟢', 'WebMCP script tag in page HTML'],
    data.webmcp?.hasMcpLink    && ['🟢', 'HTTP Link: rel="mcp" header'],
    data.webmcp?.metaMcp       && ['🟢', '<meta name="mcp"> tag'],
    data.webmcp?.wellKnownHint && ['🟡', '/.well-known/mcp referenced in HTML'],
  ].filter(Boolean);

  const signalsHtml = signals.length ? `
    <div class="scan-signals">
      <div class="signal-title">HTML &amp; Header Signals</div>
      ${signals.map(([dot, label]) => `<div class="signal-row"><span>${dot}</span><span>${label}</span></div>`).join('')}
    </div>` : '';

  const activeEndpoints = data.endpoints.filter(e => e.found);
  const hintBox = activeEndpoints.length ? `
    <div class="scan-hint-box">
      💡 MCP endpoint found at <code>${activeEndpoints[0].url}</code>
      &nbsp;
      <button onclick="inspectFromScan('${activeEndpoints[0].url}')"
        style="font-size:11px;font-weight:600;padding:4px 10px;background:#6366f1;color:#fff;border:none;border-radius:6px;cursor:pointer">
        → Inspect &amp; get token cost
      </button>
    </div>` : '';

  return `
    <div class="scan-result">
      <div class="scan-result-header ${headerClass}">${headerIcon}&nbsp; ${headerText}</div>
      <div class="scan-probes">${probeRows}</div>
      ${signalsHtml}
      ${hintBox}
    </div>`;
}

async function scanWebsite() {
  const raw      = $('scanUrlInput').value.trim();
  const statusEl = $('scanStatus');
  const resultEl = $('scanResult');

  if (!raw) {
    statusEl.textContent = 'Enter a website URL first.';
    statusEl.className   = 'status-msg err';
    return;
  }

  const url = raw.startsWith('http') ? raw : `https://${raw}`;

  statusEl.innerHTML  = '<span class="spinner"></span>&nbsp; Scanning all MCP paths…';
  statusEl.className  = 'status-msg';
  resultEl.style.display = 'none';

  try {
    const res  = await fetch('/api/scan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
    const data = await res.json();
    if (data.error) throw new Error(data.error);

    statusEl.textContent = data.mcpEnabled
      ? `✓ Scan complete — MCP detected on ${data.hostname}`
      : `✓ Scan complete — no MCP found on ${data.hostname}`;
    statusEl.className = data.mcpEnabled ? 'status-msg ok' : 'status-msg';

    resultEl.innerHTML     = renderScanResult(data);
    resultEl.style.display = 'block';
  } catch (err) {
    statusEl.textContent = `✗ ${err.message}`;
    statusEl.className   = 'status-msg err';
  }
}

// ─── Save report ──────────────────────────────────────────────────────────────

async function saveReport() {
  const statusEl = $('saveStatus');
  statusEl.innerHTML = '<span class="spinner"></span>&nbsp; Generating…';
  statusEl.className = 'save-status';

  try {
    const res  = await fetch('/api/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ servers: allServers, model: getModel() }) });
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    statusEl.textContent = `✓ Saved: ${data.path}`;
    statusEl.className   = 'save-status ok';
  } catch (err) {
    statusEl.textContent = `✗ ${err.message}`;
    statusEl.className   = 'save-status err';
  }
}

// One-click: auto-fill the inspect bar and run it from the scan hint box
async function inspectFromScan(url) {
  $('urlInput').value = url;
  $('cmdInput').value = '';
  window.scrollTo({ top: 0, behavior: 'smooth' });
  await inspectServer();
}

// ─── Wiring ───────────────────────────────────────────────────────────────────

$('modelSelect').addEventListener('change', () => {
  allServers = recalcCosts(allServers, getModel());
  renderTable(allServers);
});

$('scanUrlInput').addEventListener('keydown', e => { if (e.key === 'Enter') scanWebsite(); });
$('urlInput').addEventListener('keydown',     e => { if (e.key === 'Enter') inspectServer(); });
$('cmdInput').addEventListener('keydown',     e => { if (e.key === 'Enter') inspectServer(); });

loadServers();
