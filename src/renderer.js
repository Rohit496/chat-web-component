import { resolveProps, setPointer } from './pointer.js';

const MAX_DEPTH = 32;

/**
 * Holds one agent-authored UI surface: an adjacency list of components keyed by
 * id, plus the data model their props bind into. Messages arrive incrementally
 * and out of order, so the tree is rebuilt from the map on every flush rather
 * than mutated in place. Rendered elements are cached per id and only rebuilt
 * when their definition or resolved props actually change.
 */
export class Surface {
  constructor(catalog, { onAction } = {}) {
    this.catalog = catalog;
    this.onAction = onAction ?? (() => {});
    this.components = new Map();
    this.data = {};
    this.root = document.createElement('div');
    this.root.className = 'ac-surface';
    this._cache = new Map();
    this._pending = false;
  }

  updateComponents(components) {
    for (const def of components) {
      if (!def?.id) continue;
      this.components.set(def.id, def);
    }
    this.schedule();
  }

  updateDataModel(path, contents) {
    this.data = setPointer(this.data, path ?? '/', contents);
    this.schedule();
  }

  // Batch every message in a stream chunk into a single paint.
  schedule() {
    if (this._pending) return;
    this._pending = true;
    queueMicrotask(() => {
      this._pending = false;
      this.render();
    });
  }

  render() {
    const rootDef = this.components.get('root');
    if (!rootDef) return;

    const el = this._build('root', 0);
    if (!el) return;
    if (this.root.firstChild !== el) this.root.replaceChildren(el);
  }

  _build(id, depth, scope) {
    if (depth > MAX_DEPTH) return this._error(`Component tree deeper than ${MAX_DEPTH} levels.`);

    const def = this.components.get(id);
    if (!def) return null; // Not streamed in yet — it will appear on a later flush.

    const spec = this.catalog.components[def.component];
    if (!spec) return this._error(`"${def.component}" is not in catalog "${this.catalog.id}".`);

    let props;
    try {
      props = resolveProps(def.props ?? {}, this.data, scope);
    } catch (err) {
      return this._error(`Binding failed for #${id}: ${err.message}`);
    }

    const children = (def.children ?? [])
      .map((childId) => this._build(childId, depth + 1, scope))
      .filter(Boolean);

    const key = JSON.stringify([def.component, props, def.children]);
    const cached = this._cache.get(id);
    if (cached && cached.key === key && !spec.container) return cached.el;

    const ctx = {
      children,
      dispatch: (action, payload) => this.onAction({ action, payload, surface: this }),
      // Lets a container re-render its children under a per-item scope.
      renderChild: (childId, itemScope) => this._build(childId, depth + 1, itemScope),
      data: this.data,
    };

    let el;
    try {
      el = spec.render(props, ctx);
    } catch (err) {
      return this._error(`${def.component} failed to render: ${err.message}`);
    }
    if (!(el instanceof HTMLElement)) {
      return this._error(`${def.component}.render() must return an HTMLElement.`);
    }

    el.dataset.acId = id;
    this._cache.set(id, { key, el });
    return el;
  }

  _error(message) {
    const el = document.createElement('div');
    el.className = 'ac-render-error';
    el.textContent = message;
    return el;
  }
}
