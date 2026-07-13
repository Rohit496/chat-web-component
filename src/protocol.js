// The wire format is A2UI-shaped: a stream of JSON objects, each carrying
// exactly one directive. Adopting this shape means a team can later swap this
// renderer for Google's official Lit/Angular/Flutter renderers without touching
// their agent.
//
//   { "createSurface":    { "surfaceId", "catalogId" } }
//   { "updateComponents": { "surfaceId", "components": [{ id, component, props, children }] } }
//   { "updateDataModel":  { "surfaceId", "path", "contents" } }
//   { "deleteSurface":    { "surfaceId" } }
//
// Three additions for chat, which A2UI leaves to the transport:
//
//   { "textDelta":     { "text" } }        incremental assistant prose
//   { "textReset":     {} }                discard the prose so far and start over
//   { "uiDelta":       { "text" } }        incremental OpenUI Lang (the answer *is* the UI)
//   { "uiEnd":         {} }                the language stream is complete
//   { "status":        { "text", "tool" } } a data tool is running; null clears it
//   { "error":         { "message" } }
//
// `textReset` exists because the model narrates before it calls a tool ("I'll
// check the health…"). That preamble is worth streaming — it is the only thing
// on screen while a slow query runs — but it is not part of the answer. When
// the data lands, the bubble is cleared and the real reply is written into it.

export const DIRECTIVES = [
  'createSurface',
  'updateComponents',
  'updateDataModel',
  'deleteSurface',
  'textDelta',
  'textReset',
  'uiDelta',
  'uiEnd',
  'status',
  'error',
];

/**
 * Reads an SSE response body and yields one parsed protocol message per event.
 * Malformed events are skipped rather than killing the stream — a truncated
 * chunk mid-generation should not blank the conversation.
 */
export async function* readEventStream(response, signal) {
  if (!response.ok) {
    throw new Error(`Agent endpoint returned ${response.status} ${response.statusText}`);
  }
  if (!response.body) throw new Error('Agent endpoint returned no body.');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const abort = () => reader.cancel().catch(() => {});
  signal?.addEventListener('abort', abort, { once: true });

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let boundary;
      while ((boundary = buffer.indexOf('\n\n')) !== -1) {
        const event = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);

        const payload = event
          .split('\n')
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trim())
          .join('\n');

        if (!payload || payload === '[DONE]') continue;
        try {
          yield JSON.parse(payload);
        } catch {
          // Ignore a partial or malformed event; the next one will be clean.
        }
      }
    }
  } finally {
    signal?.removeEventListener('abort', abort);
    reader.releaseLock?.();
  }
}

/** Applies one protocol message to the surface registry. */
export function applyMessage(msg, ctx) {
  if (msg.createSurface) {
    ctx.createSurface(msg.createSurface.surfaceId, msg.createSurface.catalogId);
  } else if (msg.updateComponents) {
    const { surfaceId, components } = msg.updateComponents;
    ctx.getSurface(surfaceId)?.updateComponents(components ?? []);
  } else if (msg.updateDataModel) {
    const { surfaceId, path, contents } = msg.updateDataModel;
    ctx.getSurface(surfaceId)?.updateDataModel(path, contents);
  } else if (msg.deleteSurface) {
    ctx.deleteSurface(msg.deleteSurface.surfaceId);
  } else if (msg.textDelta) {
    ctx.appendText(msg.textDelta.text ?? '');
  } else if (msg.uiDelta) {
    ctx.appendUI(msg.uiDelta.text ?? '');
  } else if (msg.uiEnd) {
    ctx.endUI?.();
  } else if (msg.textReset) {
    ctx.resetText();
  } else if ('status' in msg) {
    // `status: null` is the clear signal, so test for the key, not the value.
    ctx.setStatus(msg.status?.text ?? null);
  } else if (msg.error) {
    ctx.showError(msg.error.message ?? 'The agent hit an error.');
  }
}
