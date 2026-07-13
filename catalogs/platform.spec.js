import { extendSpec } from '../src/catalog.js';
import baseSpec from './base.spec.js';

// A team catalog is the base catalog plus whatever components are specific to
// how this team thinks about its own configuration. Adding one component here
// (and its renderer in platform.js) is the entire cost of teaching this team's
// agent to draw a new kind of answer.

export const platformSpec = extendSpec(baseSpec, {
  id: 'https://acme.dev/catalogs/platform@1',
  description:
    'Catalog for the Platform team. Renders answers about services, environments, ' +
    'deployment configuration, and infrastructure health.',

  components: {
    ServiceGrid: {
      required: ["services"],
      description:
        'The preferred way to answer "what services do we run" or "what is the health of X". ' +
        'Renders one tile per service with its health, version, and replica count. Use this ' +
        'instead of Table whenever the records are services.',
      props: {
        services: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              health: { type: 'string', enum: ['ok', 'warn', 'danger', 'unknown'] },
              version: { type: 'string' },
              replicas: { type: 'string' },
              environment: { type: 'string' },
            },
            required: ['name', 'health'],
          },
        },
      },
    },

    ConfigDiff: {
      required: ["entries"],
      description:
        'Answers "what is different between environment A and B". One row per setting that ' +
        'differs. Do not use it to list settings that are the same.',
      props: {
        left: { type: 'string', description: 'Name of the left environment, e.g. "staging".' },
        right: { type: 'string', description: 'Name of the right environment, e.g. "production".' },
        entries: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              key: { type: 'string' },
              left: { type: 'string' },
              right: { type: 'string' },
              severity: { type: 'string', enum: ['info', 'warn', 'danger'] },
            },
            required: ['key'],
          },
        },
      },
    },
  },
});

export default platformSpec;
