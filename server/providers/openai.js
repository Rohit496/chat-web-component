/**
 * OpenAI, via Chat Completions.
 *
 * Three differences from Anthropic that the rest of the codebase must not see:
 *
 *  1. Tools are wrapped: `{ type: 'function', function: { name, parameters } }`.
 *  2. The system prompt is a message, not a top-level field.
 *  3. A tool call arrives with **no prose beside it**. Claude will write the
 *     answer in the same message as the call; OpenAI emits the call alone. That
 *     is why `render_ui` carries a required `summary` argument — the reply
 *     travels inside the call, and both providers behave identically.
 *
 * Argument deltas stream by default (no eager flag needed), so the component
 * scanner sees the surface being written and paints it as it arrives.
 */
export function openaiProvider() {
  const model = process.env.AGENT_CHAT_MODEL ?? 'gpt-5.5';
  let client;

  return {
    id: 'openai',
    model,

    async init() {
      const { default: OpenAI } = await import('openai');
      client = new OpenAI(); // Reads OPENAI_API_KEY from the environment.
    },

    formatTools(tools) {
      return tools.map((tool) => ({
        type: 'function',
        function: { name: tool.name, description: tool.description, parameters: tool.input_schema },
      }));
    },

    initHistory(messages) {
      return messages.map((m) => ({ role: m.role, content: m.content }));
    },

    async runStep({ system, tools, history, signal, onText, onToolStart, onArgsDelta }) {
      const stream = await client.chat.completions.create(
        {
          model,
          messages: [{ role: 'system', content: system }, ...history],
          tools,
          stream: true,
        },
        { signal },
      );

      let text = '';
      // Tool calls stream interleaved and are identified by index, not id —
      // the id arrives on the first fragment and the name may arrive later.
      const calls = new Map();

      for await (const chunk of stream) {
        const delta = chunk.choices?.[0]?.delta;
        if (!delta) continue;

        if (delta.content) {
          text += delta.content;
          onText(delta.content);
        }

        for (const call of delta.tool_calls ?? []) {
          const slot = calls.get(call.index) ?? { id: '', name: '', args: '' };
          if (call.id) slot.id = call.id;
          if (call.function?.name) {
            slot.name = call.function.name;
            onToolStart(slot.name);
          }
          if (call.function?.arguments) {
            slot.args += call.function.arguments;
            onArgsDelta(call.function.arguments, slot.name);
          }
          calls.set(call.index, slot);
        }
      }

      const raw = [...calls.values()].filter((c) => c.name);
      const toolCalls = raw.map((c) => ({ id: c.id, name: c.name, input: parseArgs(c.args, c.name) }));

      if (toolCalls.length) {
        // The assistant turn must carry the tool_calls verbatim, or the tool
        // results that follow have nothing to attach to.
        history.push({
          role: 'assistant',
          content: text || null,
          tool_calls: raw.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.args } })),
        });
      }

      return { toolCalls };
    },

    pushToolResults(history, results) {
      // One `tool` message per call, unlike Anthropic's single user message.
      for (const result of results) {
        history.push({ role: 'tool', tool_call_id: result.id, content: result.content });
      }
    },
  };
}

/**
 * The model does not always generate valid JSON. An unparseable argument is a
 * failed tool call, not a crash — return an empty object and let the caller's
 * validation reject it with a message the model can act on.
 */
function parseArgs(args, name) {
  try {
    return JSON.parse(args || '{}');
  } catch {
    console.warn(`openai: tool "${name}" produced invalid JSON arguments (${args.length} chars).`);
    return {};
  }
}
