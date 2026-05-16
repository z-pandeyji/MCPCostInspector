#!/usr/bin/env node
import { startServer } from '../src/server.js';
import { exec } from 'child_process';

const args    = process.argv.slice(2);
const portIdx = args.indexOf('--port');
const port    = portIdx !== -1 ? parseInt(args[portIdx + 1], 10) : 4000;

function openBrowser(url) {
  const cmd =
    process.platform === 'win32' ? `start "" "${url}"` :
    process.platform === 'darwin' ? `open "${url}"` :
    `xdg-open "${url}"`;
  exec(cmd);
}

startServer(port).then(() => {
  const url = `http://localhost:${port}`;
  console.log('\n  ✦ MCP Cost Inspector\n');
  console.log(`  Dashboard → ${url}`);
  console.log('  Press Ctrl+C to stop\n');
  openBrowser(url);
});
