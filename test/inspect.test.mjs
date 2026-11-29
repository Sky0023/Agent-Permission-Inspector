import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {analyze, parseConfig, maxConfigBytes} from '../dist/inspect.mjs';
import {baseline, proposed} from '../dist/sample.mjs';

const filesystem = (...roots) => ({command: 'npx', args: ['-y', '@modelcontextprotocol/server-filesystem', ...roots]});
const codes = report => report.changes.map(change => change.code);

test('sample shows broadening and a new environment variable', () => {
  const report = analyze(parseConfig(proposed), parseConfig(baseline));
  assert.deepEqual(codes(report), ['launch_changed', 'environment_variable_added', 'filesystem_access_added']);
  assert.deepEqual(report.servers[0].roots, ['/home/demo']);
  assert.ok(report.servers[0].findings.some(finding => finding.code === 'broad_filesystem_root'));
  assert.equal(report.servers[1].roots, null);
});

test('narrowing and path segment boundaries are distinguished', () => {
  const original = {files: filesystem('/home/demo/share')};
  assert.deepEqual(codes(analyze({files: filesystem('/home/demo/share/sub')}, original)),
    ['launch_changed', 'filesystem_access_removed']);
  assert.deepEqual(codes(analyze({files: filesystem('/home/demo/shared')}, original)),
    ['launch_changed', 'filesystem_access_added', 'filesystem_access_removed']);
});

test('normalizes Windows and POSIX paths without resolving unknown paths', () => {
  const report = analyze({
    win: filesystem('c:\\Users\\Demo\\.\\Shared\\'),
    posix: filesystem('/home/demo//./shared/'),
    relative: filesystem('./shared'),
    parent: filesystem('/home/demo/../other'),
    network: filesystem('\\\\server\\share')
  });
  assert.deepEqual(report.servers.map(server => server.roots),
    [['C:/Users/Demo/Shared'], ['/home/demo/shared'], null, null, null]);
});

test('unsupported wrappers, extra switches, and malformed entries stay unknown', () => {
  const report = analyze({wrapper: {command:'sh', args:['/tmp/share']},
    flagged: filesystem('/tmp/share', '--extra'), broken: null, mixed: {url:'https://example.invalid', command:'npx'}});
  assert.deepEqual(report.servers.map(server => server.roots), [null, null, null, null]);
  assert.equal(report.servers[2].transport, 'Unknown');
  assert.equal(report.servers[3].transport, 'Unknown');
});

test('report excludes raw arguments, environment values, URLs, and custom command paths', () => {
  const secret = 'synthetic-secret-47';
  const prior = {tool: {command: '/tmp/old', args: ['old'], env: {API_TOKEN: 'old'}}};
  const report = analyze({
    tool: {command: '/tmp/' + secret, args: [secret], env: {API_TOKEN: secret}},
    remote: {url: 'https://example.invalid/' + secret, headers: {Authorization: secret}}
  }, prior);
  const encoded = JSON.stringify(report);
  assert.ok(!encoded.includes(secret));
  assert.ok(!encoded.includes('/tmp/old'));
  assert.ok(encoded.includes('API_TOKEN'));
  assert.ok(codes(report).includes('environment_value_changed'));
});

test('flags changes in visibility and recognizes unusual names without object-key collisions', () => {
  const before = parseConfig('{"mcpServers":{"__proto__":{},"constructor":{}}}');
  const after = parseConfig('{"mcpServers":{"__proto__":{"command":"docker"},"new server":{}}}');
  assert.deepEqual(codes(analyze(after, before)), ['launch_changed', 'server_added', 'server_removed']);
  assert.ok(codes(analyze({local: {command: 'node'}}, {local: filesystem('/tmp')})).includes('filesystem_scope_now_unknown'));
});

test('rejects invalid schema and oversized input without echoing input', () => {
  assert.throws(() => parseConfig('{secret'), {message:'Enter valid JSON.'});
  assert.throws(() => parseConfig('{"mcpServers":[]}'), {message:'Expected an mcpServers object.'});
  assert.throws(() => parseConfig(' '.repeat(maxConfigBytes + 1)), /exceeds/);
});

test('CLI returns sanitized report and a nonzero status for input errors', () => {
  const ok = spawnSync(process.execPath, ['cli.mjs', 'examples/proposed.json', '--baseline', 'examples/baseline.json'], {encoding:'utf8'});
  assert.equal(ok.status, 0, ok.stderr);
  assert.ok(codes(JSON.parse(ok.stdout)).includes('filesystem_access_added'));
  const bad = spawnSync(process.execPath, ['cli.mjs', 'no-such-file.json'], {encoding:'utf8'});
  assert.equal(bad.status, 1);
  assert.equal(bad.stdout, '');
  assert.match(bad.stderr, /Could not read configuration/);
});
