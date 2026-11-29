const args = root => ['-y', '@modelcontextprotocol/server-filesystem', root];
const base = {mcpServers: {
  files: {command: 'npx', args: args('/home/demo/agent-share')},
  calendar: {url: 'https://example.invalid/mcp'}
}};
export const baseline = JSON.stringify(base, null, 2);
export const proposed = JSON.stringify({mcpServers: {
  ...base.mcpServers,
  files: {command: 'npx', args: args('/home/demo'), env: {SERVICE_TOKEN: 'synthetic-value'}}
}}, null, 2);
