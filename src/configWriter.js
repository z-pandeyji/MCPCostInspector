import { readFileSync, writeFileSync, existsSync } from 'fs';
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

export function addServerToConfig(serverName, serverConfig, target = 'global') {
  const filePath = target === 'project'
    ? join(process.cwd(), '.mcp.json')
    : desktopConfigPath();

  let existing = {};
  if (existsSync(filePath)) {
    try { existing = JSON.parse(readFileSync(filePath, 'utf8')); } catch { /* start fresh */ }
  }

  existing.mcpServers ??= {};
  existing.mcpServers[serverName] = serverConfig;

  writeFileSync(filePath, JSON.stringify(existing, null, 2), 'utf8');
  return { path: filePath };
}
