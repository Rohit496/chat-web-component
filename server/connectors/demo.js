import { toolName, capResult } from './index.js';

/**
 * A connector over in-memory fixtures.
 *
 * It exists so the agent loop is exercised for real — the model must call a
 * tool to learn anything, exactly as it would against Glean or DataRobot —
 * without anyone needing a credential to run the demo. Swap it for a real
 * connector and nothing else changes.
 *
 * Its tools are derived from whichever fixtures it was handed, so the Platform
 * team gets service and deploy tools and the Data team gets pipeline and
 * freshness tools, from the same code.
 */
export function demoConnector(config) {
  const id = config.id ?? 'demo';
  const data = config.data ?? {};
  const n = (name) => toolName(id, name);

  /** [predicate, tool definition, handler] — only the applicable ones ship. */
  const DEFINITIONS = [
    [
      'services',
      {
        name: n('list_services'),
        description: 'Every running service with health, version, replica count, and environment.',
        input_schema: { type: 'object', properties: {} },
      },
      () => ({ services: data.services }),
    ],
    [
      'environments',
      {
        name: n('get_environment_config'),
        description: 'Configuration settings for one environment, or all of them if none is named.',
        input_schema: {
          type: 'object',
          properties: { environment: { type: 'string', description: 'e.g. "staging" or "production".' } },
        },
      },
      (input) => {
        if (!input.environment) return data.environments;
        const one = data.environments[input.environment];
        if (!one) throw new Error(`No environment "${input.environment}". Known: ${Object.keys(data.environments).join(', ')}.`);
        return { [input.environment]: one };
      },
    ],
    [
      'incidents',
      {
        name: n('list_incidents'),
        description: 'Open incidents, newest first.',
        input_schema: { type: 'object', properties: {} },
      },
      () => ({ incidents: data.incidents }),
    ],
    [
      'deploys',
      {
        name: n('list_deploys'),
        description:
          'Recent deploys. Returns every row — do not filter here just to make a table smaller, ' +
          'because a DataGrid filters and paginates in the browser.',
        input_schema: {
          type: 'object',
          properties: {
            service: { type: 'string' },
            env: { type: 'string' },
            status: { type: 'string', enum: ['success', 'failed', 'rolled-back'] },
          },
        },
      },
      (input) => {
        let rows = data.deploys;
        for (const key of ['service', 'env', 'status']) {
          if (input[key]) rows = rows.filter((r) => r[key] === input[key]);
        }
        return { count: rows.length, deploys: rows };
      },
    ],
    [
      'metrics',
      {
        name: n('get_metrics'),
        description:
          'A 24-hour time series. One metric per call — requests_per_min, error_rate_pct, or ' +
          'p99_latency_ms. Ask twice rather than plotting two scales on one chart. ' +
          'Use by_service for the traffic split.',
        input_schema: {
          type: 'object',
          properties: {
            metric: { type: 'string', enum: ['requests_per_min', 'error_rate_pct', 'p99_latency_ms', 'by_service'] },
          },
          required: ['metric'],
        },
      },
      (input) => {
        const m = data.metrics;
        if (input.metric === 'by_service') return { hours: m.hours, byService: data.trafficByService ?? [] };

        const key = { requests_per_min: 'requestsPerMin', error_rate_pct: 'errorRatePct', p99_latency_ms: 'p99LatencyMs' }[input.metric];
        if (!key || !m[key]) throw new Error(`No metric "${input.metric}".`);
        return { metric: input.metric, hours: m.hours, points: m[key] };
      },
    ],
    [
      'pipelines',
      {
        name: n('list_pipeline_runs'),
        description: 'Recent runs of one pipeline, newest first. Omit the name to list every pipeline.',
        input_schema: { type: 'object', properties: { pipeline: { type: 'string' } } },
      },
      (input) => {
        if (!input.pipeline) return { pipelines: Object.keys(data.pipelines) };
        const runs = data.pipelines[input.pipeline];
        if (!runs) throw new Error(`No pipeline "${input.pipeline}". Known: ${Object.keys(data.pipelines).join(', ')}.`);
        return { pipeline: input.pipeline, runs };
      },
    ],
    [
      'freshness',
      {
        name: n('get_dataset_freshness'),
        description: 'Every dataset with its current lag in minutes and its SLA in minutes.',
        input_schema: { type: 'object', properties: {} },
      },
      () => ({ datasets: data.freshness }),
    ],
  ];

  const active = DEFINITIONS.filter(([key]) => data[key] != null);
  const handlers = new Map(active.map(([, tool, handler]) => [tool.name, handler]));

  return {
    id,
    label: config.label ?? 'Demo data',
    type: 'demo',

    describe: () =>
      config.description ??
      'In-memory sample data for this demo: services and their health, per-environment ' +
      'configuration, open incidents, recent deploys, and 24 hours of traffic metrics.',

    tools: () => active.map(([, tool]) => tool),

    async call(name, input) {
      const handler = handlers.get(name);
      if (!handler) throw new Error(`Unknown demo tool "${name}"`);
      return capResult(handler(input ?? {}));
    },

    async health() {
      return { ok: true, detail: `${active.length} tools over fixtures` };
    },
  };
}
