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

function newClient() {
  return new Client(
    { name: 'mcp-cost-inspector', version: '1.0.0' },
    { capabilities: {} }
  );
}

async function tryHttp(url, name) {
  // Streamable HTTP first, fall back to SSE
  try {
    const client    = newClient();
    const transport = new StreamableHTTPClientTransport(new URL(url));
    await withTimeout(client.connect(transport), TIMEOUT_MS, name);
    return client;
  } catch (err1) {
    try {
      const sseClient = newClient();
      const transport = new SSEClientTransport(new URL(url));
      await withTimeout(sseClient.connect(transport), TIMEOUT_MS, name);
      return sseClient;
    } catch (err2) {
      // Surface the more informative of the two errors
      const msg1 = String(err1?.message ?? err1);
      const msg2 = String(err2?.message ?? err2);
      throw new Error(msg1.length > msg2.length ? msg1 : msg2);
    }
  }
}

async function connectClient(serverConfig) {
  if (serverConfig.transport === 'http') {
    try {
      return await tryHttp(serverConfig.url, serverConfig.name);
    } catch (err) {
      // Auto-retry common MCP paths if the URL was a bare domain
      // (registry servers often list base URLs that don't speak MCP at the root)
      const msg = String(err?.message ?? err);
      const looksLikeWrongPath = /Invalid content type|wrong content type|<!DOCTYPE|<html|POSTing to endpoint|404|Not Found/i.test(msg);
      const u      = new URL(serverConfig.url);
      const noPath = u.pathname === '' || u.pathname === '/';
      if (looksLikeWrongPath && noPath) {
        // Try common MCP paths in order — first one that connects wins
        const fallbackPaths = ['/mcp', '/api/mcp', '/api/ucp/mcp', '/sse'];
        for (const path of fallbackPaths) {
          try {
            return await tryHttp(`${u.protocol}//${u.host}${path}`, serverConfig.name);
          } catch { /* try next */ }
        }
      }
      throw err;
    }
  }

  const client    = newClient();
  const transport = new StdioClientTransport({
    command: serverConfig.command,
    args:    serverConfig.args ?? [],
    env:     { ...process.env, ...(serverConfig.env ?? {}) },
  });
  await withTimeout(client.connect(transport), TIMEOUT_MS, serverConfig.name);
  return client;
}

// Full capability scan — Tools + Resources + Prompts
// All three capability types load into the context window on every turn
export async function fetchCapabilities(serverConfig) {
  const client = await connectClient(serverConfig);
  try {
    const [toolsRes, resourcesRes, promptsRes] = await Promise.allSettled([
      client.listTools(),
      client.listResources(),
      client.listPrompts(),
    ]);
    await client.close();
    return {
      tools:     toolsRes.status     === 'fulfilled' ? (toolsRes.value.tools     ?? []) : [],
      resources: resourcesRes.status === 'fulfilled' ? (resourcesRes.value.resources ?? []) : [],
      prompts:   promptsRes.status   === 'fulfilled' ? (promptsRes.value.prompts  ?? []) : [],
    };
  } catch (err) {
    try { await client.close(); } catch { /* ignore */ }
    throw err;
  }
}

// Backward-compat wrapper
export async function fetchTools(serverConfig) {
  const cap = await fetchCapabilities(serverConfig);
  return cap.tools;
}
