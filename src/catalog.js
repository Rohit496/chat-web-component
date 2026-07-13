// A catalog is the contract between a team's agent and the browser.
//
// The agent may only emit component names that exist here. The browser only
// knows how to draw components that exist here. Neither side can surprise the
// other, which is what makes an LLM-authored UI safe to render.
//
// It comes in two halves, and they live in separate files on purpose:
//
//   *.spec.js   pure data. Imported by BOTH the server (to constrain the model)
//               and the browser. Touches no DOM, so Node can read it.
//   *.js        the render functions. Browser only.
//
// One source of truth for what the model is allowed to say, and no way for the
// prompt to drift from the components that actually exist.

/** Merge a spec onto a base spec. Child components with the same name win. */
export function extendSpec(baseSpec, spec) {
  return {
    ...spec,
    description: spec.description ?? baseSpec.description,
    components: { ...baseSpec.components, ...spec.components },
  };
}

/**
 * Bind a spec to its renderers, checking that the two halves agree.
 * @param {object} spec       from a *.spec.js file
 * @param {Record<string, (props, ctx) => HTMLElement>} renderers
 */
export function defineCatalog(spec, renderers) {
  if (!spec?.id) throw new Error('A catalog spec needs an `id`.');

  const components = {};
  for (const [name, def] of Object.entries(spec.components)) {
    const render = renderers[name];
    if (typeof render !== 'function') {
      throw new Error(`Catalog "${spec.id}": "${name}" is in the spec but has no renderer.`);
    }
    if (!def.description) {
      throw new Error(`Catalog "${spec.id}": "${name}" has no description — the model needs one.`);
    }
    components[name] = { ...def, render };
  }

  for (const name of Object.keys(renderers)) {
    if (!components[name]) {
      throw new Error(`Catalog "${spec.id}": renderer "${name}" is not declared in the spec.`);
    }
  }

  return { id: spec.id, description: spec.description ?? '', components };
}

/** Pull the renderer map back out of a bound catalog, so a child can spread it. */
export function renderersOf(catalog) {
  return Object.fromEntries(Object.entries(catalog.components).map(([name, def]) => [name, def.render]));
}

/** Strip the renderers back off — the shape the server sends to the model. */
export function describeCatalog(catalog) {
  return {
    id: catalog.id,
    description: catalog.description,
    components: Object.fromEntries(
      Object.entries(catalog.components).map(([name, def]) => [
        name,
        { description: def.description, props: def.props ?? {}, container: !!def.container },
      ]),
    ),
  };
}
