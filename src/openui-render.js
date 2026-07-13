import { createStreamingParser, evaluate, isASTNode } from '@openuidev/lang-core';
import { libraryJSONSchema, ROOT } from './openui-schema.js';

/**
 * Renders a stream of OpenUI Lang into DOM using the team's own catalog
 * renderers. The language decides *what* to draw; the catalog still decides
 * *how*, so ECharts, Tabulator, and the design tokens are untouched.
 *
 * The interesting problem is deciding when a half-written component is safe to
 * draw. The parser's `partial` flag does not answer that: it marks the whole
 * statement, so the first tile of a dashboard stays `partial` until the final
 * `)` of the last one. Gating on it paints nothing until the model stops typing,
 * which is the thing we are trying to avoid.
 *
 * The signal that a node is finished is that the parser has moved on to its next
 * sibling. So a node is *settled* when a later sibling exists, or when its
 * parent is. Settled nodes are drawn; the one still being typed is drawn too,
 * as soon as its required props are present — with one exception. A literal
 * array grows an element at a time, and rebuilding a chart or a grid per element
 * is both slow and ugly, so a leaf holding one waits until it settles. Data
 * arriving by `$state` reference is exempt: it is complete the moment it parses.
 */
/**
 * Resolve `$state` references wherever they appear, not just at the top of a
 * prop. The model routinely writes them inside a literal it built by hand —
 *
 *     series = [{name: "Requests/min", points: $demo_get_metrics.points}]
 *
 * and a reference left unresolved is not an error anyone sees. It reaches the
 * renderer as an AST object, so a chart reports "no data" and a table cell
 * prints `[object Object]`: the two most confusing outcomes available.
 */
function resolve(value, ctx, depth = 0) {
  if (depth > 16 || value == null) return value;
  if (isASTNode(value)) {
    assertDeclared(value, ctx.state);
    return evaluate(value, ctx);
  }
  if (Array.isArray(value)) return value.map((v) => resolve(v, ctx, depth + 1));
  if (typeof value === 'object') {
    if (value.type === 'element') return value; // a child component, not data
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolve(v, ctx, depth + 1)]));
  }
  return value;
}

/**
 * A `$state` the server never sent still appears in `stateDeclarations`, valued
 * `null` — the parser registers a name the moment something references it. And
 * `evaluate` swallows a throwing `getState` and hands back `null` regardless.
 *
 * So the check has to happen before evaluation. It matters because the two
 * outcomes are opposite claims: a chart given `null` prints "nothing to
 * compare", which tells the reader the data is empty. Usually it means the
 * result was too large to inject and got truncated. That must look like a
 * fault, not like an answer.
 */
function assertDeclared(node, state, depth = 0) {
  if (depth > 16 || !node || typeof node !== 'object') return;
  if (node.k === 'StateRef' && state?.[node.n] == null) {
    throw new Error(`${node.n} was never sent to the browser (the tool result may have been too large)`);
  }
  for (const v of Object.values(node)) assertDeclared(v, state, depth + 1);
}

export class LangSurface {
  #catalog;
  #parser;
  #onAction;
  #onReply;
  #onPaint;
  #cache = new Map(); // path → { key, el }
  #queued = false;
  #reply = '';
  #painted = false;

  constructor(catalog, { onAction, onReply, onPaint } = {}) {
    this.#catalog = catalog;
    this.#onAction = onAction ?? (() => {});
    this.#onReply = onReply ?? (() => {});
    this.#onPaint = onPaint ?? (() => {});

    // Built from the same catalog the renderers come from, so the model cannot
    // name a component this browser does not have.
    this.#parser = createStreamingParser(libraryJSONSchema(catalog), ROOT);

    this.root = document.createElement('div');
    this.root.className = 'ac-surface';
  }

  /** Feed the next chunk of language. Safe to call per token. */
  push(chunk) {
    this.#parser.push(chunk);
    if (this.#queued) return;
    this.#queued = true;
    queueMicrotask(() => {
      this.#queued = false;
      this.#render();
    });
  }

  /** The stream is over: everything left is settled, so draw it. */
  end() {
    this.#render();
  }

  #render() {
    const result = this.#parser.getResult();
    const screen = result.root;
    if (!screen || screen.typeName !== ROOT) return;

    const state = result.stateDeclarations ?? {};
    const ctx = { state, getState: (name) => state[name], resolveRef: () => undefined };

    // Small talk and refusals come back as a reply with an empty body. They
    // belong in the chat, and the host's page stays untouched.
    const text = screen.props.reply?.props?.text;
    if (typeof text === 'string' && text !== this.#reply) {
      this.#reply = text;
      this.#onReply(text);
    }

    const body = screen.props.body ?? [];
    const settled = !screen.partial;
    const els = body
      .map((node, i) => this.#build(node, ctx, `${i}`, settled || i < body.length - 1))
      .filter(Boolean);

    this.root.replaceChildren(...els);

    if (els.length && !this.#painted) {
      this.#painted = true;
      this.#onPaint();
    }
  }

  #build(node, ctx, path, settled) {
    if (!node || node.type !== 'element') return null;

    const def = this.#catalog.components[node.typeName];
    if (!def) return this.#error(`"${node.typeName}" is not a component in this catalog.`);

    const raw = node.props ?? {};

    // Not enough of it has arrived to draw anything truthful yet.
    for (const name of def.required ?? []) {
      if (name !== 'children' && raw[name] === undefined) return null;
    }

    // A leaf whose data is still growing: wait. `$state` refs are AST nodes,
    // already complete, and do not trip this.
    if (!settled && !def.container && Object.values(raw).some(Array.isArray)) return null;

    const props = {};
    for (const [name, value] of Object.entries(raw)) {
      if (name === 'children') continue;
      try {
        props[name] = resolve(value, ctx);
      } catch (err) {
        return this.#error(`${node.typeName}.${name} could not be resolved: ${err.message}`);
      }
    }

    const kids = raw.children ?? [];
    const children = kids
      .map((kid, i) => this.#build(kid, ctx, `${path}.${i}`, settled || i < kids.length - 1))
      .filter(Boolean);

    // A container is a div: rebuilding it re-attaches the children it is handed,
    // which are themselves cached. A leaf may own a chart or a table, so it is
    // rebuilt only when its props actually change.
    const key = JSON.stringify([node.typeName, props]);
    const cached = this.#cache.get(path);
    if (cached && cached.key === key && !def.container) return cached.el;
    if (cached && cached.key !== key) this.#dispose(cached.el);

    let el;
    try {
      el = def.render(props, {
        children,
        dispatch: (action, payload) => this.#onAction({ action, payload }),
        data: {},
      });
    } catch (err) {
      return this.#error(`${node.typeName} could not be rendered: ${err.message}`);
    }
    if (!(el instanceof HTMLElement)) {
      return this.#error(`${node.typeName} did not render to an element.`);
    }

    this.#cache.set(path, { key, el });
    return el;
  }

  /** ECharts and Tabulator hold instances; detaching the node is not enough. */
  #dispose(el) {
    try {
      this.#catalog.dispose?.(el);
    } catch {
      /* a broken dispose must not take the render down with it */
    }
  }

  destroy() {
    for (const { el } of this.#cache.values()) this.#dispose(el);
    this.#cache.clear();
    this.root.remove();
  }

  #error(message) {
    const el = document.createElement('div');
    el.className = 'ac-render-error';
    el.textContent = message;
    return el;
  }
}
