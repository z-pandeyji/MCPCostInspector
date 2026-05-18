const REGISTRY_URL = 'https://registry.modelcontextprotocol.io/v0/servers';
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

let cache          = null;
let cacheTime      = 0;
let failureUntil   = 0;  // don't retry if recently failed

// Score a remote URL — prefer streamable-http on a path that contains "/mcp"
// (some registry entries list a base URL like https://example.com which returns HTML, not MCP)
function scoreRemote(r) {
  if (!r?.url) return 0;
  let score = 0;
  if (r.type === 'streamable-http') score += 10;
  else if (r.type === 'sse')         score += 5;
  try {
    const path = new URL(r.url).pathname;
    if (/\/mcp(\b|\/)/i.test(path)) score += 20;     // path includes /mcp
    else if (path && path !== '/')  score += 5;       // any non-root path
  } catch { /* invalid URL */ }
  return score;
}

function normalizeEntry(entry) {
  const s        = entry.server ?? entry;
  const remotes  = s.remotes  ?? [];
  const packages = s.packages ?? [];

  // Pick the best remote: prefer streamable-http with /mcp in the path
  const remote = remotes.length
    ? [...remotes].sort((a, b) => scoreRemote(b) - scoreRemote(a))[0]
    : null;

  // Find npm package if available
  const npmPkg = packages.find(p => p.registryName === 'npm') ?? null;

  return {
    id:           s.name,
    title:        s.title       ?? s.name,
    description:  s.description ?? '',
    version:      s.version     ?? null,
    remoteUrl:    remote?.url   ?? null,
    remoteType:   remote?.type  ?? null,
    npmPackage:   npmPkg?.name  ?? null,
    command:      npmPkg ? `npx -y ${npmPkg.name}` : null,
    sourceUrl:    s.repository?.url ?? null,
    websiteUrl:   s.websiteUrl  ?? null,
  };
}

const META_KEY = 'io.modelcontextprotocol.registry/official';

export async function listRegistryServers() {
  if (cache && Date.now() - cacheTime < CACHE_TTL_MS) return cache;
  if (Date.now() < failureUntil) throw new Error('Registry unavailable (retry in a moment)');

  let res;
  try {
    res = await fetch(REGISTRY_URL, { signal: AbortSignal.timeout(15_000) });
  } catch (err) {
    failureUntil = Date.now() + 30_000; // don't retry for 30s
    throw err;
  }
  if (!res.ok) {
    failureUntil = Date.now() + 30_000;
    throw new Error(`Registry returned ${res.status}`);
  }

  const data    = await res.json();
  const entries = data.servers ?? [];

  // Keep only the latest version of each server name.
  // Prefer isLatest=true; fall back to keeping the last entry for that name.
  const byName = new Map();
  for (const entry of entries) {
    const name     = (entry.server ?? entry).name;
    const isLatest = entry._meta?.[META_KEY]?.isLatest === true;
    if (!byName.has(name) || isLatest) {
      byName.set(name, entry);
    }
  }

  cache     = [...byName.values()].map(normalizeEntry);
  cacheTime = Date.now();
  return cache;
}
