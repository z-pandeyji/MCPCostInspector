import { encode } from 'gpt-tokenizer';

export const PRICING = {
  'claude-opus-4-7': 15.00,
  'claude-sonnet-4-6': 3.00,
  'claude-haiku-4-5': 0.80,
};

export const CONTEXT_WINDOW = 200_000;

export function countToolTokens(tool) {
  return encode(JSON.stringify(tool)).length;
}

export function countServerTokens(tools) {
  return tools.reduce((sum, tool) => sum + countToolTokens(tool), 0);
}

// Count tokens across all three capability types
// All three load into context on every conversation turn
export function countCapabilityTokens(capability) {
  const toolTokens     = countServerTokens(capability.tools ?? []);
  const resourceTokens = (capability.resources ?? []).reduce((s, r) => s + encode(JSON.stringify(r)).length, 0);
  const promptTokens   = (capability.prompts   ?? []).reduce((s, p) => s + encode(JSON.stringify(p)).length, 0);
  return {
    toolTokens,
    resourceTokens,
    promptTokens,
    total: toolTokens + resourceTokens + promptTokens,
  };
}

export function calculateCost(tokenCount, model = 'claude-sonnet-4-6') {
  const pricePerMillion = PRICING[model] ?? PRICING['claude-sonnet-4-6'];
  return tokenCount * (pricePerMillion / 1_000_000);
}

export function findDuplicates(servers) {
  const toolToServers = new Map();
  for (const server of servers) {
    for (const tool of server.tools ?? []) {
      if (!toolToServers.has(tool.name)) toolToServers.set(tool.name, []);
      toolToServers.get(tool.name).push(server.name);
    }
  }
  const dupes = new Map();
  for (const [toolName, serverNames] of toolToServers) {
    if (serverNames.length > 1) dupes.set(toolName, serverNames);
  }
  return dupes;
}
