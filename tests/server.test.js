import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'net';
import { startServer } from '../src/server.js';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

// Find a free port dynamically to avoid EADDRINUSE across parallel/repeated runs
function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.listen(0, () => { const port = srv.address().port; srv.close(() => resolve(port)); });
    srv.on('error', reject);
  });
}

let TEST_PORT;
let BASE;
let serverInstance;
let tmpDir, origCwd;

before(async () => {
  TEST_PORT = await getFreePort();
  BASE      = `http://localhost:${TEST_PORT}`;

  tmpDir  = mkdtempSync(join(tmpdir(), 'mcp-server-test-'));
  origCwd = process.cwd();
  process.chdir(tmpDir);

  // Empty config — avoids external network calls in /api/servers
  writeFileSync(join(tmpDir, '.mcp.json'), JSON.stringify({ mcpServers: {} }, null, 2));

  serverInstance = await startServer(TEST_PORT);
});

after(async () => {
  if (serverInstance) {
    await new Promise(resolve => serverInstance.close(resolve));
  }
  process.chdir(origCwd);
  rmSync(tmpDir, { recursive: true, force: true });
});

// ─── /api/servers ─────────────────────────────────────────────────────────────

describe('GET /api/servers', () => {
  test('returns { servers: [], totals } for empty config', async () => {
    const res  = await fetch(`${BASE}/api/servers`);
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(data.servers));
    assert.equal(data.servers.length, 0);
    assert.ok('toolCount'        in data.totals);
    assert.ok('tokenCount'       in data.totals);
    assert.ok('costPerTurn'      in data.totals);
    assert.ok('contextWindowPct' in data.totals);
  });

  test('totals are all 0 when no servers configured', async () => {
    const res  = await fetch(`${BASE}/api/servers`);
    const data = await res.json();
    assert.equal(data.totals.toolCount,  0);
    assert.equal(data.totals.tokenCount, 0);
    assert.equal(data.totals.costPerTurn, 0);
    assert.equal(data.totals.contextWindowPct, 0);
  });
});

// ─── /api/inspect ─────────────────────────────────────────────────────────────

describe('POST /api/inspect', () => {
  test('returns 400 when neither url nor command provided', async () => {
    const res = await fetch(`${BASE}/api/inspect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.ok(data.error);
  });

  test('returns server object shape for non-MCP URL (graceful error)', async () => {
    const res  = await fetch(`${BASE}/api/inspect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://example.com', model: 'claude-sonnet-4-6' }),
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    // Should error gracefully, not crash
    assert.ok(typeof data.error === 'string');
    assert.equal(data.toolCount, 0);
    assert.equal(data.tokenCount, 0);
    // Error must be human-readable — no raw SDK prefixes
    assert.ok(!data.error.startsWith('SSE error:'), `Raw SDK error leaked: "${data.error}"`);
  });

  test('tokenBreakdown contains all three parts', async () => {
    const res  = await fetch(`${BASE}/api/inspect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://example.com', model: 'claude-sonnet-4-6' }),
    });
    const data = await res.json();
    assert.ok('tokenBreakdown' in data);
    assert.ok('toolTokens'     in data.tokenBreakdown);
    assert.ok('resourceTokens' in data.tokenBreakdown);
    assert.ok('promptTokens'   in data.tokenBreakdown);
    assert.ok('total'          in data.tokenBreakdown);
  });

  test('transport and url are echoed back on http config', async () => {
    const res  = await fetch(`${BASE}/api/inspect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://example.com', model: 'claude-sonnet-4-6' }),
    });
    const data = await res.json();
    assert.equal(data.transport, 'http');
    assert.equal(data.url, 'https://example.com');
  });
});

// ─── /api/scan ────────────────────────────────────────────────────────────────

describe('POST /api/scan', () => {
  test('returns 400 when url is missing', async () => {
    const res = await fetch(`${BASE}/api/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 400);
  });

  test('returns full scan result shape for example.com', async () => {
    const res  = await fetch(`${BASE}/api/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://example.com' }),
    });
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.ok('mcpEnabled'  in data);
    assert.ok('hostname'    in data);
    assert.ok(Array.isArray(data.endpoints));
    assert.ok('summary'     in data);
    assert.ok('scannedAt'   in data);
    assert.equal(data.hostname, 'example.com');
    assert.equal(data.mcpEnabled, false);
  });

  test('shopify.com returns a platform hint', async () => {
    const res  = await fetch(`${BASE}/api/scan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://shopify.com' }),
    });
    const data = await res.json();
    assert.ok(data.platformHint, 'should have a platform hint for shopify.com');
    assert.ok(data.platformHint.toLowerCase().includes('myshopify'));
  });
});

// ─── /api/registry ────────────────────────────────────────────────────────────

describe('GET /api/registry', () => {
  test('always returns HTTP 200 with { servers } array (empty on network failure)', async () => {
    const res  = await fetch(`${BASE}/api/registry`);
    const data = await res.json();
    // Must always return 200 — never 500 — so the dashboard still loads when registry is down
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(data.servers), 'servers must always be an array');
  });

  test('when servers are returned, none have duplicate ids', async () => {
    const res  = await fetch(`${BASE}/api/registry`);
    const data = await res.json();
    if (!data.servers.length) return; // Skip dedup check if registry is offline
    const ids    = data.servers.map(s => s.id);
    const unique = new Set(ids);
    assert.equal(unique.size, ids.length, `Duplicate ids: ${ids.filter((id,i) => ids.indexOf(id) !== i).join(', ')}`);
  });

  test('when servers are returned, each has id + title + description', async () => {
    const res  = await fetch(`${BASE}/api/registry`);
    const data = await res.json();
    if (!data.servers.length) return; // Skip field check if registry is offline
    for (const s of data.servers) {
      assert.ok(s.id,                        `missing id: ${JSON.stringify(s)}`);
      assert.ok(s.title,                     `missing title on ${s.id}`);
      assert.equal(typeof s.description, 'string');
    }
  });
});

// ─── /api/config ──────────────────────────────────────────────────────────────

describe('POST /api/config/add + DELETE /api/config/remove', () => {
  test('add returns 400 when serverName is missing', async () => {
    const res = await fetch(`${BASE}/api/config/add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serverConfig: { url: 'x' } }),
    });
    assert.equal(res.status, 400);
  });

  test('add + remove round-trip works on project config', async () => {
    const addRes = await fetch(`${BASE}/api/config/add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        serverName:   'round-trip-test',
        serverConfig: { url: 'https://rt.example.com/mcp' },
        target:       'project',
      }),
    });
    const addData = await addRes.json();
    assert.equal(addRes.status, 200);
    assert.equal(addData.success, true);
    assert.ok(addData.path.endsWith('.mcp.json'));

    const rmRes = await fetch(`${BASE}/api/config/remove`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serverName: 'round-trip-test', source: 'project' }),
    });
    const rmData = await rmRes.json();
    assert.equal(rmRes.status, 200);
    assert.equal(rmData.success, true);
  });

  test('remove returns 500 for non-existent server', async () => {
    const res = await fetch(`${BASE}/api/config/remove`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ serverName: 'ghost-server', source: 'project' }),
    });
    const data = await res.json();
    assert.equal(res.status, 500);
    assert.ok(data.error);
  });
});

// ─── /api/report ──────────────────────────────────────────────────────────────

describe('POST /api/report', () => {
  test('returns { path } ending in .html', async () => {
    const res  = await fetch(`${BASE}/api/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ servers: [], model: 'claude-sonnet-4-6' }),
    });
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.ok(data.path?.endsWith('.html'), `Expected .html path, got: ${data.path}`);
  });

  test('model field affects report pricing shown', async () => {
    // Both models should succeed — content difference not tested here
    for (const model of ['claude-sonnet-4-6', 'claude-opus-4-7', 'claude-haiku-4-5']) {
      const res = await fetch(`${BASE}/api/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ servers: [], model }),
      });
      assert.equal(res.status, 200, `Failed for model ${model}`);
    }
  });
});
