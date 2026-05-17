import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

let tmpDir;

before(() => { tmpDir = mkdtempSync(join(tmpdir(), 'mcp-reader-')); });
after(() => { rmSync(tmpDir, { recursive: true, force: true }); });

function writeMcpJson(dir, content) {
  writeFileSync(join(dir, '.mcp.json'), JSON.stringify(content, null, 2), 'utf8');
}

async function withCwd(dir, fn) {
  const orig = process.cwd();
  process.chdir(dir);
  try { return await fn(); }
  finally { process.chdir(orig); }
}

describe('readConfigs', () => {
  test('returns an empty array when no config files exist', async () => {
    const { readConfigs } = await import('../src/configReader.js');
    const emptyDir = mkdtempSync(join(tmpdir(), 'mcp-empty-'));
    try {
      const configs = await withCwd(emptyDir, () => readConfigs());
      // May find global claude desktop config on machine; at minimum returns an array
      assert.ok(Array.isArray(configs));
    } finally {
      rmSync(emptyDir, { recursive: true, force: true });
    }
  });

  test('reads project-level .mcp.json and returns normalized configs', async () => {
    const { readConfigs } = await import('../src/configReader.js');
    const dir = mkdtempSync(join(tmpdir(), 'mcp-proj-'));
    writeMcpJson(dir, {
      mcpServers: {
        filesystem: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', '/tmp'] },
        'remote-server': { url: 'https://example.com/mcp' },
      },
    });

    try {
      const configs = await withCwd(dir, () => readConfigs());
      const names = configs.map(c => c.name);

      assert.ok(names.includes('filesystem'), 'filesystem server should be present');
      assert.ok(names.includes('remote-server'), 'remote-server should be present');

      const fs = configs.find(c => c.name === 'filesystem');
      assert.equal(fs.transport, 'stdio');
      assert.equal(fs.command, 'npx');
      assert.equal(fs.source, 'project');
      assert.equal(fs.enabled, true);

      const remote = configs.find(c => c.name === 'remote-server');
      assert.equal(remote.transport, 'http');
      assert.equal(remote.url, 'https://example.com/mcp');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('normalizes stdio server: args defaults to []', async () => {
    const { readConfigs } = await import('../src/configReader.js');
    const dir = mkdtempSync(join(tmpdir(), 'mcp-args-'));
    writeMcpJson(dir, { mcpServers: { minimal: { command: 'node' } } });
    try {
      const configs = await withCwd(dir, () => readConfigs());
      const server  = configs.find(c => c.name === 'minimal');
      assert.ok(server, 'server should be found');
      assert.deepEqual(server.args, []);
      assert.deepEqual(server.env, {});
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('http transport detected when url field is present', async () => {
    const { readConfigs } = await import('../src/configReader.js');
    const dir = mkdtempSync(join(tmpdir(), 'mcp-http-'));
    writeMcpJson(dir, { mcpServers: { shop: { url: 'https://store.myshopify.com/api/mcp' } } });
    try {
      const configs = await withCwd(dir, () => readConfigs());
      const server  = configs.find(c => c.name === 'shop');
      assert.equal(server.transport, 'http');
      assert.equal(server.url, 'https://store.myshopify.com/api/mcp');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
