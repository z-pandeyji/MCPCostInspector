const PRICING = {
  'claude-opus-4-7': 15.00,
  'claude-sonnet-4-6': 3.00,
  'claude-haiku-4-5': 0.80,
};
const CONTEXT_WINDOW = 200_000;

let allServers      = [];
let registryServers = [];

const $ = id => document.getElementById(id);

function getModel() { return $('modelSelect').value; }
function fmt(n)     { return Number(n).toLocaleString(); }
function fmtCost(n) { return `$${Number(n).toFixed(6)}`; }

function recalcCosts(servers, model) {
  const price = PRICING[model] ?? 3.00;
  return servers.map(s => ({ ...s, costPerTurn: (s.tokenCount ?? 0) * (price / 1_000_000) }));
}

// ─── Summary + bar ────────────────────────────────────────────────────────────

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

  applyBudget();
}

// ─── Capability detail rendering ─────────────────────────────────────────────

function renderCapList(items, type) {
  if (!items?.length) return '';
  const icons  = { tool: '🔧', resource: '📄', prompt: '💬' };
  const labels = { tool: 'Tools', resource: 'Resources', prompt: 'Prompts' };
  const sorted = [...items].sort((a, b) => (b.tokenCount ?? 0) - (a.tokenCount ?? 0));
  return `
    <div style="margin-top:12px">
      <div style="font-size:11px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.07em;margin-bottom:6px">
        ${icons[type]} ${labels[type]}
      </div>
      <div class="tool-grid">
        ${sorted.map(i => `
          <div class="tool-chip">
            <div class="tool-name">${i.name ?? i.uri ?? '—'}</div>
            <div class="tool-tok">${fmt(i.tokenCount ?? 0)} tokens</div>
          </div>`).join('')}
      </div>
    </div>`;
}

function renderDetail(s) {
  if (s.error) return `<p style="font-size:13px;color:var(--red);padding:4px 0">${s.error}</p>`;

  const bd = s.tokenBreakdown ?? {};
  const summaryRow = (s.toolCount || s.resourceCount || s.promptCount) ? `
    <div style="display:flex;gap:20px;font-size:12px;color:var(--text2);flex-wrap:wrap">
      <span>🔧 ${s.toolCount ?? 0} tools — ${fmt(bd.toolTokens ?? 0)} tokens</span>
      <span>📄 ${s.resourceCount ?? 0} resources — ${fmt(bd.resourceTokens ?? 0)} tokens</span>
      <span>💬 ${s.promptCount ?? 0} prompts — ${fmt(bd.promptTokens ?? 0)} tokens</span>
    </div>` : '';

  const toolsHtml     = renderCapList(s.tools,     'tool');
  const resourcesHtml = renderCapList(s.resources, 'resource');
  const promptsHtml   = renderCapList(s.prompts,   'prompt');

  if (!toolsHtml && !resourcesHtml && !promptsHtml) {
    return `<p style="font-size:13px;color:var(--text3)">No capabilities returned.</p>`;
  }
  return summaryRow + toolsHtml + resourcesHtml + promptsHtml;
}

function toggleDetail(i) {
  const el = $(`detail-${i}`);
  if (el) el.classList.toggle('open');
}

// ─── Table ────────────────────────────────────────────────────────────────────

function renderTable(servers) {
  const tbody = $('serverBody');
  const tfoot = $('serverFoot');

  if (!servers.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty">
      No MCP servers found in config files.<br>
      Use the Inspect bar, or add a server to <code>claude_desktop_config.json</code>.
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

    // Capability note in the Notes column
    const capNote = s.error
      ? `<span class="err-text">${s.error}</span>`
      : [
          s.resourceCount > 0 && `📄 ${s.resourceCount}`,
          s.promptCount   > 0 && `💬 ${s.promptCount}`,
        ].filter(Boolean).join('  ') || '—';

    // Only show remove button for servers that came from a config file (not manually inspected)
    const canRemove = s.source === 'global' || s.source === 'project';
    const removeBtn = canRemove
      ? `<button onclick="event.stopPropagation();removeServer('${s.name.replace(/'/g, "\\'")}','${s.source}')"
           style="font-size:11px;padding:2px 8px;background:transparent;border:1px solid var(--border2);border-radius:5px;cursor:pointer;color:var(--text3)" title="Remove from config">✕ Remove</button>`
      : '';

    return `
      <tr class="server-row ${!s.enabled ? 'disabled-row' : ''} ${s.error ? 'error-row' : ''}"
          onclick="toggleDetail(${i})" title="Click to expand capabilities">
        <td>
          <div style="display:flex;align-items:center;gap:8px">
            <div><strong>${s.name}</strong>${disBadge}${dupeBadge}${srcBadge}</div>
            ${removeBtn}
          </div>
        </td>
        <td><span style="font-family:monospace;font-size:12px">${s.transport ?? '—'}</span></td>
        <td>${s.toolCount ?? 0}</td>
        <td>${fmt(s.tokenCount ?? 0)}</td>
        <td>${fmtCost(s.costPerTurn ?? 0)}</td>
        <td style="font-size:12px">${capNote}</td>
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

// ─── Remove server from config ────────────────────────────────────────────────

async function removeServer(name, source) {
  if (!confirm(`Remove "${name}" from your ${source === 'project' ? '.mcp.json' : 'Claude Desktop config'}?\n\nThis will remove it from the config file. Restart Claude to take effect.`)) return;
  try {
    const res  = await fetch('/api/config/remove', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serverName: name, source }),
    });
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    await loadServers();
  } catch (err) {
    alert(`Could not remove server: ${err.message}`);
  }
}

// ─── Load configured servers ─────────────────────────────────────────────────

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

    const capSummary = [
      server.toolCount     && `${server.toolCount} tools`,
      server.resourceCount && `${server.resourceCount} resources`,
      server.promptCount   && `${server.promptCount} prompts`,
    ].filter(Boolean).join(', ');

    status.textContent = server.error
      ? `⚠ ${server.name}: ${server.error}`
      : `✓ ${server.name} — ${capSummary} — ${fmt(server.tokenCount)} tokens`;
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

  if (!raw) { statusEl.textContent = 'Enter a website URL first.'; statusEl.className = 'status-msg err'; return; }

  const url = raw.startsWith('http') ? raw : `https://${raw}`;
  statusEl.innerHTML = '<span class="spinner"></span>&nbsp; Scanning all MCP paths…';
  statusEl.className = 'status-msg';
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

async function inspectFromScan(url) {
  $('urlInput').value = url;
  $('cmdInput').value = '';
  window.scrollTo({ top: 0, behavior: 'smooth' });
  await inspectServer();
}

// ─── Registry Browser ─────────────────────────────────────────────────────────

async function loadRegistry() {
  $('registryGrid').innerHTML = `<div class="empty" style="grid-column:1/-1"><span class="spinner"></span>&nbsp; Fetching official registry…</div>`;
  try {
    const res  = await fetch('/api/registry');
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    registryServers = data.servers ?? [];
    $('regCount').textContent = `(${registryServers.length} servers)`;
    renderRegistry();
  } catch (err) {
    $('registryGrid').innerHTML = `<div class="empty" style="grid-column:1/-1;color:var(--red)">Failed: ${err.message}</div>`;
  }
}

function renderRegistry() {
  const q        = ($('regSearch').value ?? '').toLowerCase();
  const filtered = registryServers.filter(s =>
    (s.title + ' ' + s.description).toLowerCase().includes(q)
  );

  if (!filtered.length) {
    $('registryGrid').innerHTML = `<div class="empty" style="grid-column:1/-1">No servers match "${q}"</div>`;
    return;
  }

  $('registryGrid').innerHTML = filtered.map((s) => {
    const idx         = registryServers.indexOf(s);
    const hasEndpoint = s.remoteUrl || s.command;
    const costHtml    = s._costBadge ?? '';
    const transport   = s.remoteUrl
      ? `🌐 ${s.remoteType ?? 'http'}`
      : s.command ? `📦 ${s.npmPackage ?? 'npm'}` : '';
    // Disable "Add to config" if we know it needs auth
    const needsAuth   = s._needsAuth === true;

    return `<div class="reg-card ${s._added ? 'added' : ''}" id="regcard-${idx}">
      <div class="reg-card-title">${s.title}</div>
      <div class="reg-card-desc">${s.description || 'No description.'}</div>
      <div class="reg-card-meta">
        ${transport ? `<span>${transport}</span>` : ''}
        ${s.version ? `<span>v${s.version}</span>` : ''}
      </div>
      <div class="reg-cost" id="regcost-${idx}">${costHtml}</div>
      <div class="reg-card-actions">
        ${hasEndpoint
          ? `<button class="btn-ghost btn-sm" onclick="previewRegistry(${idx})">Preview cost</button>`
          : `<span style="font-size:11px;color:var(--text3)">No public endpoint</span>`}
        ${hasEndpoint && !needsAuth
          ? `<button class="btn-ghost btn-sm" onclick="addFromRegistry(${idx})">+ Add to config</button>`
          : needsAuth
            ? `<span style="font-size:11px;color:var(--text3)" title="Add your API key in claude_desktop_config.json">🔒 Needs API key</span>`
            : ''}
        ${s.sourceUrl
          ? `<a href="${s.sourceUrl}" target="_blank" style="font-size:11px;color:var(--accent);margin-left:auto">GitHub →</a>`
          : ''}
      </div>
    </div>`;
  }).join('');
}

async function previewRegistry(idx) {
  const s      = registryServers[idx];
  const costEl = $(`regcost-${idx}`);
  costEl.innerHTML = '<span class="spinner"></span>&nbsp; Connecting…';

  try {
    const body = s.remoteUrl
      ? { remoteUrl: s.remoteUrl, name: s.title, model: getModel() }
      : { command: s.command.split(' ')[0], args: s.command.split(' ').slice(1), name: s.title, model: getModel() };

    const res    = await fetch('/api/registry/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const result = await res.json();

    if (result.error) {
      const isAuth = result.error.includes('401') || result.error.includes('403') || result.error.includes('auth');
      if (isAuth) {
        // Mark as needing auth — re-render card to replace "Add to config" with lock icon
        registryServers[idx] = { ...s, _needsAuth: true };
        costEl.innerHTML = `<span style="color:var(--yellow);font-size:12px">🔒 Requires API key — configure manually</span>`;
        renderRegistry();
      } else {
        costEl.innerHTML = `<span style="color:var(--red);font-size:12px">⚠ ${result.error}</span>`;
      }
      return;
    }

    const tokenPct = (result.tokenCount / CONTEXT_WINDOW) * 100;
    const badgeCls = tokenPct > 10 ? 'big' : 'ok';
    const badge    = `<span class="reg-cost-badge ${badgeCls}">${fmt(result.tokenCount)} tokens · ${fmtCost(result.costPerTurn)}/turn · ${result.toolCount} tools${result.resourceCount ? ` · ${result.resourceCount} resources` : ''}${result.promptCount ? ` · ${result.promptCount} prompts` : ''}</span>`;

    registryServers[idx] = { ...s, _costBadge: badge, tokenCount: result.tokenCount, toolCount: result.toolCount };
    costEl.innerHTML = badge;
  } catch (err) {
    costEl.innerHTML = `<span style="color:var(--red);font-size:12px">⚠ ${err.message}</span>`;
  }
}

async function addFromRegistry(idx) {
  const s = registryServers[idx];
  const serverConfig = s.remoteUrl
    ? { url: s.remoteUrl }
    : { command: s.command.split(' ')[0], args: s.command.split(' ').slice(1) };

  try {
    const res  = await fetch('/api/config/add', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ serverName: s.title, serverConfig, target: 'global' }) });
    const data = await res.json();
    if (data.error) throw new Error(data.error);

    registryServers[idx] = { ...s, _added: true };
    const card = $(`regcard-${idx}`);
    if (card) card.classList.add('added');
    await loadServers();
  } catch (err) {
    alert(`Could not add to config: ${err.message}`);
  }
}

// ─── Token Budget Optimizer ───────────────────────────────────────────────────

function applyBudget() {
  const budget    = parseInt($('budgetInput')?.value) || 20000;
  const total     = allServers.reduce((s, r) => s + (r.tokenCount ?? 0), 0);
  const pct       = Math.min((total / budget) * 100, 100);
  const statusEl  = $('budgetStatus');
  const barEl     = $('budgetBar');

  if (!statusEl || !barEl) return;

  barEl.style.width = pct + '%';
  barEl.className   = 'budget-fill' + (pct > 100 ? ' danger' : pct > 75 ? ' warn' : '');

  if (total === 0) {
    statusEl.textContent = 'Add servers above to see budget impact.';
    statusEl.style.color = '';
    return;
  }

  if (total <= budget) {
    statusEl.textContent = `✓ Under budget — ${fmt(total)} / ${fmt(budget)} tokens (${pct.toFixed(1)}% used)`;
    statusEl.style.color = 'var(--green)';
  } else {
    const over = total - budget;
    statusEl.textContent = `✗ Over budget by ${fmt(over)} tokens — reduce your MCP setup or increase limit`;
    statusEl.style.color = 'var(--red)';
  }
}

function optimizeBudget() {
  const budget = parseInt($('budgetInput')?.value) || 20000;
  const total  = allServers.reduce((s, r) => s + (r.tokenCount ?? 0), 0);

  if (total <= budget) { alert('✓ Already within your token budget!'); return; }

  const sorted   = [...allServers].sort((a, b) => (b.tokenCount ?? 0) - (a.tokenCount ?? 0));
  const toRemove = [];
  let running    = total;

  for (const s of sorted) {
    if (running <= budget) break;
    toRemove.push({ name: s.name, tokens: s.tokenCount ?? 0 });
    running -= s.tokenCount ?? 0;
  }

  const lines = toRemove.map(s => `  • ${s.name}  (${fmt(s.tokens)} tokens)`).join('\n');
  alert(
    `To fit within ${fmt(budget)} tokens, remove:\n\n${lines}\n\n` +
    `This would reduce usage from ${fmt(total)} → ${fmt(running)} tokens.`
  );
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

// ─── Wiring ───────────────────────────────────────────────────────────────────

$('modelSelect').addEventListener('change', () => {
  allServers = recalcCosts(allServers, getModel());
  renderTable(allServers);
});

$('regSearch').addEventListener('input', renderRegistry);
$('scanUrlInput').addEventListener('keydown', e => { if (e.key === 'Enter') scanWebsite(); });
$('urlInput').addEventListener('keydown',     e => { if (e.key === 'Enter') inspectServer(); });
$('cmdInput').addEventListener('keydown',     e => { if (e.key === 'Enter') inspectServer(); });

// Load on startup
loadServers();
loadRegistry();
