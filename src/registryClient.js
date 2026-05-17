const REGISTRY_URL = 'https://registry.modelcontextprotocol.io/v0/servers';
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

let cache     = null;
let cacheTime = 0;

function normalizeEntry(entry) {
  const s        = entry.server ?? entry;
  const remotes  = s.remotes  ?? [];
  const packages = s.packages ?? [];

  // Prefer streamable-http over sse for remote URL
  const remote = remotes.find(r => r.type === 'streamable-http')
              ?? remotes.find(r => r.type === 'sse')
              ?? remotes[0]
              ?? null;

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

  const res = await fetch(REGISTRY_URL, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Registry returned ${res.status}`);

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
