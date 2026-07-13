import { toolName, capResult } from './index.js';

/**
 * Glean — enterprise search across a company's documents.
 *
 * Auth (developers.glean.com):
 *   user-scoped token   Authorization: Bearer <token>
 *   global token        Authorization: Bearer <token> + X-Glean-ActAs: user@co
 *   OAuth token         Authorization: Bearer <token> + X-Glean-Auth-Type: OAUTH
 *
 * `actAs` matters for more than convenience: Glean applies the acting user's
 * document permissions. Passing the end user through means the agent can only
 * surface what that person could already find themselves — the permission model
 * is Glean's, not ours, which is exactly where it belongs.
 */
export function gleanConnector(config) {
  const instance = config.instance ?? process.env.GLEAN_INSTANCE;
  const token = config.token ?? process.env.GLEAN_TOKEN;
  if (!instance || !token) throw new Error('needs `instance` and `token` (or GLEAN_INSTANCE / GLEAN_TOKEN)');

  const baseUrl = config.baseUrl ?? `https://${instance}-be.glean.com/rest/api/v1`;
  const id = config.id ?? 'glean';

  const headers = () => {
    const h = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
    if (config.authType === 'oauth') h['x-glean-auth-type'] = 'OAUTH';
    if (config.actAs) h['x-glean-actas'] = config.actAs;
    return h;
  };

  async function post(path, body, signal) {
    const res = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(body),
      signal,
    });
    if (!res.ok) throw new Error(`Glean ${path} returned ${res.status} ${res.statusText}`);
    return res.json();
  }

  return {
    id,
    label: config.label ?? 'Glean',
    type: 'glean',

    describe: () =>
      'Company knowledge — documents, wikis, tickets, chat threads, code. Search it when the ' +
      'answer lives in prose someone wrote, not in a metric. Results carry a title, a URL, a ' +
      'snippet, and the source system. Always cite the URL in the surface you render.',

    tools: () => [
      {
        name: toolName(id, 'search'),
        description:
          'Search company documents in Glean. Use a natural-language query, not keywords. ' +
          'Returns ranked results with snippets and URLs. Search again with a narrower query ' +
          'rather than asking for a huge page size.',
        input_schema: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'What to look for, phrased as the user would say it.' },
            pageSize: { type: 'integer', description: 'How many results, 1-25. Default 10.' },
            datasource: { type: 'string', description: 'Optional: restrict to one source, e.g. "confluence", "jira", "github".' },
          },
          required: ['query'],
        },
      },
    ],

    async call(name, input, { signal } = {}) {
      if (name !== toolName(id, 'search')) throw new Error(`Unknown Glean tool "${name}"`);

      const body = {
        query: String(input.query ?? ''),
        pageSize: Math.min(25, Math.max(1, Number(input.pageSize) || 10)),
      };
      if (input.datasource) {
        body.requestOptions = { facetFilters: [{ fieldName: 'datasource', values: [{ value: input.datasource, relationType: 'EQUALS' }] }] };
      }

      const json = await post('/search', body, signal);

      // Glean's raw payload is deeply nested and mostly irrelevant to the model.
      // Flatten to what a rendered answer actually needs — every extra field is
      // context-window rent paid on every later turn.
      const results = (json.results ?? []).map((r) => ({
        title: r.title ?? r.document?.title ?? '(untitled)',
        url: r.url ?? r.document?.url,
        datasource: r.document?.datasource,
        updatedAt: r.document?.metadata?.updateTime,
        author: r.document?.metadata?.author?.name,
        snippet: (r.snippets ?? []).map((s) => s.snippet ?? s.text).filter(Boolean).join(' … ').slice(0, 600),
      }));

      return capResult({ query: body.query, count: results.length, results });
    },

    async health() {
      try {
        const res = await fetch(`${baseUrl}/search`, {
          method: 'POST',
          headers: headers(),
          body: JSON.stringify({ query: 'test', pageSize: 1 }),
        });
        return res.ok ? { ok: true } : { ok: false, detail: `HTTP ${res.status}` };
      } catch (err) {
        return { ok: false, detail: err.message };
      }
    },
  };
}
