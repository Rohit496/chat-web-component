// RFC 6901 JSON Pointer resolution, plus the `{ $bind: "/path" }` prop form
// the agent uses to point a component prop at the surface's data model.

export function resolvePointer(root, pointer) {
  if (pointer === '' || pointer === '/') return root;
  if (pointer[0] !== '/') throw new Error(`Not a JSON pointer: ${pointer}`);

  let node = root;
  for (const raw of pointer.slice(1).split('/')) {
    if (node == null) return undefined;
    const token = raw.replace(/~1/g, '/').replace(/~0/g, '~');
    node = Array.isArray(node) ? node[Number(token)] : node[token];
  }
  return node;
}

export function setPointer(root, pointer, value) {
  if (pointer === '' || pointer === '/') return value;

  const tokens = pointer
    .slice(1)
    .split('/')
    .map((t) => t.replace(/~1/g, '/').replace(/~0/g, '~'));
  const last = tokens.pop();

  let node = root;
  for (const token of tokens) {
    if (node[token] == null) node[token] = {};
    node = node[token];
  }
  node[last] = value;
  return root;
}

const isBinding = (v) => v !== null && typeof v === 'object' && typeof v.$bind === 'string';

// Walks a props object and replaces every `{ $bind }` with its value from the
// data model. Scoped bindings (no leading slash) resolve against `scope`,
// which is the current item when a component iterates a collection.
export function resolveProps(props, data, scope) {
  if (props == null || typeof props !== 'object') return props;

  if (isBinding(props)) {
    const path = props.$bind;
    return path[0] === '/'
      ? resolvePointer(data, path)
      : resolvePointer(scope ?? data, '/' + path);
  }

  if (Array.isArray(props)) return props.map((v) => resolveProps(v, data, scope));

  const out = {};
  for (const [k, v] of Object.entries(props)) out[k] = resolveProps(v, data, scope);
  return out;
}
