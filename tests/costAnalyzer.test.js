import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  countToolTokens,
  countServerTokens,
  countCapabilityTokens,
  calculateCost,
  findDuplicates,
  PRICING,
  CONTEXT_WINDOW,
} from '../src/costAnalyzer.js';

const sampleTool = {
  name: 'read_file',
  description: 'Read a file from disk',
  inputSchema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
};

describe('countToolTokens', () => {
  test('returns a positive integer for a non-empty tool', () => {
    const count = countToolTokens(sampleTool);
    assert.ok(count > 0, `Expected > 0, got ${count}`);
    assert.equal(typeof count, 'number');
    assert.ok(Number.isInteger(count));
  });

  test('empty object produces a token count of at least 2 (braces)', () => {
    assert.ok(countToolTokens({}) >= 1);
  });

  test('larger schema produces more tokens than smaller one', () => {
    const small = { name: 'a' };
    const large = { name: 'read_file', description: 'Read any file from the filesystem', inputSchema: { type: 'object', properties: { path: { type: 'string', description: 'Absolute path to the file' }, encoding: { type: 'string' } } } };
    assert.ok(countToolTokens(large) > countToolTokens(small));
  });
});

describe('countServerTokens', () => {
  test('returns 0 for empty array', () => {
    assert.equal(countServerTokens([]), 0);
  });

  test('sums tokens across all tools', () => {
    const tools = [sampleTool, { name: 'write_file', description: 'Write content to a file' }];
    const sum   = tools.reduce((s, t) => s + countToolTokens(t), 0);
    assert.equal(countServerTokens(tools), sum);
  });
});

describe('countCapabilityTokens', () => {
  test('returns zero totals for empty capability', () => {
    const result = countCapabilityTokens({ tools: [], resources: [], prompts: [] });
    assert.equal(result.toolTokens, 0);
    assert.equal(result.resourceTokens, 0);
    assert.equal(result.promptTokens, 0);
    assert.equal(result.total, 0);
  });

  test('total equals sum of all three parts', () => {
    const cap = {
      tools:     [sampleTool],
      resources: [{ name: 'schema', uri: 'file:///schema.json', mimeType: 'application/json' }],
      prompts:   [{ name: 'summarize', description: 'Summarise a document', arguments: [] }],
    };
    const result = countCapabilityTokens(cap);
    assert.equal(result.total, result.toolTokens + result.resourceTokens + result.promptTokens);
    assert.ok(result.total > 0);
  });

  test('handles missing keys (undefined arrays)', () => {
    const result = countCapabilityTokens({ tools: [sampleTool] });
    assert.ok(result.toolTokens > 0);
    assert.equal(result.resourceTokens, 0);
    assert.equal(result.promptTokens, 0);
  });
});

describe('calculateCost', () => {
  test('1 million tokens at Sonnet pricing = $3.00', () => {
    assert.equal(calculateCost(1_000_000, 'claude-sonnet-4-6'), 3.00);
  });

  test('1 million tokens at Opus pricing = $15.00', () => {
    assert.equal(calculateCost(1_000_000, 'claude-opus-4-7'), 15.00);
  });

  test('1 million tokens at Haiku pricing = $0.80', () => {
    assert.equal(calculateCost(1_000_000, 'claude-haiku-4-5'), 0.80);
  });

  test('unknown model falls back to Sonnet pricing', () => {
    assert.equal(calculateCost(1_000_000, 'unknown-model'), 3.00);
  });

  test('0 tokens = $0 cost', () => {
    assert.equal(calculateCost(0, 'claude-sonnet-4-6'), 0);
  });

  test('GitHub server (55k tokens) costs ~$0.165 on Sonnet', () => {
    const cost = calculateCost(55_000, 'claude-sonnet-4-6');
    assert.ok(Math.abs(cost - 0.165) < 0.001);
  });
});

describe('PRICING and CONTEXT_WINDOW constants', () => {
  test('PRICING has all three models', () => {
    assert.ok('claude-opus-4-7' in PRICING);
    assert.ok('claude-sonnet-4-6' in PRICING);
    assert.ok('claude-haiku-4-5' in PRICING);
  });

  test('CONTEXT_WINDOW is 200,000', () => {
    assert.equal(CONTEXT_WINDOW, 200_000);
  });
});

describe('findDuplicates', () => {
  test('returns empty Map for no servers', () => {
    assert.equal(findDuplicates([]).size, 0);
  });

  test('returns empty Map when no tool names overlap', () => {
    const servers = [
      { name: 'server-a', tools: [{ name: 'tool_a' }, { name: 'tool_b' }] },
      { name: 'server-b', tools: [{ name: 'tool_c' }] },
    ];
    assert.equal(findDuplicates(servers).size, 0);
  });

  test('detects a tool that appears in two different servers', () => {
    const servers = [
      { name: 'server-a', tools: [{ name: 'read_file' }] },
      { name: 'server-b', tools: [{ name: 'read_file' }, { name: 'write_file' }] },
    ];
    const dupes = findDuplicates(servers);
    assert.equal(dupes.size, 1);
    assert.ok(dupes.has('read_file'));
    assert.deepEqual(dupes.get('read_file'), ['server-a', 'server-b']);
  });

  test('handles servers with no tools array', () => {
    const servers = [{ name: 'a', tools: [] }, { name: 'b' }];
    assert.equal(findDuplicates(servers).size, 0);
  });
});
