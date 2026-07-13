import { gleanConnector } from './glean.js';
import { dataRobotConnector } from './datarobot.js';
import { mcpConnector } from './mcp.js';
import { demoConnector } from './demo.js';

/**
 * A connector turns one data source into a set of typed tools the model may
 * call. The model never writes a query — it picks a tool and fills in typed
 * arguments, exactly as it picks a component and fills in typed props.
 *
 * This is the same rule twice. Cube's semantic-layer people put it well: point
 * an LLM at raw tables and it re-derives joins and grain on every prompt, so
 * the same question returns different answers and nothing enforces who may see
 * what. Constrain it to a vocabulary you own, and the blast radius of a bad
 * generation is a 400, not a data leak.
 *
 * Every connector is:
 *   id     stable slug, prefixed onto its tool names so two sources can both
 *          expose a `search` without colliding
 *   label  shown to humans on the connect screen
 *   describe()  one paragraph for the system prompt: what lives in this source
 *   tools()     Anthropic tool definitions
 *   call(name, input)  execute one; returns JSON-serialisable data
 *   health()    used by the /info probe, so a bad token fails at connect time
 */
export const CONNECTOR_TYPES = {
  glean: gleanConnector,
  datarobot: dataRobotConnector,
  mcp: mcpConnector,
  demo: demoConnector,
};

/** Build a team's connectors from its config, skipping any that lack credentials. */
export function buildConnectors(configs = []) {
  const built = [];
  for (const config of configs) {
    const factory = CONNECTOR_TYPES[config.type];
    if (!factory) {
      console.warn(`Unknown connector type "${config.type}" — skipping.`);
      continue;
    }
    try {
      built.push(factory(config));
    } catch (err) {
      // A missing token is a configuration problem, not a crash. The team's
      // other sources should still work, and /info will say what is missing.
      console.warn(`Connector "${config.type}" not configured: ${err.message}`);
    }
  }
  return built;
}

/** Anthropic tool names must match ^[a-zA-Z0-9_-]{1,64}$. */
export const toolName = (connectorId, name) =>
  `${connectorId}_${name}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);

/** Merge every connector's tools, and a lookup from tool name back to its owner. */
export function collectTools(connectors) {
  const tools = [];
  const owners = new Map();

  for (const connector of connectors) {
    for (const tool of connector.tools()) {
      if (owners.has(tool.name)) {
        console.warn(`Duplicate tool name "${tool.name}" — later one ignored.`);
        continue;
      }
      owners.set(tool.name, connector);
      tools.push(tool);
    }
  }
  return { tools, owners };
}

/** The paragraph the model reads about where its data comes from. */
export function describeSources(connectors) {
  if (!connectors.length) return 'You have no data sources. Say so rather than guessing.';
  return connectors.map((c) => `${c.label}: ${c.describe()}`).join('\n\n');
}

/**
 * Tool results ride in the context window on every subsequent turn. A Glean
 * search or a wide table can be enormous, so cap it — a truncated result the
 * model can see beats a 400 it cannot recover from.
 */
export function capResult(data, limit = 40_000) {
  const text = typeof data === 'string' ? data : JSON.stringify(data, null, 1);
  if (text.length <= limit) return text;
  return (
    text.slice(0, limit) +
    `\n\n[truncated: ${text.length - limit} more characters. Narrow the query — do not guess the rest.]`
  );
}
