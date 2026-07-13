import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { toolName, capResult } from './index.js';

/**
 * Any MCP server, over Streamable HTTP.
 *
 * The server's own `listTools()` becomes the model's tool list, so a team can
 * point this at whatever they already run and the agent gains those tools with
 * no code here. The tools are renamed with the connector's id as a prefix,
 * because two MCP servers may both expose a `search`.
 *
 * Connection is lazy and cached: the first question pays the handshake, and a
 * team whose MCP server is down still gets a working chat with its other
 * sources rather than a server that refuses to boot.
 */
export function mcpConnector(config) {
  const url = config.url ?? process.env.MCP_URL;
  if (!url) throw new Error('needs `url` (or MCP_URL)');

  const id = config.id ?? 'mcp';
  const token = config.token ?? process.env.MCP_TOKEN;

  let client = null;
  let connecting = null;
  let remoteTools = [];

  async function connect() {
    if (client) return client;
    if (connecting) return connecting;

    connecting = (async () => {
      const transport = new StreamableHTTPClientTransport(new URL(url), {
        requestInit: token ? { headers: { authorization: `Bearer ${token}` } } : undefined,
      });
      const c = new Client({ name: 'agent-chat', version: '0.1.0' }, { capabilities: {} });
      await c.connect(transport);

      const listed = await c.listTools();
      remoteTools = listed.tools ?? [];
      client = c;
      return c;
    })();

    try {
      return await connecting;
    } finally {
      connecting = null;
    }
  }

  // Map prefixed name → the server's original name, so we can call it back.
  const localName = (remote) => toolName(id, remote);
  const remoteName = (local) => remoteTools.find((t) => localName(t.name) === local)?.name;

  return {
    id,
    label: config.label ?? 'MCP',
    type: 'mcp',
    /** The agent loop awaits this before building the tool list. */
    async prepare() {
      await connect();
    },

    describe: () =>
      config.description ??
      `Tools served by an MCP server at ${new URL(url).host}. Read each tool's own description ` +
      `— it is written by whoever runs that server, and it is authoritative.`,

    tools: () =>
      remoteTools.map((t) => ({
        name: localName(t.name),
        description: t.description ?? `MCP tool "${t.name}".`,
        // The MCP server already publishes a JSON Schema. Passing it through
        // unchanged means the model is bound by the server's own contract.
        input_schema: t.inputSchema ?? { type: 'object', properties: {} },
      })),

    async call(name, input) {
      const c = await connect();
      const remote = remoteName(name);
      if (!remote) throw new Error(`Unknown MCP tool "${name}"`);

      const result = await c.callTool({ name: remote, arguments: input ?? {} });
      if (result.isError) throw new Error(`MCP tool "${remote}" failed: ${textOf(result)}`);
      return capResult(textOf(result) || result.structuredContent || result);
    },

    async health() {
      try {
        await connect();
        return { ok: true, detail: `${remoteTools.length} tools` };
      } catch (err) {
        return { ok: false, detail: err.message };
      }
    },
  };
}

/** MCP results are content blocks; the model wants the text of them. */
const textOf = (result) =>
  (result.content ?? [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('\n');
