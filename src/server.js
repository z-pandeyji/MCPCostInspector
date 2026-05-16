import express from 'express';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readConfigs } from './configReader.js';
import { fetchTools } from './mcpClient.js';
import {
  countToolTokens,
  countServerTokens,
  calculateCost,
  findDuplicates,
  CONTEXT_WINDOW,
} from './costAnalyzer.js';
import { generateReport } from './reportRenderer.js';
import { scanWebsite } from './websiteScanner.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

async function analyzeServer(config, model) {
  try {
    const tools = await fetchTools(config);
    const tokenCount = countServerTokens(tools);
    return {
      ...config,
      toolCount: tools.length,
      tokenCount,
      costPerTurn: calculateCost(tokenCount, model),
      tools: tools.map(t => ({ name: t.name, tokenCount: countToolTokens(t) })),
      duplicates: [],
      error: null,
    };
  } catch (err) {
    return {
      ...config,
      toolCount: 0,
      tokenCount: 0,
      costPerTurn: 0,
      tools: [],
      duplicates: [],
      error: err.message,
    };
  }
}

export function startServer(port = 4000) {
  const app = express();
  app.use(express.json());
  app.use(express.static(join(__dirname, '..', 'public')));

  // GET /api/servers — auto-detect all configured servers and analyze them
  app.get('/api/servers', async (req, res) => {
    const model = req.query.model ?? 'claude-sonnet-4-6';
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
        toolCount: servers.reduce((s, r) => s + r.toolCount, 0),
        tokenCount: totalTokens,
        costPerTurn: servers.reduce((s, r) => s + r.costPerTurn, 0),
        contextWindowPct: parseFloat(((totalTokens / CONTEXT_WINDOW) * 100).toFixed(1)),
      },
    });
  });

  // POST /api/inspect — inspect a single server by URL or stdio command
  app.post('/api/inspect', async (req, res) => {
    const { url, command, args = [], name } = req.body;
    const model = req.body.model ?? req.query.model ?? 'claude-sonnet-4-6';

    if (!url && !command) {
      return res.status(400).json({ error: 'Provide a url or command to inspect' });
    }

    const config = url
      ? { name: name || new URL(url).hostname, transport: 'http', url, source: 'manual', enabled: true }
      : { name: name || command, transport: 'stdio', command, args, env: {}, source: 'manual', enabled: true };

    const result = await analyzeServer(config, model);
    res.json(result);
  });

  // POST /api/scan — detect if a website has MCP / WebMCP enabled
  app.post('/api/scan', async (req, res) => {
    const { url } = req.body;
    if (!url) return res.status(400).json({ error: 'Provide a url to scan' });
    try {
      const result = await scanWebsite(url);
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  // POST /api/report — generate and save a self-contained HTML report
  app.post('/api/report', (req, res) => {
    const { servers, model } = req.body;
    try {
      const path = generateReport(servers ?? [], model);
      res.json({ path });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  return new Promise(resolve => app.listen(port, resolve));
}
