/** In-process protocol subset for RC1 fixture use only. Not a network MCP transport. */
import { performance } from 'node:perf_hooks';

export const SYNTHETIC_MCP_LIMITS = Object.freeze({
  requestBytes: 1024, responseBytes: 1024, requestsPerGrant: 12, sessionMs: 60_000, auditEvents: 64,
});
const PROTOCOL = '2025-06-18';
const TOOL = 'read_synthetic_brief';
const FIXTURES = Object.freeze({ atlas: 'Synthetic atlas brief: draw a map legend.', harbor: 'Synthetic harbor brief: label a mock route.' });
type Id = number | null;
type RpcError = { code: number; message: string };
type Audit = { event: 'grant' | 'revoke' | 'request'; outcome: 'allowed' | 'denied'; at: string };

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function exact(value: Record<string, unknown>, keys: string[]) {
  return Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

/** Keep owner methods on the trusted host. Never distribute them or the session closure to models. */
export function createSyntheticMcpAdapter() {
  let generation = 0;
  let active = false;
  const audit: Audit[] = [];
  function log(event: Audit['event'], outcome: Audit['outcome']) {
    if (audit.length === SYNTHETIC_MCP_LIMITS.auditEvents) audit.shift();
    audit.push({ event, outcome, at: new Date().toISOString() });
  }
  function openOwnerSession() {
    const mine = ++generation;
    active = true;
    const openedAt = performance.now();
    let remaining = SYNTHETIC_MCP_LIMITS.requestsPerGrant;
    let state: 'new' | 'initializing' | 'ready' = 'new';
    const session = (raw: unknown): string | undefined => {
      let id: Id = null;
      const error = (code: number, message: string) => {
        log('request', 'denied');
        const response: { jsonrpc: string; id: Id; error: RpcError } = { jsonrpc: '2.0', id, error: {code, message} };
        return JSON.stringify(response);
      };
      const result = (value: unknown) => {
        const encoded = JSON.stringify({ jsonrpc: '2.0', id, result: value });
        if (Buffer.byteLength(encoded, 'utf8') > SYNTHETIC_MCP_LIMITS.responseBytes) return error(-32003, 'Response exceeds fixture budget');
        log('request', 'allowed');
        return encoded;
      };
      if (!active || mine !== generation || performance.now() - openedAt >= SYNTHETIC_MCP_LIMITS.sessionMs || remaining <= 0) {
        if (mine === generation) active = false;
        return error(-32001, 'Synthetic MCP session closed');
      }
      remaining--;
      if (typeof raw !== 'string' || raw.length > SYNTHETIC_MCP_LIMITS.requestBytes ||
          Buffer.byteLength(raw, 'utf8') > SYNTHETIC_MCP_LIMITS.requestBytes) return error(-32002, 'Request exceeds fixture budget or is not text');
      let packet: unknown;
      try { packet = JSON.parse(raw); } catch { return error(-32700, 'Parse error'); }
      if (!record(packet) || packet.jsonrpc !== '2.0' || typeof packet.method !== 'string') return error(-32600, 'Invalid request');
      if (packet.method === 'notifications/initialized' && exact(packet, ['jsonrpc', 'method'])) {
        if (state !== 'initializing') { log('request', 'denied'); return undefined; }
        state = 'ready'; log('request', 'allowed'); return undefined;
      }
      if (typeof packet.id !== 'number' || !Number.isSafeInteger(packet.id) || packet.id < 0) return error(-32600, 'Invalid request id');
      id = packet.id;
      if (!exact(packet, ['jsonrpc', 'id', 'method']) && !exact(packet, ['jsonrpc', 'id', 'method', 'params'])) {
        return error(-32600, 'Invalid request fields');
      }
      if (packet.method === 'initialize') {
        const params = packet.params;
        if (state !== 'new' || !record(params) || !exact(params, ['protocolVersion', 'capabilities', 'clientInfo']) ||
            params.protocolVersion !== PROTOCOL || !record(params.capabilities) || !exact(params.capabilities, []) ||
            !record(params.clientInfo) || !exact(params.clientInfo, ['name', 'version']) ||
            typeof params.clientInfo.name !== 'string' || typeof params.clientInfo.version !== 'string') {
          return error(-32602, 'Invalid fixture initialization');
        }
        state = 'initializing';
        return result({ protocolVersion: PROTOCOL, capabilities: { tools: {} }, serverInfo: { name: 'nexus-rc1-synthetic', version: '1.0.0' } });
      }
      if (state !== 'ready') return error(-32001, 'Synthetic MCP session not initialized');
      if (packet.method === 'tools/list') {
        if (packet.params !== undefined && (!record(packet.params) || !exact(packet.params, []))) return error(-32602, 'Invalid tool-list params');
        return result({ tools: [{
          name: TOOL, description: 'Reads one fixed synthetic brief. No live data.',
          inputSchema: { type: 'object', properties: { fixture: { type: 'string', enum: Object.keys(FIXTURES) } },
            required: ['fixture'], additionalProperties: false },
          annotations: { readOnlyHint: true, openWorldHint: false },
        }] });
      }
      if (packet.method === 'tools/call') {
        const params = packet.params;
        if (!record(params) || !exact(params, ['name', 'arguments']) || params.name !== TOOL ||
            !record(params.arguments) || !exact(params.arguments, ['fixture']) ||
            typeof params.arguments.fixture !== 'string' || !Object.hasOwn(FIXTURES, params.arguments.fixture)) {
          return error(-32602, 'Unknown fixture or tool');
        }
        return result({ content: [{ type: 'text', text: FIXTURES[params.arguments.fixture as keyof typeof FIXTURES] }], isError: false });
      }
      return error(-32601, 'Unsupported method');
    };
    log('grant', 'allowed');
    return session;
  }
  return Object.freeze({
    owner: Object.freeze({
      openOwnerSession,
      revoke() { active = false; generation++; log('revoke', 'allowed'); },
      audit() { return audit.map(row => ({ ...row })); },
    }),
  });
}
