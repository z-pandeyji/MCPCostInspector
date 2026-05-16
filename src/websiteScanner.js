/**
 * websiteScanner.js
 *
 * Detects whether a website has MCP / WebMCP enabled.
 * Works with pure HTTP — no browser needed.
 *
 * Detection strategy (in order):
 *  1. /.well-known/mcp.json        — emerging MCP discovery standard (SEP-1649)
 *  2. /.well-known/mcp             — capability advertisement endpoint
 *  3. /mcp                         — common Streamable HTTP endpoint (Shopify pattern)
 *  4. /api/mcp                     — common API-prefixed variant
 *  5. HTML <script> tags           — WebMCP client-side library detection
 *  6. HTTP Link headers            — rel="mcp" header (draft spec)
 */

const TIMEOUT_MS = 8_000;

const MCP_PATHS = [
  { path: '/.well-known/mcp.json',        label: 'Well-known MCP JSON (SEP-1649)' },
  { path: '/.well-known/mcp',             label: 'Well-known MCP endpoint' },
  { path: '/mcp',                         label: 'Standard /mcp endpoint' },
  { path: '/api/mcp',                     label: 'API-prefixed /api/mcp endpoint' },
  { path: '/sse',                         label: 'Legacy SSE endpoint' },
];

const WEBMCP_SCRIPT_PATTERNS = [
  /webmcp\.js/i,
  /web-mcp/i,
  /@webmcp\//i,
  /webmachinelearning\/webmcp/i,
];

function makeAbsolute(baseUrl, path) {
  const base = new URL(baseUrl);
  return `${base.protocol}//${base.host}${path}`;
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function probeEndpoint(url) {
  try {
    // Send an MCP initialize request — the real handshake
    const res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'mcp-cost-inspector', version: '1.0.0' },
        },
      }),
    });

    const contentType = res.headers.get('content-type') ?? '';
    const isMcp =
      res.status === 200 &&
      (contentType.includes('application/json') || contentType.includes('text/event-stream'));

    if (!isMcp) return { found: false, status: res.status, contentType };

    let serverInfo = null;
    try {
      const text = await res.text();
      // Strip SSE prefix if present
      const jsonStr = text.startsWith('data:') ? text.replace(/^data:\s*/m, '') : text;
      const json = JSON.parse(jsonStr);
      serverInfo = json?.result?.serverInfo ?? null;
    } catch { /* response may be streaming */ }

    return { found: true, status: res.status, contentType, serverInfo };
  } catch (err) {
    if (err.name === 'AbortError') return { found: false, error: 'timeout' };
    return { found: false, error: err.message };
  }
}

async function probeWellKnown(url) {
  try {
    const res = await fetchWithTimeout(url, { method: 'GET' });
    if (res.status !== 200) return { found: false, status: res.status };
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.includes('application/json')) return { found: false, status: res.status };
    const json = await res.json();
    return { found: true, data: json };
  } catch (err) {
    return { found: false, error: err.message };
  }
}

async function scanHtmlForWebMcp(siteUrl) {
  try {
    const res = await fetchWithTimeout(siteUrl, { method: 'GET' });
    const ct  = res.headers.get('content-type') ?? '';
    if (!ct.includes('text/html')) return { webmcpScript: false };

    const html = await res.text();

    // Check for WebMCP script tags
    const webmcpScript = WEBMCP_SCRIPT_PATTERNS.some(p => p.test(html));

    // Check for Link rel="mcp" header
    const linkHeader = res.headers.get('link') ?? '';
    const hasMcpLink = /rel=["']?mcp["']?/i.test(linkHeader);

    // Check for <meta name="mcp*"> tags
    const metaMcp = /<meta[^>]+name=["']mcp[^"']*["'][^>]*>/i.test(html);

    // Check for well-known path hints in HTML
    const wellKnownHint = html.includes('/.well-known/mcp');

    return { webmcpScript, hasMcpLink, metaMcp, wellKnownHint };
  } catch (err) {
    return { webmcpScript: false, error: err.message };
  }
}

export async function scanWebsite(siteUrl) {
  const base     = new URL(siteUrl);
  const hostname = base.hostname;
  const results  = {
    url: siteUrl,
    hostname,
    scannedAt: new Date().toISOString(),
    mcpEnabled: false,
    endpoints: [],
    webmcp: {},
    summary: '',
  };

  // 1. Probe each MCP path
  const endpointProbes = await Promise.all(
    MCP_PATHS.map(async ({ path, label }) => {
      const fullUrl = makeAbsolute(siteUrl, path);
      const probe   = path.includes('well-known') && !path.endsWith('mcp')
        ? await probeWellKnown(fullUrl)
        : await probeEndpoint(fullUrl);
      return { path, label, url: fullUrl, ...probe };
    })
  );

  results.endpoints = endpointProbes;

  // 2. Scan HTML for WebMCP
  results.webmcp = await scanHtmlForWebMcp(siteUrl);

  // 3. Determine overall result
  const activeMcp   = endpointProbes.filter(e => e.found);
  const hasWebMcp   = results.webmcp.webmcpScript || results.webmcp.hasMcpLink || results.webmcp.metaMcp;
  results.mcpEnabled = activeMcp.length > 0 || hasWebMcp;

  if (activeMcp.length > 0) {
    const labels = activeMcp.map(e => e.label).join(', ');
    results.summary = `MCP detected via: ${labels}`;
  } else if (hasWebMcp) {
    results.summary = 'WebMCP client-side library detected in page HTML';
  } else {
    results.summary = 'No MCP endpoints or WebMCP script found on this site';
  }

  return results;
}
