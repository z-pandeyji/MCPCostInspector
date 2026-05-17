import { test, describe, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';

// Mock the global fetch before importing registryClient
const MOCK_REGISTRY = {
  servers: [
    // Two versions of the same server — only the isLatest=true one should appear
    {
      server: { name: 'com.example/tool', title: 'Example Tool', description: 'A test MCP server', version: '1.0.0', remotes: [{ type: 'streamable-http', url: 'https://example.com/mcp' }] },
      _meta: { 'io.modelcontextprotocol.registry/official': { isLatest: false } },
    },
    {
      server: { name: 'com.example/tool', title: 'Example Tool', description: 'A test MCP server', version: '1.1.0', remotes: [{ type: 'streamable-http', url: 'https://example.com/mcp' }] },
      _meta: { 'io.modelcontextprotocol.registry/official': { isLatest: true } },
    },
    // Server with npm package only (no remote)
    {
      server: { name: 'com.acme/cli-tool', title: 'CLI Tool', description: 'A CLI-based server', version: '2.0.0', packages: [{ registryName: 'npm', name: '@acme/mcp-tool' }] },
      _meta: { 'io.modelcontextprotocol.registry/official': { isLatest: true } },
    },
    // Server with SSE remote (should be picked as fallback over streamable-http if none)
    {
      server: { name: 'com.legacy/sse', title: 'Legacy SSE', description: 'SSE-based server', version: '0.5.0', remotes: [{ type: 'sse', url: 'https://legacy.example.com/sse' }] },
      _meta: { 'io.modelcontextprotocol.registry/official': { isLatest: true } },
    },
  ],
};

describe('listRegistryServers', () => {
  beforeEach(() => {
    // Reset module cache by re-importing with fresh mock
    // Node test runner doesn't have full module reset, so we mock global fetch
    global.fetch = mock.fn(async () => ({
      ok: true,
      json: async () => MOCK_REGISTRY,
    }));
  });

  test('deduplicates by server name — keeps isLatest=true version only', async () => {
    // Clear cache by reimporting (use a cache-bust query)
    const mod = await import('../src/registryClient.js?t=' + Date.now());
    const servers = await mod.listRegistryServers();

    const exampleEntries = servers.filter(s => s.id === 'com.example/tool');
    assert.equal(exampleEntries.length, 1, 'Should only keep 1 entry for com.example/tool');
    assert.equal(exampleEntries[0].version, '1.1.0', 'Should keep the isLatest version');
  });

  test('normalizes remote URL from streamable-http remote', async () => {
    const mod = await import('../src/registryClient.js?t=' + Date.now() + 'a');
    const servers = await mod.listRegistryServers();
    const server = servers.find(s => s.id === 'com.example/tool');
    assert.equal(server.remoteUrl, 'https://example.com/mcp');
    assert.equal(server.remoteType, 'streamable-http');
  });

  test('normalizes npm package into command', async () => {
    const mod = await import('../src/registryClient.js?t=' + Date.now() + 'b');
    const servers = await mod.listRegistryServers();
    const server = servers.find(s => s.id === 'com.acme/cli-tool');
    assert.ok(server, 'CLI tool should exist');
    assert.equal(server.npmPackage, '@acme/mcp-tool');
    assert.equal(server.command, 'npx -y @acme/mcp-tool');
    assert.equal(server.remoteUrl, null);
  });

  test('falls back to SSE remote when no streamable-http available', async () => {
    const mod = await import('../src/registryClient.js?t=' + Date.now() + 'c');
    const servers = await mod.listRegistryServers();
    const server = servers.find(s => s.id === 'com.legacy/sse');
    assert.equal(server.remoteType, 'sse');
    assert.equal(server.remoteUrl, 'https://legacy.example.com/sse');
  });

  test('throws a readable error when registry is unreachable', async () => {
    global.fetch = mock.fn(async () => ({ ok: false, status: 503 }));
    const mod = await import('../src/registryClient.js?t=' + Date.now() + 'd');
    await assert.rejects(
      () => mod.listRegistryServers(),
      /Registry returned 503/
    );
  });
});
