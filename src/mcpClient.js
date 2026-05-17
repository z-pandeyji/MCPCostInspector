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

async function connectClient(serverConfig) {
  const client = new Client(
    { name: 'mcp-cost-inspector', version: '1.0.0' },
    { capabilities: {} }
  );

  if (serverConfig.transport === 'http') {
    // Try Streamable HTTP first, fall back to SSE
    try {
      const transport = new StreamableHTTPClientTransport(new URL(serverConfig.url));
      await withTimeout(client.connect(transport), TIMEOUT_MS, serverConfig.name);
    } catch {
      const sseClient = new Client(
        { name: 'mcp-cost-inspector', version: '1.0.0' },
        { capabilities: {} }
      );
      const transport = new SSEClientTransport(new URL(serverConfig.url));
      await withTimeout(sseClient.connect(transport), TIMEOUT_MS, serverConfig.name);
      return sseClient;
    }
  } else {
    const transport = new StdioClientTransport({
      command: serverConfig.command,
      args: serverConfig.args ?? [],
      env: { ...process.env, ...(serverConfig.env ?? {}) },
    });
    await withTimeout(client.connect(transport), TIMEOUT_MS, serverConfig.name);
  }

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
