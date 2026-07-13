import { collectTools, describeSources } from './connectors/index.js';
import { langPrompt, langRules, stateBlock } from './openui-lang.js';

const MAX_STEPS = 8;
const DEBUG = process.env.AGENT_CHAT_DEBUG === '1';

/**
 * One turn, in OpenUI Lang.
 *
 * The shape is unchanged: the model queries the team's typed data tools, then
 * answers. What changed is the answer. There is no `render_ui` tool — the
 * model's entire final message *is* the UI, written in a line-oriented language
 * that streams. The parser runs in the browser, so a component paints the
 * moment its line closes.
 *
 * Both constraints survive the move. The model may only name components from
 * the team's catalog, because `generatePrompt` builds the signatures from the
 * catalog and the parser validates against the same schema. And the language
 * has no eval, no scripting, and no function props — it is data, not code.
 */
export async function runLangTurn({ provider, team, messages, emit, signal }) {
  const spec = team.spec;
  const connectors = team.connectors ?? [];

  for (const connector of connectors) {
    if (!connector.prepare) continue;
    try {
      await connector.prepare();
    } catch (err) {
      emit({ error: { message: `${connector.label} is unavailable: ${err.message}` } });
    }
  }

  const { tools: dataTools, owners } = collectTools(connectors);
  const tools = provider.formatTools(dataTools); // No render_ui: the reply is the UI.

  // Tool results, keyed by the name the model will reference them by.
  const results = new Map();
  const history = provider.initHistory(messages);

  const buildSystem = () =>
    [
      team.systemPrompt,
      '',
      'YOUR DATA SOURCES. You have no facts except what these tools return. Never answer from',
      'memory, never invent a number, and never describe data you did not fetch. If a question',
      'cannot be answered with these tools, say exactly that.',
      '',
      describeSources(connectors),
      '',
      'WHEN NOT TO DRAW ANYTHING. The body of your Screen is drawn onto the user\'s real',
      'application page, so it is reserved for answers made of data you fetched. When the user',
      'greets you, thanks you, makes small talk, asks what you can do, or asks about anything',
      'your tools do not cover, answer with an empty body: Screen(Reply("..."), []). Never draw',
      'a menu, a welcome card, or a list of suggestions — an empty page is the correct state',
      'until there is a real answer to show.',
      '',
      'CHOOSING A FORM. Pick by the job the data does, not by what is impressive:',
      '  one number            -> StatTile. Never a one-bar chart, never a two-slice Donut.',
      '  change over time      -> LineChart. Two measures on different scales (requests and',
      '                           latency) are TWO LineCharts, never two axes on one.',
      '  comparing categories  -> BarChart.',
      '  part of a whole       -> Donut, at most 6 segments, and not for values that are close.',
      '  many records          -> DataGrid, not Table, whenever there are more than about 8 rows',
      '                           or the user might sort, search, or filter. Send every row; the',
      '                           browser sorts and paginates locally.',
      '  several of the above  -> Dashboard as the root of the body.',
      langRules(results),
      '',
      langPrompt(spec),
    ].join('\n');

  for (let step = 0; step < MAX_STEPS; step++) {
    emit({ status: { text: step === 0 ? 'Thinking' : 'Reading the results' } });

    // The state block costs the model nothing — it never sees it. Sent before
    // the model's own text so the browser's parser has the data in hand by the
    // time a component references it.
    let preludeSent = false;
    const sendPrelude = () => {
      if (preludeSent) return;
      preludeSent = true;
      const block = stateBlock(results);
      if (block) emit({ uiDelta: { text: block } });
    };

    let wrote = 0;
    const { toolCalls: calls, refusal } = await provider.runStep({
      system: buildSystem(),
      tools,
      history,
      signal,
      effort: results.size ? 'medium' : 'low',

      onText: (delta) => {
        if (!wrote) {
          emit({ status: { text: 'Composing the answer' } });
          sendPrelude();
        }
        wrote += delta.length;
        emit({ uiDelta: { text: delta } });
      },

      onToolStart: (name) => {
        const owner = owners.get(name);
        emit({ status: { text: `${owner?.label ?? 'Data'}: ${humanize(name, owner?.id ?? '')}`, tool: name } });
      },

      onArgsDelta: () => {},
    });

    if (refusal) {
      emit({ status: null });
      emit({ error: { message: 'The model declined to answer that.' } });
      return;
    }

    // No tool calls means the model has answered — and in this mode the answer
    // is the UI, already streamed.
    if (!calls.length) {
      if (DEBUG) console.log(`[lang] model wrote ${wrote} chars of OpenUI Lang`);
      emit({ status: null });
      emit({ uiEnd: {} });
      return;
    }

    const toolResults = await Promise.all(
      calls.map(async (call) => {
        const connector = owners.get(call.name);
        if (!connector) return { id: call.id, content: `No such tool "${call.name}".`, isError: true };

        try {
          const data = await connector.call(call.name, call.input ?? {}, { signal });

          // One tool can be called twice in a turn. Each result gets its own
          // $state name, and the model is told that name in the result itself.
          let key = call.name;
          for (let i = 2; results.has(key); i++) key = `${call.name}_${i}`;
          try {
            results.set(key, JSON.parse(String(data)));
          } catch {
            // Prose, or JSON the connector truncated because it was too large.
            // Either way there is nothing for the browser to resolve, so the
            // model must not be handed a name it would reference. Telling it
            // the data exists and then shipping no declaration is how a chart
            // ends up quietly claiming there is nothing to show.
            return {
              id: call.id,
              content:
                `${data}\n\n[This result cannot be referenced as $${key} — it is not whole JSON. ` +
                `Do not write $${key} anywhere. Either narrow the query and call the tool again, ` +
                `or answer in the Reply text without drawing it.]`,
            };
          }
          return { id: call.id, content: `[data_ref: ${key}]\n${data}` };
        } catch (err) {
          console.error(`[${connector.id}] ${call.name}:`, err.message);
          return { id: call.id, content: `Tool failed: ${err.message}`, isError: true };
        }
      }),
    );

    provider.pushToolResults(history, toolResults);
  }

  emit({ status: null });
  emit({ error: { message: `Gave up after ${MAX_STEPS} tool calls without answering.` } });
}

const humanize = (toolName, connectorId) => toolName.replace(`${connectorId}_`, '').replace(/_/g, ' ');
