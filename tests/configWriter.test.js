import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

// We need to test with real temp files
// configWriter uses process.cwd() for project target and a platform path for global
// We'll test the project target (easier to control)

let tmpDir;

before(() => {
  tmpDir = mkdtempSync(join(tmpdir(), 'mcp-test-'));
});

after(() => {
  rmSync(tmpDir, { recursive: true, force: true });
});

// Helper: write a minimal .mcp.json in tmpDir
function writeMcpJson(content) {
  writeFileSync(join(tmpDir, '.mcp.json'), JSON.stringify(content, null, 2), 'utf8');
}

function readMcpJson() {
  return JSON.parse(readFileSync(join(tmpDir, '.mcp.json'), 'utf8'));
}

// Temporarily change cwd so configWriter writes to our temp dir
async function withCwd(dir, fn) {
  const orig = process.cwd();
  process.chdir(dir);
  try { return await fn(); }
  finally { process.chdir(orig); }
}

describe('addServerToConfig (project target)', () => {
  test('creates .mcp.json when it does not exist', async () => {
    const { addServerToConfig } = await import('../src/configWriter.js');
    const newDir = mkdtempSync(join(tmpdir(), 'mcp-new-'));
    try {
      await withCwd(newDir, () =>
        addServerToConfig('my-server', { command: 'npx', args: ['-y', 'my-pkg'] }, 'project')
      );
      const data = JSON.parse(readFileSync(join(newDir, '.mcp.json'), 'utf8'));
      assert.ok(data.mcpServers['my-server']);
      assert.equal(data.mcpServers['my-server'].command, 'npx');
    } finally {
      rmSync(newDir, { recursive: true, force: true });
    }
  });

  test('adds to existing mcpServers without overwriting others', async () => {
    const { addServerToConfig } = await import('../src/configWriter.js');
    writeMcpJson({ mcpServers: { existing: { command: 'node', args: [] } } });

    await withCwd(tmpDir, () =>
      addServerToConfig('new-server', { url: 'https://example.com/mcp' }, 'project')
    );

    const data = readMcpJson();
    assert.ok(data.mcpServers['existing'], 'existing server should still be present');
    assert.ok(data.mcpServers['new-server'], 'new server should be added');
    assert.equal(data.mcpServers['new-server'].url, 'https://example.com/mcp');
  });

  test('overwrites a server with the same name', async () => {
    const { addServerToConfig } = await import('../src/configWriter.js');
    writeMcpJson({ mcpServers: { 'my-server': { command: 'old', args: [] } } });

    await withCwd(tmpDir, () =>
      addServerToConfig('my-server', { command: 'new', args: ['--flag'] }, 'project')
    );

    const data = readMcpJson();
    assert.equal(data.mcpServers['my-server'].command, 'new');
  });

  test('returns the file path', async () => {
    const { addServerToConfig } = await import('../src/configWriter.js');
    await withCwd(tmpDir, () => {
      const result = addServerToConfig('s', { url: 'x' }, 'project');
      assert.ok(result.path.endsWith('.mcp.json'));
    });
  });
});

describe('removeServerFromConfig (project target)', () => {
  test('removes an existing server', async () => {
    const { removeServerFromConfig } = await import('../src/configWriter.js');
    writeMcpJson({ mcpServers: { 'to-remove': { command: 'npx' }, 'keep': { command: 'node' } } });

    await withCwd(tmpDir, () => removeServerFromConfig('to-remove', 'project'));

    const data = readMcpJson();
    assert.ok(!data.mcpServers['to-remove'], 'removed server should be gone');
    assert.ok(data.mcpServers['keep'], 'other server should remain');
  });

  test('throws when server does not exist in config', async () => {
    const { removeServerFromConfig } = await import('../src/configWriter.js');
    writeMcpJson({ mcpServers: { other: { command: 'node' } } });

    await withCwd(tmpDir, () => {
      assert.throws(
        () => removeServerFromConfig('nonexistent', 'project'),
        /not found in config/
      );
    });
  });

  test('throws when config file does not exist', async () => {
    const { removeServerFromConfig } = await import('../src/configWriter.js');
    const emptyDir = mkdtempSync(join(tmpdir(), 'mcp-empty-'));
    try {
      await withCwd(emptyDir, () => {
        assert.throws(
          () => removeServerFromConfig('any', 'project'),
          /not found/
        );
      });
    } finally {
      rmSync(emptyDir, { recursive: true, force: true });
    }
  });
});
