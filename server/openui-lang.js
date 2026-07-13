import { generatePrompt } from '@openuidev/lang-core';
import { promptComponents, ROOT } from '../src/openui-schema.js';

/**
 * The OpenUI Lang half of the agent.
 *
 * The model's entire response is the language — no tool-call JSON wrapping the
 * UI, and no prose beside it. `Screen(Reply("…"), [ … ])` carries both the
 * spoken sentence and the page, which is why a greeting is simply an empty body.
 *
 * Tool results never pass back through the model. They are injected into the
 * parse stream as `$state` declarations, so the model writes
 * `DataGrid(columns, $demo_list_deploys.deploys)` and fourteen rows cost it
 * eleven characters instead of two thousand. Same idea as the old `$ref`, but
 * it is now part of the language rather than a convention we invented.
 */

/** The syntax primer plus the component signatures, generated from the catalog. */
export function langPrompt(spec) {
  return generatePrompt({
    root: ROOT,
    components: promptComponents(spec),
    bindings: true, // $state references
    toolCalls: false, // Data tools are the API's, not the language's.
  });
}

/** How the model addresses a tool result it must not retype. */
export function stateName(dataRef) {
  return `$${dataRef}`;
}

/**
 * The `$state` lines the server prepends to the parse stream.
 *
 * These cost the model nothing — it never sees or writes them. They travel over
 * SSE to the browser, where the parser records them and `evaluate` resolves
 * `$demo_list_deploys.deploys` against them.
 */
export function stateBlock(results) {
  if (!results.size) return '';
  return (
    [...results.entries()].map(([ref, value]) => `${stateName(ref)} = ${JSON.stringify(value)}`).join('\n') + '\n'
  );
}

/** The rules that are ours rather than OpenUI's. */
export function langRules(results) {
  const refs = [...results.keys()];
  return [
    '',
    'DATA YOU HAVE ALREADY FETCHED IS AVAILABLE AS $state. Never retype it.',
    refs.length
      ? `Available now: ${refs.map((r) => stateName(r)).join(', ')}. Reach into them with a path, ` +
        `for example DataGrid(columns, ${stateName(refs[0])}.someField).`
      : 'Once you call a data tool, its result appears as a $variable named after the tool.',
    '',
    'A $state reference is a straight substitution — nothing reshapes it. When a tool\'s rows do not',
    'already carry the field names a prop expects, do NOT rewrite the rows one by one: pass the array',
    'as it is and name its fields. If get_metrics returned rows of `service` and `requestsPerMin`:',
    '  BarChart($demo_get_metrics.byService, "Requests per minute", "service", "requestsPerMin")',
    'Never write out `{label: …, value: …}` per row, and never index rows by number ([0], [1], …).',
    'Doing so silently freezes the answer to however many rows you happened to see.',
    '',
    'Arguments are positional. Required arguments come first, optional ones after, and a',
    "container's children are its first argument: Card([chart], \"Traffic\").",
  ].join('\n');
}
