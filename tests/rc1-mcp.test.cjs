'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSyntheticMcpAdapter, SYNTHETIC_MCP_LIMITS } = require('../dist/rc1-mcp');

const request = (send, method, params) => JSON.parse(send(JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })));
function ready(adapter) {
  const send = adapter.owner.openOwnerSession();
  const init = request(send, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'fixture', version: '1' } });
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.deepEqual(init.result.capabilities, { tools: {} });
  assert.equal(send('{"jsonrpc":"2.0","method":"notifications/initialized"}'), undefined);
  return send;
}
const read = (send, fixture = 'atlas') => request(send, 'tools/call', { name: 'read_synthetic_brief', arguments: { fixture } });

test('MCP is disabled by default; owner capability grants exactly one synthetic read tool', () => {
  const adapter = createSyntheticMcpAdapter();
  assert.deepEqual(Object.keys(adapter), ['owner']);
  assert.deepEqual(adapter.owner.audit(), []);
  const send = ready(adapter);
  const { tools } = request(send, 'tools/list').result;
  assert.equal(tools.length, 1);
  assert.equal(tools[0].name, 'read_synthetic_brief');
  assert.equal(tools[0].annotations.readOnlyHint, true);
  assert.match(read(send).result.content[0].text, /Synthetic atlas brief/);
  assert.match(read(send, 'harbor').result.content[0].text, /Synthetic harbor brief/);
  assert.equal(request(send, 'resources/list').error.code, -32601);
});

test('fixture schema rejects extraneous fields, non-fixture names, unsupported tools and capabilities', () => {
  const adapter = createSyntheticMcpAdapter();
  const send = ready(adapter);
  const call = (name, args) => request(send, 'tools/call', { name, arguments: args });
  assert.equal(call('write_synthetic_brief', { fixture: 'atlas' }).error.code, -32602);
  assert.equal(call('read_synthetic_brief', { fixture: 'atlas', extra: true }).error.code, -32602);
  assert.equal(read(send, 'unrecognized').error.code, -32602);
  assert.equal(read(send, '__proto__').error.code, -32602);
  assert.equal(request(send, 'sampling/createMessage').error.code, -32601);
  assert.equal(request(send, 'roots/list').error.code, -32601);
  assert.equal(request(send, 'tools/list', { cursor: 'anything' }).error.code, -32602);
  const uninitialized = adapter.owner.openOwnerSession();
  assert.equal(read(uninitialized).error.code, -32001);
  assert.equal(request(uninitialized, 'initialize', { protocolVersion: '2025-06-18', capabilities: { roots: {} },
    clientInfo: { name: 'fixture', version: '1' } }).error.code, -32602);
});

test('revoke and reopen invalidate old sessions without compromising the new grant', () => {
  const adapter = createSyntheticMcpAdapter();
  const first = ready(adapter);
  const second = ready(adapter);
  assert.equal(read(first).error.code, -32001);
  assert.match(read(second).result.content[0].text, /Synthetic/);
  adapter.owner.revoke();
  assert.equal(read(second).error.code, -32001);
  assert.match(read(ready(adapter)).result.content[0].text, /Synthetic/);
});

test('request bytes use UTF-8; malformed and oversized requests are charged to finite grant', () => {
  const adapter = createSyntheticMcpAdapter();
  const send = ready(adapter);
  assert.equal(JSON.parse(send('م'.repeat(600))).error.code, -32002);
  assert.equal(JSON.parse(send('[')).error.code, -32700);
  assert.equal(JSON.parse(send('[]')).error.code, -32600);
  for (let i = 0; i < SYNTHETIC_MCP_LIMITS.requestsPerGrant - 5; i++) assert.equal(read(send).result.isError, false);
  assert.equal(read(send).error.code, -32001);
});

test('audit contains bounded metadata only and does not retain request payloads', () => {
  const adapter = createSyntheticMcpAdapter();
  const send = ready(adapter);
  const marker = 'private-sentinel-do-not-log';
  for (let i = 0; i < 90; i++) read(send, marker);
  const audit = adapter.owner.audit();
  assert.equal(audit.length, SYNTHETIC_MCP_LIMITS.auditEvents);
  assert.ok(!JSON.stringify(audit).includes(marker));
  assert.ok(audit.every(event => Object.keys(event).length === 3 && event.outcome === 'denied'));
  audit[0].outcome = 'allowed';
  assert.equal(adapter.owner.audit()[0].outcome, 'denied');
});

test('grant expires at the monotonic deadline', t => {
  const { performance } = require('node:perf_hooks');
  let now = 1000;
  Object.defineProperty(performance, 'now', { configurable: true, value: () => now });
  t.after(() => { delete performance.now; });
  const adapter = createSyntheticMcpAdapter();
  const send = ready(adapter);
  now += SYNTHETIC_MCP_LIMITS.sessionMs - 1;
  assert.equal(read(send).result.isError, false);
  now++;
  assert.equal(read(send).error.code, -32001);
});
