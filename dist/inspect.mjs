const own = (obj, key) => Object.hasOwn(obj, key);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const string = value => typeof value === 'string' && value.length > 0;
const identifier = (value, fallback) => /^[\w.-]{1,80}$/.test(value) ? value : fallback;
const filesystemPackage = /^@modelcontextprotocol\/server-filesystem(?:@\d+\.\d+\.\d+)?$/;
export const maxConfigBytes = 1024 * 1024;

function canonicalPath(path) {
  if (/[\u0000-\u001f]/.test(path)) return null;
  if (path.startsWith('/') && !path.startsWith('//')) {
    const parts = path.split('/').filter(part => part && part !== '.');
    return parts.includes('..') ? null : '/' + parts.join('/');
  }
  if (/^[A-Za-z]:[\\/]/.test(path)) {
    const parts = path.slice(3).split(/[\\/]/).filter(part => part && part !== '.');
    if (parts.some(part => /[<>:"|?*]|[ .]$/.test(part))) return null;
    return path[0].toUpperCase() + ':/' + parts.join('/');
  }
  return null;
}

function filesystemRoots(command, args) {
  if (command !== 'npx') return null;
  const offset = ['-y', '--yes'].includes(args[0]) ? 1 : 0;
  if (!filesystemPackage.test(args[offset])) return null;
  const operands = args.slice(offset + 1);
  const roots = operands.map(canonicalPath);
  return roots.length && roots.every(Boolean) ? [...new Set(roots)].sort() : null;
}

function broad(root) {
  return /^(?:\/|[A-Z]:\/|\/Users(?:\/[^/]+)?|\/home(?:\/[^/]+)?|\/root|[A-Z]:\/Users(?:\/[^/]+)?)$/i.test(root);
}

export function parseConfig(text) {
  if (new TextEncoder().encode(text).length > maxConfigBytes) throw Error('Configuration exceeds 1 MiB.');
  let data;
  try { data = JSON.parse(text); } catch { throw Error('Enter valid JSON.'); }
  if (!object(data) || !object(data.mcpServers)) throw Error('Expected an mcpServers object.');
  return data.mcpServers;
}

function inspectServers(servers) {
  return Object.entries(servers).map(([key, raw], index) => {
    const name = identifier(key, `Server ${index + 1}`);
    const evidence = `mcpServers[${JSON.stringify(name)}]`;
    const env = object(raw?.env) ? Object.keys(raw.env).sort() : [];
    const args = raw?.args;
    const validArgs = args === undefined || (Array.isArray(args) && args.every(arg => typeof arg === 'string'));
    const local = object(raw) && string(raw.command) && !own(raw, 'url') && validArgs;
    const remote = object(raw) && string(raw.url) && !own(raw, 'command');
    const transport = local ? 'Local process' : remote ? 'Remote connection' : 'Unknown';
    const roots = local ? filesystemRoots(raw.command, args ?? []) : null;
    const command = local && ['npx', 'node', 'uvx', 'docker', 'python', 'python3'].includes(raw.command)
      ? raw.command : local ? '(custom command hidden)' : null;
    const findings = [];
    if (local) findings.push({level: 'info', code: 'local_process', evidence: evidence + '.command'});
    if (remote) findings.push({level: 'review', code: 'remote_endpoint_configured', evidence: evidence + '.url'});
    if (env.length) findings.push({level: 'review', code: 'environment_variables_configured', evidence: evidence + '.env'});
    if (roots?.some(broad)) findings.push({level: 'review', code: 'broad_filesystem_root', evidence: evidence + '.args'});
    if (!roots) findings.push({level: 'unknown', code: 'filesystem_scope_unknown', evidence});
    return {
      key, raw, env, roots,
      report: {name, transport, command, roots, envNames: env.map(key => identifier(key, '(name hidden)')), findings}
    };
  });
}

function contains(parent, child) {
  // Keep case-only changes visible. Windows directories can be case-sensitive.
  return parent === child || child.startsWith(parent.endsWith('/') ? parent : parent + '/');
}

export function analyze(current, baseline = null) {
  const next = inspectServers(current);
  const before = baseline === null ? null : new Map(inspectServers(baseline).map(server => [server.key, server]));
  const changes = [];
  const add = (server, code) => changes.push({server: server.report.name, code});
  if (before) {
    for (const server of next) {
      const prior = before.get(server.key);
      if (!prior) {
        add(server, 'server_added');
        continue;
      }
      before.delete(server.key);
      if (server.raw?.command !== prior.raw?.command ||
          JSON.stringify(server.raw?.args) !== JSON.stringify(prior.raw?.args)) add(server, 'launch_changed');
      if (server.raw?.url !== prior.raw?.url) add(server, 'endpoint_changed');
      if (server.env.some(name => !prior.env.includes(name))) add(server, 'environment_variable_added');
      if (prior.env.some(name => !server.env.includes(name))) add(server, 'environment_variable_removed');
      if (server.env.some(name => prior.env.includes(name) &&
          JSON.stringify(server.raw.env[name]) !== JSON.stringify(prior.raw.env[name]))) add(server, 'environment_value_changed');
      if (server.roots && prior.roots) {
        if (server.roots.some(root => !prior.roots.some(old => contains(old, root)))) add(server, 'filesystem_access_added');
        if (prior.roots.some(root => !server.roots.some(next => contains(next, root)))) add(server, 'filesystem_access_removed');
      } else if (Boolean(server.roots) !== Boolean(prior.roots)) {
        add(server, server.roots ? 'filesystem_scope_now_visible' : 'filesystem_scope_now_unknown');
      }
    }
    for (const prior of before.values()) add(prior, 'server_removed');
  }
  return {formatVersion: 1, servers: next.map(server => server.report), changes};
}
