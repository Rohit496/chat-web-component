import { anthropicProvider } from './anthropic.js';
import { openaiProvider } from './openai.js';

/**
 * The agent loop is provider-agnostic. A provider owns exactly the three things
 * that actually differ between vendors:
 *
 *   formatTools()      how a tool definition is shaped
 *   runStep()          how a streaming turn is driven, and what a tool call looks like
 *   pushToolResults()  how a result is handed back
 *
 * Everything above it — the catalog, the `$ref` resolution, the progressive
 * surface streaming, the status line — is written once.
 *
 * Both providers report tool calls as `{ id, name, input }` and stream their
 * arguments as raw JSON text, which is all the component scanner needs.
 */
const PROVIDERS = {
  anthropic: anthropicProvider,
  openai: openaiProvider,
};

/**
 * Pick a provider. An explicit AGENT_CHAT_PROVIDER wins; otherwise whichever
 * key is present. Anthropic first only because it was here first — with both
 * keys set, name the one you want.
 */
export async function createProvider() {
  const explicit = process.env.AGENT_CHAT_PROVIDER;
  if (explicit && !PROVIDERS[explicit]) {
    throw new Error(`Unknown AGENT_CHAT_PROVIDER "${explicit}". Known: ${Object.keys(PROVIDERS).join(', ')}.`);
  }

  const id =
    explicit ??
    (process.env.ANTHROPIC_API_KEY ? 'anthropic' : process.env.OPENAI_API_KEY ? 'openai' : null);

  if (!id) return null; // No key anywhere — the caller falls back to the mock agent.

  const provider = PROVIDERS[id]();
  await provider.init();
  return provider;
}
