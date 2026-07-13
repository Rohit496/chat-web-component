import { extendSpec } from '../src/catalog.js';
import baseSpec from './base.spec.js';

export const dataSpec = extendSpec(baseSpec, {
  id: 'https://acme.dev/catalogs/data@1',
  description:
    'Catalog for the Data team. Renders answers about pipelines, dataset freshness, ' +
    'schema contracts, and warehouse configuration.',

  components: {
    PipelineTimeline: {
      required: ["runs"],
      description:
        'Answers "how did pipeline X run recently". One row per run, newest first, with status ' +
        'and duration. Use it instead of Table whenever the records are pipeline runs.',
      props: {
        pipeline: { type: 'string' },
        runs: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              startedAt: { type: 'string', description: 'Human-readable timestamp.' },
              status: { type: 'string', enum: ['success', 'failed', 'running', 'skipped'] },
              duration: { type: 'string', description: 'e.g. "4m 12s".' },
              rows: { type: 'string', description: 'Rows processed, formatted, e.g. "1.2M".' },
            },
            required: ['startedAt', 'status'],
          },
        },
      },
    },

    FreshnessMeter: {
      required: ["datasets"],
      description:
        'Answers "is dataset X fresh". Shows lag against its SLA as a filled meter. A ' +
        'lagMinutes above slaMinutes renders as a breach, so pass both honestly.',
      props: {
        datasets: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              lagMinutes: { type: 'number' },
              slaMinutes: { type: 'number' },
            },
            required: ['name', 'lagMinutes', 'slaMinutes'],
          },
        },
      },
    },
  },
});

export default dataSpec;
