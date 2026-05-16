const PRICING = {
  'claude-opus-4-7': 15.00,
  'claude-sonnet-4-6': 3.00,
  'claude-haiku-4-5': 0.80,
};
const CONTEXT_WINDOW = 200_000;

let allServers = [];

function getModel() {
  return document.getElementById('modelSelect').value;
}

function fmt(n) {
  return Number(n).toLocaleString();
}

function fmtCost(n) {
  return `$${Number(n).toFixed(6)}`;
}

function recalcCosts(servers, model) {
  const price = PRICING[model] ?? 3.00;
  return servers.map(s => ({
    ...s,
    costPerTurn: (s.tokenCount ?? 0) * (price / 1_000_000),
  }));
}

function badgeHtml(cls, text) {
  return `<span class="badge ${cls}">${text}</span>`;
}

function renderDetail(s) {
  if (s.error) return `<p style="color:#f87171;padding:8px 0">${s.error}</p>`;
  if (!s.tools?.length) return `<p style="color:#64748b;padding:8px 0">No tools returned.</p>`;
  const items = s.tools
    .sort((a, b) => b.tokenCount - a.tokenCount)
    .map(t => `
      <div class="tool-chip">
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

function updateSummary(servers) {
  const totalTokens = servers.reduce((s, r) => s + (r.tokenCount ?? 0), 0);
  const totalCost   = servers.reduce((s, r) => s + (r.costPerTurn ?? 0), 0);
  const totalTools  = servers.reduce((s, r) => s + (r.toolCount ?? 0), 0);
  const pct = (totalTokens / CONTEXT_WINDOW) * 100;

  document.getElementById('totalServers').textContent = servers.length;
  document.getElementById('totalTools').textContent   = fmt(totalTools);

  const tokEl = document.getElementById('totalTokens');
  tokEl.textContent = fmt(totalTokens);
  tokEl.className   = 'stat-value ' + (pct > 50 ? 'danger' : pct > 20 ? 'warn' : 'ok');

  document.getElementById('totalCost').textContent = fmtCost(totalCost);

  const bar = document.getElementById('ctxBar');
  bar.style.width = Math.min(pct, 100) + '%';
  bar.className   = 'bar ' + (pct > 50 ? 'danger' : pct > 20 ? 'warn' : '');

  document.getElementById('ctxMeta').textContent =
    `${pct.toFixed(1)}% used  ·  ${fmt(totalTokens)} of ${fmt(CONTEXT_WINDOW)} tokens  ·  ${fmtCost(totalCost)} per conversation turn`;
}

function renderTable(servers) {
  const tbody = document.getElementById('serverBody');
  const tfoot = document.getElementById('serverFoot');

  if (!servers.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty">
      No MCP servers found in your config files.<br>
      Paste a URL or command above to inspect any server.
    </td></tr>`;
    tfoot.innerHTML = '';
    updateSummary([]);
    return;
  }

  tbody.innerHTML = servers.map((s, i) => {
    const dupeCount = s.duplicates?.length ?? 0;
    const srcBadge  = badgeHtml(`badge badge-${s.source ?? 'manual'}`, s.source ?? 'manual');
    const dupeBadge = dupeCount > 0 ? badgeHtml('badge badge-warn', `⚠️ ${dupeCount} dupe${dupeCount > 1 ? 's' : ''}`) : '';
    const disBadge  = !s.enabled ? badgeHtml('badge badge-default', 'disabled') : '';

    return `
      <tr class="server-row ${!s.enabled ? 'disabled-row' : ''} ${s.error ? 'error-row' : ''}"
          onclick="toggleDetail(${i})" title="Click to expand tools">
        <td><strong>${s.name}</strong>${disBadge}${dupeBadge}${srcBadge}</td>
        <td>${s.transport ?? '—'}</td>
        <td>${s.toolCount ?? 0}</td>
        <td>${fmt(s.tokenCount ?? 0)}</td>
        <td>${fmtCost(s.costPerTurn ?? 0)}</td>
        <td class="err-cell">${s.error ? s.error : (dupeCount || '—')}</td>
      </tr>
      <tr class="detail-row">
        <td colspan="6">
          <div class="detail-inner" id="detail-${i}">
            ${renderDetail(s)}
          </div>
        </td>
      </tr>`;
  }).join('');

  const totalTokens = servers.reduce((s, r) => s + (r.tokenCount ?? 0), 0);
  const totalCost   = servers.reduce((s, r) => s + (r.costPerTurn ?? 0), 0);
  const totalTools  = servers.reduce((s, r) => s + (r.toolCount ?? 0), 0);

  tfoot.innerHTML = `<tr>
    <td>TOTAL — ${servers.length} server${servers.length !== 1 ? 's' : ''}</td>
    <td></td>
    <td>${totalTools}</td>
    <td>${fmt(totalTokens)}</td>
    <td>${fmtCost(totalCost)}</td>
    <td></td>
  </tr>`;

  updateSummary(servers);
}

async function loadServers() {
  const model = getModel();
  document.getElementById('serverBody').innerHTML =
    `<tr><td colspan="6" class="empty"><span class="spinner"></span> Connecting to servers…</td></tr>`;
  document.getElementById('serverFoot').innerHTML = '';

  try {
    const res  = await fetch(`/api/servers?model=${model}`);
    const data = await res.json();
    allServers = data.servers ?? [];
    renderTable(allServers);
  } catch (err) {
    document.getElementById('serverBody').innerHTML =
      `<tr><td colspan="6" class="empty" style="color:#f87171">Failed to load: ${err.message}</td></tr>`;
  }
}

async function inspectServer() {
  const url    = document.getElementById('urlInput').value.trim();
  const cmd    = document.getElementById('cmdInput').value.trim();
  const status = document.getElementById('inspectStatus');
  const model  = getModel();

  if (!url && !cmd) {
    status.textContent = 'Enter a URL or command above first.';
    status.className   = 'status-line err';
    return;
  }

  status.innerHTML = '<span class="spinner"></span> Connecting…';
  status.className = 'status-line';

  try {
    const body = url
      ? { url, model }
      : { command: cmd.split(' ')[0], args: cmd.split(' ').slice(1), model };

    const res    = await fetch('/api/inspect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const server = await res.json();

    if (server.error && server.toolCount === 0) {
      // Show error but still add to table so user can see what failed
    }

    // Replace existing entry with same name, otherwise append
    allServers = allServers.filter(s => s.name !== server.name);
    allServers.push(server);
    renderTable(allServers);

    status.textContent = server.error
      ? `⚠ ${server.name}: ${server.error}`
      : `✓ ${server.name} — ${server.toolCount} tools, ${fmt(server.tokenCount)} tokens`;
    status.className = server.error ? 'status-line err' : 'status-line ok';
  } catch (err) {
    status.textContent = `✗ ${err.message}`;
    status.className   = 'status-line err';
  }
}

async function saveReport() {
  const model    = getModel();
  const statusEl = document.getElementById('saveStatus');
  statusEl.innerHTML  = '<span class="spinner"></span> Generating report…';
  statusEl.className  = 'save-status';

  try {
    const res  = await fetch('/api/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ servers: allServers, model }),
    });
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    statusEl.textContent = `✓ Saved: ${data.path}`;
    statusEl.className   = 'save-status ok';
  } catch (err) {
    statusEl.textContent = `✗ ${err.message}`;
    statusEl.className   = 'save-status err';
  }
}

// Model change: recalculate costs client-side without a reload
document.getElementById('modelSelect').addEventListener('change', () => {
  allServers = recalcCosts(allServers, getModel());
  renderTable(allServers);
});

// Load on startup
loadServers();
