import { test, describe, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';

function makeFetchMock(responses) {
  // responses: Map<url-substring, { status, contentType, body }>
  return mock.fn(async (url) => {
    for (const [key, cfg] of Object.entries(responses)) {
      if (url.includes(key)) {
        return {
          ok: cfg.status === 200,
          status: cfg.status ?? 200,
          headers: {
            get: (h) => h.toLowerCase() === 'content-type' ? (cfg.contentType ?? 'text/html') : null,
          },
          text: async () => cfg.body ?? '',
          json: async () => JSON.parse(cfg.body ?? '{}'),
        };
      }
    }
    // Default: 404
    return {
      ok: false, status: 404,
      headers: { get: () => null },
      text: async () => '',
      json: async () => ({}),
    };
  });
}

describe('scanWebsite', () => {
  test('returns mcpEnabled:false for a plain HTML site with no MCP', async () => {
    global.fetch = makeFetchMock({
      'example.com': { status: 200, contentType: 'text/html', body: '<html><body>Hello</body></html>' },
    });
    const { scanWebsite } = await import('../src/websiteScanner.js?t=' + Date.now());
    const result = await scanWebsite('https://example.com');

    assert.equal(result.mcpEnabled, false);
    assert.equal(result.hostname, 'example.com');
    assert.ok(result.endpoints.every(e => !e.found), 'no endpoints should be found');
  });

  test('detects WebMCP script tag in HTML', async () => {
    global.fetch = makeFetchMock({
      'webmcp.dev': {
        status: 200, contentType: 'text/html',
        body: '<html><head><script src="https://cdn.example.com/webmcp.js"></script></head></html>',
      },
    });
    const { scanWebsite } = await import('../src/websiteScanner.js?t=' + Date.now() + 'a');
    const result = await scanWebsite('https://webmcp.dev');

    assert.equal(result.mcpEnabled, true);
    assert.equal(result.webmcp.webmcpScript, true);
    assert.ok(result.summary.includes('WebMCP'));
  });

  test('detects live /mcp endpoint that responds to MCP initialize', async () => {
    const mcpResponse = JSON.stringify({
      jsonrpc: '2.0', id: 1,
      result: { protocolVersion: '2024-11-05', capabilities: {}, serverInfo: { name: 'test-server', version: '1.0.0' } },
    });

    global.fetch = makeFetchMock({
      '/mcp': { status: 200, contentType: 'application/json', body: mcpResponse },
      'store.example.com': { status: 200, contentType: 'text/html', body: '<html/>' },
    });

    const { scanWebsite } = await import('../src/websiteScanner.js?t=' + Date.now() + 'b');
    const result = await scanWebsite('https://store.example.com');

    const mcpEndpoint = result.endpoints.find(e => e.path === '/mcp');
    assert.ok(mcpEndpoint?.found, '/mcp endpoint should be detected');
    assert.equal(result.mcpEnabled, true);
    assert.equal(mcpEndpoint.serverInfo?.name, 'test-server');
  });

  test('returns platform hint for shopify.com', async () => {
    global.fetch = makeFetchMock({
      'shopify.com': { status: 200, contentType: 'text/html', body: '<html/>' },
    });
    const { scanWebsite } = await import('../src/websiteScanner.js?t=' + Date.now() + 'c');
    const result = await scanWebsite('https://shopify.com');

    assert.equal(result.mcpEnabled, false);
    assert.ok(result.platformHint, 'should have a platform hint');
    assert.ok(result.platformHint.toLowerCase().includes('myshopify'));
  });

  test('result always contains scannedAt ISO timestamp', async () => {
    global.fetch = makeFetchMock({});
    const { scanWebsite } = await import('../src/websiteScanner.js?t=' + Date.now() + 'd');
    const result = await scanWebsite('https://anything.com');
    assert.ok(result.scannedAt);
    assert.doesNotThrow(() => new Date(result.scannedAt));
  });

  test('probes exactly the expected MCP paths', async () => {
    global.fetch = makeFetchMock({});
    const { scanWebsite } = await import('../src/websiteScanner.js?t=' + Date.now() + 'e');
    const result = await scanWebsite('https://check.example.com');

    const paths = result.endpoints.map(e => e.path);
    assert.ok(paths.includes('/.well-known/mcp.json'));
    assert.ok(paths.includes('/mcp'));
    assert.ok(paths.includes('/api/mcp'));
    assert.ok(paths.includes('/api/ucp/mcp'));  // Shopify
    assert.ok(paths.includes('/sse'));
  });
});
