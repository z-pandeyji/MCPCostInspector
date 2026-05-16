import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';

const TIMEOUT_MS = 10_000;

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`Timeout after ${ms / 1000}s connecting to "${label}"`)), ms)
    ),
  ]);
}

async function tryStreamableHttp(url) {
  const client = new Client(
    { name: 'mcp-cost-inspector', version: '1.0.0' },
    { capabilities: {} }
  );
  const transport = new StreamableHTTPClientTransport(new URL(url));
  await withTimeout(client.connect(transport), TIMEOUT_MS, url);
  return client;
}

async function trySSE(url) {
  const client = new Client(
    { name: 'mcp-cost-inspector', version: '1.0.0' },
    { capabilities: {} }
  );
  const transport = new SSEClientTransport(new URL(url));
  await withTimeout(client.connect(transport), TIMEOUT_MS, url);
  return client;
}

export async function fetchTools(serverConfig) {
  let client;

  if (serverConfig.transport === 'http') {
    // Try Streamable HTTP first (modern), fall back to SSE (legacy)
    try {
      client = await tryStreamableHttp(serverConfig.url);
    } catch {
      client = await trySSE(serverConfig.url);
    }
  } else {
    client = new Client(
      { name: 'mcp-cost-inspector', version: '1.0.0' },
      { capabilities: {} }
    );
    const transport = new StdioClientTransport({
      command: serverConfig.command,
      args: serverConfig.args ?? [],
      env: { ...process.env, ...(serverConfig.env ?? {}) },
    });
    await withTimeout(client.connect(transport), TIMEOUT_MS, serverConfig.name);
  }

  try {
    const result = await client.listTools();
    await client.close();
    return result.tools ?? [];
  } catch (err) {
    try { await client.close(); } catch { /* ignore */ }
    throw err;
  }
}
