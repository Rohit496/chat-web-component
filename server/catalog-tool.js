// Turns a catalog spec into (a) the prose the model reads and (b) the tool
// schema that bounds what it can emit. Both are derived — there is no second
// place to update when a component is added.

/** A compact, model-facing description of every component in the catalog. */
export function describeCatalogSpec(spec) {
  return Object.entries(spec.components)
    .map(([name, def]) => {
      const props = Object.entries(def.props ?? {})
        .map(([prop, schema]) => {
          const type = schema.enum ? schema.enum.join('|') : (schema.type ?? 'any');
          const note = schema.description ? ` — ${schema.description}` : '';
          return `      ${prop}: ${type}${note}`;
        })
        .join('\n');

      const kind = def.container ? ' [container: renders its children]' : '';
      return `  ${name}${kind}\n    ${def.description}` + (props ? `\n    props:\n${props}` : '');
    })
    .join('\n\n');
}

/**
 * The single tool the model is given. `component` is an enum of the catalog's
 * component names, so a hallucinated component name is a schema violation the
 * API rejects before it ever reaches the browser.
 *
 * `props` stays an open object: each component has a different prop shape, and
 * JSON Schema cannot express "props must match the shape for whichever value
 * `component` took" in a form the strict-tool validator accepts. The browser
 * treats every prop as untrusted and never renders it as markup.
 */
export function renderUiTool(spec) {
  const names = Object.keys(spec.components);

  return {
    name: 'render_ui',
    // Without this the API buffers and validates the whole tool argument before
    // streaming any of it: the block opens, then six seconds of silence, then
    // every delta at once. Eager streaming lets each component reach the browser
    // as the model writes it. The trade is that a truncated generation can yield
    // invalid JSON, which is why the scanner only ever emits objects whose
    // braces have closed, and why the final payload is validated again.
    eager_input_streaming: true,
    description:
      'Render a rich UI surface into the chat window. Call this for any answer with structure ' +
      'to it — configuration, comparisons, lists of records, health, metrics. Emit a flat list ' +
      'of components; exactly one must have id "root".',
    input_schema: {
      type: 'object',
      properties: {
        // The spoken reply travels inside the call, not beside it. Claude will
        // happily write prose in the same message as a tool call; OpenAI will
        // not — it emits the call alone. Putting the sentence in the arguments
        // makes the answer arrive the same way on both.
        summary: {
          type: 'string',
          description:
            'One or two plain sentences answering the question, shown as your chat reply. ' +
            'Do not describe what the surface already shows; say what it means.',
        },
        components: {
          type: 'array',
          description: 'Flat component list. Containers reference children by id.',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'Unique within this surface. One must be "root".' },
              component: { type: 'string', enum: names },
              props: { type: 'object', description: 'Props for this component, per its schema.' },
              children: {
                type: 'array',
                items: { type: 'string' },
                description: 'Ids of child components. Container components only.',
              },
            },
            required: ['id', 'component'],
          },
        },
        data: {
          type: 'object',
          description:
            'Optional shared data model. A prop may be { "$bind": "/json/pointer" } to read from ' +
            'it instead of repeating a value. Omit unless two components share the same data.',
        },
      },
      required: ['summary', 'components'],
    },
  };
}
