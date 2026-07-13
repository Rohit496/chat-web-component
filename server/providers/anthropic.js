/**
 * Claude, via the Anthropic SDK.
 *
 * Fast mode (research preview, Opus 4.8/4.7) runs the same model at up to 2.5x
 * output tokens per second at premium pricing. It draws on a separate
 * rate-limit pool, so an organisation without that quota gets a 429 on the very
 * first request — caught here, warned once, and never attempted again.
 */
export function anthropicProvider() {
  const model = process.env.AGENT_CHAT_MODEL ?? 'claude-opus-4-8';
  const fast = process.env.AGENT_CHAT_FAST === '1';
  let fastDisabled = false;
  let client;

  /** Open the stream, retrying on the standard endpoint if fast mode has no quota. */
  async function runStream(params, signal, attach) {
    if (fast && !fastDisabled) {
      try {
        const stream = client.beta.messages.stream(
          { ...params, speed: 'fast', betas: ['fast-mode-2026-02-01'] },
          { signal },
        );
        attach(stream);
        return await stream.finalMessage();
      } catch (err) {
        if (err?.status !== 429) throw err;
        fastDisabled = true;
        console.warn('Fast mode is unavailable for this organisation (no quota). Falling back to standard.');
      }
    }
    const stream = client.messages.stream(params, { signal });
    attach(stream);
    return stream.finalMessage();
  }

  return {
    id: 'anthropic',
    model,

    async init() {
      const { default: Anthropic } = await import('@anthropic-ai/sdk');
      client = new Anthropic(); // Reads ANTHROPIC_API_KEY from the environment.
    },

    formatTools(tools) {
      return tools.map((tool) =>
        tool.name === 'render_ui'
          ? // Without this the API buffers and validates the whole argument
            // before streaming any of it, so the surface arrives all at once.
            { ...tool, eager_input_streaming: true }
          : tool,
      );
    },

    initHistory(messages) {
      return messages.map((m) => ({ role: m.role, content: m.content }));
    },

    async runStep({ system, tools, history, signal, effort, onText, onToolStart, onArgsDelta }) {
      const params = {
        model,
        max_tokens: 8000,
        thinking: { type: 'adaptive' },
        output_config: { effort },
        system,
        tools,
        messages: history,
      };

      let currentTool = null;
      const attach = (stream) => {
        stream.on('text', onText);
        stream.on('streamEvent', (event) => {
          if (event.type === 'content_block_start' && event.content_block?.type === 'tool_use') {
            currentTool = event.content_block.name;
            onToolStart(currentTool);
          }
        });
        stream.on('inputJson', (partial) => onArgsDelta(partial, currentTool));
      };

      const message = await runStream(params, signal, attach);
      if (message.stop_reason === 'refusal') return { refusal: true, toolCalls: [] };

      const toolCalls = message.content
        .filter((b) => b.type === 'tool_use')
        .map((b) => ({ id: b.id, name: b.name, input: b.input }));

      if (toolCalls.length) history.push({ role: 'assistant', content: message.content });
      return { toolCalls };
    },

    pushToolResults(history, results) {
      // Every tool_use must get a tool_result, in one user message, or the next
      // request 400s.
      history.push({
        role: 'user',
        content: results.map((r) => ({
          type: 'tool_result',
          tool_use_id: r.id,
          content: r.content,
          ...(r.isError ? { is_error: true } : {}),
        })),
      });
    },
  };
}
