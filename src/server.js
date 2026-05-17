import express from 'express';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readConfigs } from './configReader.js';
import { fetchCapabilities } from './mcpClient.js';
import {
  countToolTokens,
  countCapabilityTokens,
  calculateCost,
  findDuplicates,
  CONTEXT_WINDOW,
} from './costAnalyzer.js';
import { generateReport } from './reportRenderer.js';
import { scanWebsite } from './websiteScanner.js';
import { listRegistryServers } from './registryClient.js';
import { addServerToConfig } from './configWriter.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

async function analyzeServer(config, model) {
  try {
    const capabilities = await fetchCapabilities(config);
    const breakdown    = countCapabilityTokens(capabilities);
    const tokenCount   = breakdown.total;

    return {
      ...config,
      toolCount:     capabilities.tools.length,
      resourceCount: capabilities.resources.length,
      promptCount:   capabilities.prompts.length,
      tokenCount,
      tokenBreakdown: breakdown,
      costPerTurn:   calculateCost(tokenCount, model),
      tools:     capabilities.tools.map(t => ({ name: t.name, tokenCount: countToolTokens(t) })),
      resources: capabilities.resources.map(r => ({ name: r.name ?? r.uri, tokenCount: countToolTokens(r) })),
      prompts:   capabilities.prompts.map(p => ({ name: p.name, tokenCount: countToolTokens(p) })),
      duplicates: [],
      error: null,
    };
  } catch (err) {
    return {
      ...config,
      toolCount: 0, resourceCount: 0, promptCount: 0,
      tokenCount: 0, tokenBreakdown: { toolTokens: 0, resourceTokens: 0, promptTokens: 0, total: 0 },
      costPerTurn: 0,
      tools: [], resources: [], prompts: [],
      duplicates: [],
      error: err.message,
    };
  }
}

export function startServer(port = 4000) {
  const app = express();
  app.use(express.json());
  app.use(express.static(join(__dirname, '..', 'public')));

  // GET /api/servers — analyze all configured servers
  app.get('/api/servers', async (req, res) => {
    const model   = req.query.model ?? 'claude-sonnet-4-6';
    const configs = readConfigs();
    const servers = await Promise.all(configs.map(c => analyzeServer(c, model)));

    const dupeMap = findDuplicates(servers);
    for (const server of servers) {
      server.duplicates = (server.tools ?? [])
        .filter(t => dupeMap.has(t.name))
        .map(t => t.name);
    }

    const totalTokens = servers.reduce((s, r) => s + r.tokenCount, 0);

    res.json({
      servers,
      totals: {
        toolCount:      servers.reduce((s, r) => s + r.toolCount, 0),
        resourceCount:  servers.reduce((s, r) => s + r.resourceCount, 0),
        promptCount:    servers.reduce((s, r) => s + r.promptCount, 0),
        tokenCount:     totalTokens,
        costPerTurn:    servers.reduce((s, r) => s + r.costPerTurn, 0),
        contextWindowPct: parseFloat(((totalTokens / CONTEXT_WINDOW) * 100).toFixed(1)),
      },
    });
  });

  // POST /api/inspect — inspect a single server by URL or command
  app.post('/api/inspect', async (req, res) => {
    const { url, command, args = [], name } = req.body;
    const model = req.body.model ?? req.query.model ?? 'claude-sonnet-4-6';

    if (!url && !command) return res.status(400).json({ error: 'Provide a url or command' });

    const config = url
      ? { name: name || new URL(url).hostname, transport: 'http', url, source: 'manual', enabled: true }
      : { name: name || command, transport: 'stdio', command, args, env: {}, source: 'manual', enabled: true };

    res.json(await analyzeServer(config, model));
  });

  // POST /api/scan — detect if a website has MCP / WebMCP
  app.post('/api/scan', async (req, res) => {
    const { url } = req.body;
    if (!url) return res.status(400).json({ error: 'Provide a url to scan' });
    try {
      res.json(await scanWebsite(url));
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // GET /api/registry — list official MCP registry servers (cached 5 min)
  app.get('/api/registry', async (req, res) => {
    try {
      res.json({ servers: await listRegistryServers() });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // POST /api/registry/preview — connect to a registry server and return token cost
  app.post('/api/registry/preview', async (req, res) => {
    const { remoteUrl, command, args = [], name } = req.body;
    const model = req.body.model ?? 'claude-sonnet-4-6';

    if (!remoteUrl && !command) return res.status(400).json({ error: 'Provide remoteUrl or command' });

    const config = remoteUrl
      ? { name: name || new URL(remoteUrl).hostname, transport: 'http', url: remoteUrl, source: 'registry', enabled: true }
      : { name: name || command, transport: 'stdio', command, args, env: {}, source: 'registry', enabled: true };

    res.json(await analyzeServer(config, model));
  });

  // POST /api/config/add — write a server entry to claude_desktop_config.json or .mcp.json
  app.post('/api/config/add', (req, res) => {
    const { serverName, serverConfig, target = 'global' } = req.body;
    if (!serverName || !serverConfig) return res.status(400).json({ error: 'serverName and serverConfig are required' });
    try {
      const result = addServerToConfig(serverName, serverConfig, target);
      res.json({ success: true, path: result.path });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // POST /api/report — generate and save HTML report
  app.post('/api/report', (req, res) => {
    const { servers, model } = req.body;
    try {
      res.json({ path: generateReport(servers ?? [], model) });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  return new Promise(resolve => app.listen(port, resolve));
}
