import baseSpec from '../catalogs/base.spec.js';
import platformSpec from '../catalogs/platform.spec.js';
import dataSpec from '../catalogs/data.spec.js';
import { buildConnectors } from './connectors/index.js';

// Everything a team owns lives in one object: which catalog its agent may draw
// from, how its agent should behave, and which data sources it may query.
//
// `spec` and `catalogUrl` are OPTIONAL. Leave them out and the team gets the
// standard catalog — layout, text, tables, stat tiles, four chart types, and
// the interactive data grid — which is what most questions about most data
// need. Onboarding team #11 is then one entry here and nothing in the browser.
// Write a spec only to add a component the standard set does not have.
//
// `sources` is the per-team configuration the question was really about. Each
// entry names a connector type — glean, datarobot, mcp, demo — and a team turns
// on the ones it needs. Connectors whose credentials are missing are skipped
// with a warning, so one team's expired Glean token never takes down the rest.

const PLATFORM_FIXTURES = {
      services: [
        { name: 'api-gateway', health: 'ok', version: '4.2.1', replicas: '6', environment: 'production' },
        { name: 'auth-service', health: 'ok', version: '2.8.0', replicas: '4', environment: 'production' },
        { name: 'billing-worker', health: 'warn', version: '1.9.3', replicas: '2', environment: 'production' },
        { name: 'search-indexer', health: 'danger', version: '0.14.2', replicas: '1', environment: 'production' },
      ],
      environments: {
        staging: { replicas: 2, logLevel: 'debug', featureFlags: 'all-on', dbPool: 10, tlsMinVersion: '1.2' },
        production: { replicas: 6, logLevel: 'warn', featureFlags: 'gated', dbPool: 50, tlsMinVersion: '1.3' },
      },
      incidents: [
        { service: 'search-indexer', summary: 'OOMKilled 14 times in the last hour; memory limit is 512Mi.' },
        { service: 'billing-worker', summary: 'Retry queue depth 4,102 and climbing since 09:14 UTC.' },
      ],
      metrics: {
        hours: ['00:00', '02:00', '04:00', '06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00'],
        requestsPerMin: [9100, 8400, 8000, 9700, 14200, 17800, 18400, 18100, 17200, 15600, 12800, 10400],
        errorRatePct: [0.11, 0.09, 0.08, 0.12, 0.18, 0.24, 0.31, 0.29, 0.27, 0.22, 0.16, 0.13],
        p99LatencyMs: [180, 172, 168, 185, 204, 219, 212, 208, 214, 201, 190, 183],
      },
      trafficByService: [
        { service: 'api-gateway', requestsPerMin: 11200 },
        { service: 'auth-service', requestsPerMin: 4300 },
        { service: 'search-indexer', requestsPerMin: 1900 },
        { service: 'billing-worker', requestsPerMin: 1000 },
      ],
      deploys: [
        { id: 'd-8f21c4', service: 'api-gateway', author: 'r.mehta', env: 'production', status: 'success', durationSec: 214, when: 'Today 11:48' },
        { id: 'd-7a09b1', service: 'auth-service', author: 's.okafor', env: 'production', status: 'success', durationSec: 168, when: 'Today 10:12' },
        { id: 'd-6c55ff', service: 'billing-worker', author: 'j.lindqvist', env: 'production', status: 'failed', durationSec: 42, when: 'Today 08:30' },
        { id: 'd-6b12ae', service: 'search-indexer', author: 'r.mehta', env: 'production', status: 'rolled-back', durationSec: 355, when: 'Yesterday 19:04' },
        { id: 'd-5fd881', service: 'api-gateway', author: 'l.chen', env: 'staging', status: 'success', durationSec: 191, when: 'Yesterday 16:22' },
        { id: 'd-5a7730', service: 'auth-service', author: 'r.mehta', env: 'staging', status: 'success', durationSec: 143, when: 'Yesterday 14:55' },
        { id: 'd-4e2210', service: 'billing-worker', author: 's.okafor', env: 'staging', status: 'success', durationSec: 176, when: 'Yesterday 11:08' },
        { id: 'd-4bb019', service: 'search-indexer', author: 'j.lindqvist', env: 'production', status: 'failed', durationSec: 61, when: 'Mon 17:41' },
        { id: 'd-3d90cc', service: 'api-gateway', author: 'l.chen', env: 'production', status: 'success', durationSec: 228, when: 'Mon 15:19' },
        { id: 'd-3a1145', service: 'auth-service', author: 'r.mehta', env: 'production', status: 'success', durationSec: 155, when: 'Mon 12:03' },
        { id: 'd-2f88de', service: 'billing-worker', author: 'l.chen', env: 'staging', status: 'rolled-back', durationSec: 402, when: 'Mon 09:37' },
        { id: 'd-2c0417', service: 'search-indexer', author: 's.okafor', env: 'staging', status: 'success', durationSec: 187, when: 'Sun 20:14' },
        { id: 'd-1e77ba', service: 'api-gateway', author: 'j.lindqvist', env: 'staging', status: 'success', durationSec: 203, when: 'Sun 13:46' },
        { id: 'd-1a3305', service: 'auth-service', author: 'l.chen', env: 'production', status: 'failed', durationSec: 38, when: 'Sun 10:22' },
      ],
};

const DATA_FIXTURES = {
  pipelines: {
    orders_daily: [
      { startedAt: 'Today 06:00 UTC', status: 'success', duration: '4m 12s', rows: '1.2M' },
      { startedAt: 'Yesterday 06:00 UTC', status: 'success', duration: '4m 02s', rows: '1.1M' },
      { startedAt: 'Mon 06:00 UTC', status: 'failed', duration: '0m 31s', rows: '0' },
      { startedAt: 'Sun 06:00 UTC', status: 'skipped', duration: '—', rows: '0' },
    ],
    sessions_hourly: [
      { startedAt: 'Today 11:00 UTC', status: 'running', duration: '2m 40s', rows: '—' },
      { startedAt: 'Today 10:00 UTC', status: 'success', duration: '3m 05s', rows: '840k' },
    ],
  },
  freshness: [
    { name: 'orders_daily', lagMinutes: 42, slaMinutes: 120 },
    { name: 'sessions_hourly', lagMinutes: 18, slaMinutes: 60 },
    { name: 'customer_360', lagMinutes: 310, slaMinutes: 240 },
  ],
};

/**
 * Turn on a real source only when its credentials exist. A team's config is
 * declarative; whether it is *live* is a deployment question, and answering it
 * here keeps a missing token from becoming a 500 on the first question.
 */
const ifEnv = (name, source) => (process.env[name] ? [source] : []);

const TEAMS = {
  platform: {
    id: 'platform',
    heading: 'Platform Team',
    subheading: 'services · environments · health',
    description: 'Answers about services, environment drift, deploys, and infrastructure health.',
    catalogUrl: '/catalogs/platform.js',
    spec: platformSpec,
    systemPrompt: `You answer questions about the Platform team's infrastructure.

When you have data to show, an answer has two parts: a one- or two-sentence
spoken reply, and a rendered UI surface. Do not describe in prose what the
surface already shows — the prose is the summary, the surface is the detail.`,
    sources: [
      { type: 'demo', data: PLATFORM_FIXTURES },
      ...ifEnv('GLEAN_TOKEN', { type: 'glean' }),
      ...ifEnv('DATAROBOT_API_TOKEN', { type: 'datarobot' }),
      ...ifEnv('MCP_URL', { type: 'mcp' }),
    ],
  },

  data: {
    id: 'data',
    heading: 'Data Team',
    subheading: 'pipelines · freshness · contracts',
    description: 'Answers about pipeline runs, dataset freshness, schema contracts, and the warehouse.',
    catalogUrl: '/catalogs/data.js',
    spec: dataSpec,
    systemPrompt: `You answer questions about the Data team's pipelines and datasets.

When you have data to show, an answer has two parts: a one- or two-sentence
spoken reply, and a rendered UI surface. Prefer PipelineTimeline for runs and
FreshnessMeter for dataset lag — they exist so you never fall back to a generic
Table for those.`,
    sources: [
      { type: 'demo', data: DATA_FIXTURES, description: 'Pipeline runs and dataset freshness for this demo.' },
      ...ifEnv('GLEAN_TOKEN', { type: 'glean' }),
    ],
  },

  // Team #11, and what onboarding actually looks like: no catalog, no spec, no
  // renderers, nothing to build or host. Name the team, point it at its data,
  // and it draws stat tiles, charts, tables, and grids like the rest. Add
  // `spec` and `catalogUrl` later, if and only if it needs a component the
  // standard set does not have.
  starter: {
    id: 'starter',
    heading: 'Starter Team',
    subheading: 'no catalog · standard components',
    description: 'A team that configured nothing but its data source. Same UI, zero setup.',
    systemPrompt: `You answer questions about this team's data.

When you have data to show, an answer has two parts: a one- or two-sentence
spoken reply, and a rendered UI surface. Do not describe in prose what the
surface already shows.`,
    sources: [
      // In production this is the only line a team writes: point at their MCP
      // server and its own listTools() becomes the agent's toolset.
      ...ifEnv('MCP_URL', { type: 'mcp' }),
      { type: 'demo', data: PLATFORM_FIXTURES, description: 'Sample infrastructure data, so the demo works with no credentials.' },
    ],
  },
};

// Connectors are built once, at boot. MCP holds a live session; rebuilding one
// per request would reconnect on every question.
export const teams = Object.fromEntries(
  Object.entries(TEAMS).map(([id, team]) => [
    id,
    {
      ...team,
      // No spec means the standard components. The browser is told to load
      // nothing, and falls back to the catalog the widget ships with.
      spec: team.spec ?? baseSpec,
      catalogUrl: team.catalogUrl ?? null,
      connectors: buildConnectors(team.sources),
    },
  ]),
);

// Several teams can now share the standard catalog, so a catalog id no longer
// identifies a team. It is only ever used to check that the browser and the
// endpoint agree about which components exist.
export const teamServesCatalog = (team, catalogId) => team.spec.id === catalogId;

/**
 * What a team looks like to the connect screen. Deliberately excludes the
 * system prompt and the context loader — a browser has no business seeing
 * either. `components` is a count, not a list, so the discovery response stays
 * small; the browser learns the real component set by importing the catalog.
 */
export const publicTeam = (team) => ({
  id: team.id,
  heading: team.heading,
  // Which sources this team is wired to. Names and labels only — never a URL,
  // never a token. The connect screen shows them so a user can see at a glance
  // what the assistant is allowed to look at.
  sources: (team.connectors ?? []).map((c) => ({ id: c.id, type: c.type, label: c.label })),
  subheading: team.subheading ?? '',
  description: team.description ?? '',
  endpoint: `/api/${team.id}`,
  catalogUrl: team.catalogUrl,
  catalogId: team.spec.id,
  components: Object.keys(team.spec.components).length,
});
