import { describeCatalogSpec, renderUiTool } from './catalog-tool.js';
import { collectTools, describeSources } from './connectors/index.js';
import { resolvePointer } from '../src/pointer.js';
import { createComponentScanner } from './partial-json.js';
import { langPrompt, langRules, stateBlock } from './openui-lang.js';
import { runLangTurn } from './agent-lang.js';

const MAX_STEPS = 8; // Tool → result → tool → … Enough to search, then render.
const DEBUG = process.env.AGENT_CHAT_DEBUG === '1';

/**
 * The UI wire format. `openui` is the default: the model writes OpenUI Lang,
 * which is roughly half the characters of the equivalent JSON and therefore
 * roughly half the wait. `json` keeps the original A2UI-shaped tool call, for
 * measuring one against the other and for rolling back.
 */
const LANG = (process.env.AGENT_CHAT_LANG ?? 'openui') === 'openui';

/**
 * One turn: the model asks the team's data sources whatever it needs, then
 * renders the answer with `render_ui`.
 *
 * Two tool families, one rule. Data tools are typed — the model picks a tool
 * and fills in arguments; it never writes a query. `render_ui` is typed — the
 * model picks components from the team's catalog; it never writes markup. In
 * both directions the model chooses from a vocabulary we own, so a bad
 * generation is a schema violation the API rejects, not an incident.
 */
export async function runTurn(args) {
  return LANG ? runLangTurn(args) : runJsonTurn(args);
}

async function runJsonTurn({ provider, team, messages, emit, signal }) {
  const spec = team.spec;
  const connectors = team.connectors ?? [];

  // MCP learns its tool list from the remote server, so give connectors a
  // chance to connect before we ask what they can do.
  for (const connector of connectors) {
    if (!connector.prepare) continue;
    try {
      await connector.prepare();
    } catch (err) {
      emit({ error: { message: `${connector.label} is unavailable: ${err.message}` } });
    }
  }

  const { tools: dataTools, owners } = collectTools(connectors);
  const tools = provider.formatTools([...dataTools, renderUiTool(spec)]);

  const system = [
    team.systemPrompt,
    '',
    'YOUR DATA SOURCES. You have no facts except what these tools return. Never answer from',
    'memory, never invent a number, and never describe data you did not fetch. If a question',
    'cannot be answered with these tools, say exactly that.',
    '',
    describeSources(connectors),
    '',
    'WHEN NOT TO RENDER ANYTHING. render_ui draws onto the user\'s actual application page, so',
    'it is reserved for answers made of data you fetched. Reply with prose alone — no tools at',
    'all — when the user greets you ("hi", "hello", "how are you"), thanks you, makes small talk,',
    'asks what you can do, or asks about anything your tools do not cover. Never render a menu,',
    'a welcome card, or a list of suggestions: an empty page is the correct state until there is',
    'a real answer to show. When in doubt, answer in the chat and offer to look something up.',
    '',
    'Otherwise: call as many data tools as you need, then call render_ui exactly once. Prefer one',
    'broad fetch over several narrow ones: a DataGrid filters and paginates in the browser, so',
    'send it every row rather than pre-filtering and making the user ask you again.',
    '',
    'Put your spoken reply in render_ui\'s `summary` argument. That sentence is the answer the',
    'user reads; there is no later turn in which to summarise. Before you have the data, say',
    'nothing or say only what you are about to look up — never guess at the answer.',
    '',
    'NEVER RETYPE DATA A TOOL ALREADY RETURNED. Any prop may instead be a reference:',
    '',
    '    { "$ref": "<data_ref>#<json_pointer_into_that_result>" }',
    '',
    'Every tool result starts with the line [data_ref: xyz]. Use exactly that key. If you call',
    'the same tool twice its second result gets its own key, so read the line each time rather',
    'than assuming the tool name.',
    '',
    'So a grid of every deploy is:',
    '',
    '    { "id": "grid", "component": "DataGrid", "props": {',
    '        "columns": [ ... ],',
    '        "rows": { "$ref": "demo_list_deploys#/deploys" } } }',
    '',
    'and a chart series is { "$ref": "demo_get_metrics#/points" }. Copying rows or long number',
    'arrays into the call by hand makes the user wait many extra seconds and risks you altering',
    'the data. Use $ref for every array of more than about five items. Small labels, titles, and',
    'summary numbers you worked out yourself are fine to write inline.',
    '',
    'A $ref is a straight substitution — nothing reshapes it. Only use one when the referenced',
    'array already has exactly the fields the prop expects. BarChart items need `label` and',
    '`value`; if the tool returned `service` and `requestsPerMin`, do not $ref it, write the four',
    'items inline. Referencing the wrong shape renders an empty chart.',
    '',
    'AVAILABLE COMPONENTS — you may use these and no others:',
    describeCatalogSpec(spec),
    '',
    'Build the surface as a flat list of components referencing each other by id.',
    'Exactly one component must have the id "root". Containers list their children',
    'by id in `children`. Keep surfaces shallow: a root Column holding two or three',
    'children reads better than a deep nest.',
    '',
    'Your spoken reply is rendered as markdown. Bold, italics, inline code, links, and',
    'short lists are available when they carry meaning. Everything else — images, tables,',
    'headings above h3, raw HTML — is stripped before it reaches the page, so do not',
    'reach for it. Prefer plain sentences: the surface is where an answer becomes visual,',
    'and a number that deserves emphasis deserves a StatTile, not bold text. Never',
    'restate the surface as a bulleted list beneath it.',
    '',
    'CHOOSING A FORM. Pick by the job the data does, not by what is impressive:',
    '  one number            -> StatTile. Never a one-bar chart, never a two-slice Donut.',
    '  change over time      -> LineChart. Two measures on different scales (requests and',
    '                           latency) are TWO LineCharts, never two axes on one.',
    '  comparing categories  -> BarChart.',
    '  part of a whole       -> Donut, at most 6 segments, and not for values that are close.',
    '  many records          -> DataGrid, not Table, whenever there are more than about 8',
    '                           rows or the user might sort, search, or filter.',
    '  documents / links     -> Card per result with a Text snippet and a Button linking out,',
    '                           or a DataGrid when there are many. Always show the source URL.',
    '  several of the above  -> Dashboard as the root, with StatTiles first and charts and',
    '                           grids in Cards with span "full".',
    '  none of the above     -> DynamicChart, and only then: a correlation (scatter), a value',
    '                           across two dimensions (heatmap), a flow (sankey), a distribution',
    '                           (boxplot). It is the last resort. Any shape named above uses the',
    '                           component named above, which carries rules a raw option will miss.',
    '',
    'The user can sort, search, filter, and page through a DataGrid without you. Do not',
    'offer to do it for them.',
  ].join('\n');

  const history = provider.initHistory(messages);

  // Every data tool's result, kept whole, so render_ui can point at it by
  // reference instead of the model retyping it.
  const results = new Map();

  for (let step = 0; step < MAX_STEPS; step++) {
    // Never leave the screen silent. The model spends seconds deciding which
    // tool to call before it emits a single token, and an empty bubble with a
    // spinner reads as a hang.
    emit({ status: { text: step === 0 ? 'Thinking' : 'Reading the results' } });

    // Progressive rendering state for this step's render_ui call, if any.
    const live = { surfaceId: null, sent: 0, scanner: null, startedAt: Date.now() };

    const { toolCalls: calls, refusal } = await provider.runStep({
      system,
      tools,
      history,
      signal,
      // Choosing which tool answers a question is easy; composing the surface
      // is where the judgement lives. Spending `medium` effort on the first
      // step bought three seconds of silence and nothing else.
      effort: results.size ? 'medium' : 'low',

      onText: (delta) => emit({ textDelta: { text: delta } }),

      onToolStart: (name) => {
        if (name === 'render_ui') {
          live.scanner = createComponentScanner();
          if (DEBUG) console.log(`[stream] render_ui opened at ${((Date.now() - live.startedAt) / 1000).toFixed(2)}s`);
          emit({ status: { text: 'Composing the answer', tool: name } });
        } else {
          emit({ status: { text: `${owners.get(name)?.label ?? 'Data'}: ${humanize(name, owners.get(name)?.id ?? '')}`, tool: name } });
        }
      },

      // The surface is written over several seconds. Push each component the
      // moment its braces close, so the answer builds up in front of the user
      // instead of arriving all at once at the end.
      onArgsDelta: (partial, name) => {
        if (name !== 'render_ui' || !live.scanner) return;
        if (DEBUG) console.log(`[stream] +${partial.length} chars of render_ui at ${((Date.now() - live.startedAt) / 1000).toFixed(2)}s`);
        streamSurface(emit, spec, live.scanner.push(partial), results, live);
      },
    });

    if (refusal) {
      emit({ error: { message: 'The model declined to answer that.' } });
      return;
    }

    if (!calls.length) {
      emit({ status: null });
      return; // A prose-only answer is a legitimate outcome.
    }

    // Any prose streamed alongside a tool call was the model narrating on its
    // way to the query ("I'll check the health…"). The real reply arrives as
    // render_ui's `summary`, so clear the preamble either way.
    emit({ textReset: {} });

    const rendered = calls.some((c) => c.name === 'render_ui');

    // Independent calls run concurrently.
    const toolResults = await Promise.all(
      calls.map(async (call) => {
        if (call.name === 'render_ui') {
          // Reuse the surface the stream already opened, so the components that
          // are on screen stay put and only the last one paints in.
          emitSurface(emit, spec, call.input, { surfaceId: live.surfaceId, results, created: !!live.surfaceId });
          return { id: call.id, content: 'Rendered to the user.' };
        }

        const connector = owners.get(call.name);
        if (!connector) {
          return { id: call.id, content: `No such tool "${call.name}".`, isError: true };
        }

        // The status chip was already set from the stream event that announced
        // this call; re-emitting it here just makes the label flicker.
        try {
          const data = await connector.call(call.name, call.input ?? {}, { signal });

          // One tool can be called twice in a turn — get_metrics for requests
          // and again for the traffic split. Keying results by tool name alone
          // let the second silently overwrite the first, and a $ref then
          // resolved against the wrong data. Each result gets its own key, and
          // the model is told that key in the result itself.
          let key = call.name;
          for (let i = 2; results.has(key); i++) key = `${call.name}_${i}`;

          try {
            results.set(key, JSON.parse(String(data)));
          } catch {
            // A connector may return prose. It simply cannot be $ref'd.
          }
          return { id: call.id, content: `[data_ref: ${key}]\n${data}` };
        } catch (err) {
          // Hand the failure back to the model rather than killing the turn —
          // it can narrow the query, try another source, or tell the user.
          console.error(`[${connector.id}] ${call.name}:`, err.message);
          return { id: call.id, content: `Tool failed: ${err.message}`, isError: true };
        }
      }),
    );

    provider.pushToolResults(history, toolResults);

    // The surface is on screen and its `summary` is the answer. A further model
    // call to "close with a summary" would double the wait to rewrite what the
    // user is already reading.
    if (rendered) {
      emit({ status: null });
      return;
    }
  }

  emit({ status: null });
  emit({ error: { message: `Gave up after ${MAX_STEPS} tool calls without rendering an answer.` } });
}

const humanize = (toolName, connectorId) =>
  toolName.replace(`${connectorId}_`, '').replace(/_/g, ' ');

const isRef = (v) => v !== null && typeof v === 'object' && typeof v.$ref === 'string';

/**
 * Replace `{ "$ref": "tool_name#/json/pointer" }` with the value from that
 * tool's result.
 *
 * This is the single biggest thing standing between a user and their answer.
 * Without it the model retypes every row it just fetched into the render_ui
 * call — fourteen deploys is eleven seconds of JSON generation, and a hundred
 * rows is unusable. With it, the model emits a pointer and the rows go straight
 * from the connector to the browser.
 *
 * It is also a correctness win: data that never passes through the model cannot
 * be silently altered by it.
 */
function resolveRefs(value, results, missing) {
  if (isRef(value)) {
    const [tool, pointer = ''] = value.$ref.split('#');
    const source = results.get(tool);
    if (source === undefined) {
      missing.push(`${value.$ref} (no result from "${tool}")`);
      return null;
    }
    try {
      const resolved = pointer ? resolvePointer(source, pointer) : source;
      if (resolved === undefined) missing.push(`${value.$ref} (path not found)`);
      return resolved ?? null;
    } catch (err) {
      missing.push(`${value.$ref} (${err.message})`);
      return null;
    }
  }
  if (Array.isArray(value)) return value.map((v) => resolveRefs(v, results, missing));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveRefs(v, results, missing)]));
  }
  return value;
}

/**
 * Push components to the browser as the model writes them.
 *
 * Nothing is sent until the root exists: a surface with no root renders as an
 * empty box, and an empty box that appears and then fills is worse than one
 * that appears already filled.
 */
function streamSurface(emit, spec, complete, results, live) {
  if (complete.length <= live.sent) return;
  if (!complete.some((c) => c.id === 'root')) return;
  if (complete.some((c) => !spec.components[c.component])) return; // Wait for the final validation.

  if (!live.surfaceId) {
    live.surfaceId = `s${Date.now().toString(36)}`;
    emit({ createSurface: { surfaceId: live.surfaceId, catalogId: spec.id } });
  }

  const missing = [];
  const batch = resolveRefs(complete.slice(live.sent), results, missing);

  // A $ref that cannot resolve yet is not an error mid-stream. Leave `sent`
  // where it was so the component is retried on the next delta, and let the
  // final pass catch it either way.
  if (missing.length) return;

  live.sent = complete.length;
  emit({ updateComponents: { surfaceId: live.surfaceId, components: batch } });
}

/**
 * Turn one complete render_ui call into the A2UI-shaped message sequence.
 *
 * If the surface was already opened by `streamSurface`, this re-sends every
 * component into it. The protocol is idempotent — components are keyed by id —
 * so the ones already on screen are no-ops and only the last, still-unsent one
 * actually paints.
 */
export function emitSurface(emit, spec, input, { surfaceId, results = new Map(), created = false } = {}) {
  surfaceId ??= `s${Date.now().toString(36)}`;

  const missing = [];
  if (results.size) {
    const before = JSON.stringify(input).length;
    const refs = (JSON.stringify(input).match(/"\$ref"/g) ?? []).length;
    input = resolveRefs(input, results, missing);
    // How much data the model pointed at rather than retyped. Every character
    // it does not emit is roughly a quarter-token the user does not wait for.
    console.log(`[render_ui] ${refs} refs, ${before} chars generated -> ${JSON.stringify(input).length} chars rendered`);
  }
  if (missing.length) {
    emit({ error: { message: `The agent referenced data that does not exist: ${missing.join(', ')}` } });
    return;
  }

  const components = Array.isArray(input?.components) ? input.components : [];
  if (!components.some((c) => c?.id === 'root')) {
    emit({ error: { message: 'The agent built a surface with no root component.' } });
    return;
  }

  const unknown = components.filter((c) => !spec.components[c.component]);
  if (unknown.length) {
    // Cannot happen while the enum holds, but a catalog can be edited out from
    // under a cached prompt. Fail loudly rather than rendering a hole.
    emit({ error: { message: `Agent used unknown components: ${unknown.map((c) => c.component).join(', ')}` } });
    return;
  }

  if (!created) emit({ createSurface: { surfaceId, catalogId: spec.id } });
  if (input.data && typeof input.data === 'object') {
    emit({ updateDataModel: { surfaceId, path: '/', contents: input.data } });
  }
  emit({ updateComponents: { surfaceId, components } });

  // The spoken reply rides inside the call, because OpenAI never writes prose
  // beside a tool call. Emitted last so it lands with the finished surface.
  if (typeof input.summary === 'string' && input.summary.trim()) {
    emit({ textReset: {} });
    emit({ textDelta: { text: input.summary.trim() } });
  }
}
