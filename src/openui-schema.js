/**
 * Derives an OpenUI library from a catalog spec.
 *
 * The spec stays the single source of truth. The server turns it into a system
 * prompt; the browser turns it into a parser schema. Neither hand-maintains a
 * second description of the components, exactly as before — only the wire
 * format below it changed.
 *
 * Two components exist here and nowhere else:
 *
 *   Screen(reply, body)   the root. `reply` is spoken in the chat; `body` is
 *                         drawn onto the page. One statement carries both, so a
 *                         greeting is `Screen(Reply("Hi"), [])` — an empty page,
 *                         which is exactly the correct state for small talk.
 *   Reply(text)           the spoken sentence.
 *
 * OpenUI Lang is positional: `Card("Traffic", [chart])`. The order of a
 * component's props therefore *is* its call signature, so the order in the spec
 * is load-bearing and `children` always comes last.
 */

export const ROOT = 'Screen';

/** JSON Schema type → the type name written into a signature. */
function typeOf(schema) {
  if (!schema) return 'any';
  if (schema.enum) return schema.enum.map((v) => `"${v}"`).join(' | ');
  if (schema.type === 'integer') return 'number';
  if (schema.type === 'array') {
    const items = schema.items;
    if (items?.type === 'object' && items.properties) {
      const inner = Object.entries(items.properties)
        .map(([k, v]) => `${k}: ${typeOf(v)}`)
        .join(', ');
      return `{${inner}}[]`;
    }
    return `${typeOf(items)}[]`;
  }
  return schema.type ?? 'any';
}

/**
 * The call signature, in order.
 *
 * OpenUI Lang binds arguments by position, so `Card("Traffic", [chart])` would
 * bind the chart to whatever the second prop happens to be. Required props must
 * therefore come first and optionals last, or every optional prop a component
 * declares silently shifts the meaning of the arguments after it. `children` is
 * required for a container and sits at the end of the required group, so a card
 * reads `Card([chart], "Traffic")`.
 */
function orderedProps(def) {
  const props = def.props ?? {};
  const required = (def.required ?? []).filter((p) => props[p]);
  const optional = Object.keys(props).filter((p) => !required.includes(p));

  const ordered = required.map((p) => [p, props[p], true]);
  if (def.container) ordered.push(['children', { type: 'array', description: 'Child components.' }, true]);
  ordered.push(...optional.map((p) => [p, props[p], false]));
  return ordered;
}

const signature = (name, def) =>
  `${name}(${orderedProps(def)
    .map(([prop, schema, req]) => `${prop}${req ? '' : '?'}: ${typeOf(schema)}`)
    .join(', ')})`;

/** What `createStreamingParser` needs: positional args are mapped by this order. */
export function libraryJSONSchema(spec) {
  const $defs = {
    [ROOT]: {
      description: 'Root. Exactly one per response.',
      properties: { reply: { type: 'object' }, body: { type: 'array' } },
      required: ['reply', 'body'],
    },
    Reply: {
      description: 'Your spoken reply.',
      properties: { text: { type: 'string' } },
      required: ['text'],
    },
  };

  for (const [name, def] of Object.entries(spec.components)) {
    const ordered = orderedProps(def);
    $defs[name] = {
      description: def.description,
      properties: Object.fromEntries(ordered.map(([prop, schema]) => [prop, schema])),
      required: ordered.filter(([, , req]) => req).map(([prop]) => prop),
    };
  }
  return { $defs };
}

/** What `generatePrompt` needs: one signature and description per component. */
export function promptComponents(spec) {
  const components = {
    [ROOT]: {
      signature: `${ROOT}(reply: Reply, body: Component[])`,
      description:
        'The whole answer. `reply` is spoken to the user in the chat. `body` is drawn onto ' +
        'the application page. For a greeting, small talk, or anything your tools cannot ' +
        'answer, use an empty body: Screen(Reply("..."), []).',
    },
    Reply: {
      signature: 'Reply(text: string)',
      description:
        'One or two plain sentences. No markdown, no bullet lists. Do not describe what the ' +
        'body already shows — say what it means.',
    },
  };

  for (const [name, def] of Object.entries(spec.components)) {
    components[name] = { signature: signature(name, def), description: def.description };
  }
  return components;
}
