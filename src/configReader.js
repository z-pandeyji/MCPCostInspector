import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';

function desktopConfigPath() {
  const home = homedir();
  if (process.platform === 'darwin')
    return join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json');
  if (process.platform === 'win32')
    return join(process.env.APPDATA || '', 'Claude', 'claude_desktop_config.json');
  return join(home, '.config', 'claude', 'claude_desktop_config.json');
}

function readJSON(filePath) {
  try {
    if (!existsSync(filePath)) return null;
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function normalizeServer(name, cfg, source) {
  const transport = cfg.url ? 'http' : 'stdio';
  return {
    name,
    source,
    enabled: true,
    transport,
    command: cfg.command ?? null,
    args: cfg.args ?? [],
    env: cfg.env ?? {},
    url: cfg.url ?? null,
  };
}

export function readConfigs() {
  const servers = new Map();

  // 1. Global Claude Desktop config
  const desktop = readJSON(desktopConfigPath());
  if (desktop?.mcpServers) {
    for (const [name, cfg] of Object.entries(desktop.mcpServers)) {
      servers.set(name, normalizeServer(name, cfg, 'global'));
    }
  }

  // 2. Project-level .mcp.json in cwd (overrides global on name collision)
  const project = readJSON(join(process.cwd(), '.mcp.json'));
  if (project?.mcpServers) {
    for (const [name, cfg] of Object.entries(project.mcpServers)) {
      servers.set(name, normalizeServer(name, cfg, 'project'));
    }
  }

  // 3. ~/.claude.json per-project disabled state
  const claudeJson = readJSON(join(homedir(), '.claude.json'));
  const projectState = claudeJson?.projects?.[process.cwd()];
  if (projectState?.disabledMcpjsonServers) {
    for (const name of projectState.disabledMcpjsonServers) {
      if (servers.has(name)) servers.get(name).enabled = false;
    }
  }

  return Array.from(servers.values());
}
