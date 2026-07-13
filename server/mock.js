import { emitSurface } from './agent.js';

// A keyword-matched stand-in for Claude, so the demo runs with no API key. The
// surfaces below are exactly the shape the real model is constrained to emit —
// which means the browser cannot tell the difference, and neither can a test.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const HOURS = ['00:00', '02:00', '04:00', '06:00', '08:00', '10:00', '12:00', '14:00', '16:00', '18:00', '20:00', '22:00'];

const DEPLOYS = [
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
];

const DEPLOY_GRID = {
  id: 'grid',
  component: 'DataGrid',
  props: {
    columns: [
      { key: 'id', label: 'Deploy' },
      { key: 'service', label: 'Service' },
      { key: 'env', label: 'Environment' },
      { key: 'author', label: 'Author' },
      { key: 'status', label: 'Status' },
      { key: 'durationSec', label: 'Duration (s)', type: 'number' },
      { key: 'when', label: 'When' },
    ],
    rows: DEPLOYS,
    filters: [{ key: 'env', label: 'environment' }, { key: 'status', label: 'status' }],
    searchPlaceholder: 'Search deploys, services, authors…',
    pageSize: 6,
    sortBy: 'durationSec',
    sortDir: 'desc',
  },
};

const PLAYBOOK = {
  platform: [
    {
      match: /dashboard|overview|everything|how are we|show me the numbers|traffic/i,
      text: 'Traffic peaked at 18.4k requests per minute around midday. Error rate has been climbing since 10:00 and is now at 0.31%.',
      components: [
        { id: 'root', component: 'Dashboard', children: ['s1', 's2', 's3', 's4', 'traffic', 'split', 'grid-card'] },
        {
          id: 's1',
          component: 'StatTile',
          props: {
            label: 'Requests / min', value: '18.4k', delta: '+4.2%', deltaDirection: 'good', deltaPeriod: 'vs last hour',
            trend: [9100, 8400, 8000, 9700, 14200, 17800, 18400, 18100, 17200, 15600, 12800, 10400],
          },
        },
        {
          id: 's2',
          component: 'StatTile',
          props: {
            label: 'p99 latency', value: '212ms', delta: '−18ms', deltaDirection: 'good', deltaPeriod: 'vs last hour',
            trend: [180, 172, 168, 185, 204, 219, 212, 208, 214, 201, 190, 183],
          },
        },
        {
          id: 's3',
          component: 'StatTile',
          props: {
            label: 'Error rate', value: '0.31%', delta: '+0.09%', deltaDirection: 'bad', deltaPeriod: 'vs last hour',
            trend: [0.11, 0.09, 0.08, 0.12, 0.18, 0.24, 0.31, 0.29, 0.27, 0.22, 0.16, 0.13],
          },
        },
        {
          id: 's4',
          component: 'StatTile',
          props: { label: 'Open incidents', value: '2', delta: '1 unacknowledged', deltaDirection: 'bad' },
        },
        { id: 'traffic', component: 'Card', props: { span: 'full' }, children: ['traffic-chart'] },
        {
          id: 'traffic-chart',
          component: 'LineChart',
          props: {
            title: 'Requests per minute',
            subtitle: 'Last 24 hours, by service',
            xLabels: HOURS,
            series: [
              { name: 'api-gateway', points: [5400, 5000, 4700, 5800, 8600, 10900, 11200, 11000, 10400, 9400, 7700, 6300] },
              { name: 'auth-service', points: [2100, 1900, 1800, 2200, 3300, 4200, 4300, 4200, 4000, 3600, 2900, 2400] },
              { name: 'search-indexer', points: [1000, 900, 850, 1050, 1500, 1850, 1900, 1850, 1750, 1600, 1300, 1050] },
              { name: 'billing-worker', points: [600, 600, 650, 650, 800, 850, 1000, 1050, 1050, 1000, 900, 650] },
            ],
          },
        },
        { id: 'split', component: 'Card', props: { title: 'Traffic split', span: '1' }, children: ['donut'] },
        {
          id: 'donut',
          component: 'Donut',
          props: {
            caption: 'req/min',
            segments: [
              { label: 'api-gateway', value: 11200 },
              { label: 'auth-service', value: 4300 },
              { label: 'search-indexer', value: 1900 },
              { label: 'billing-worker', value: 1000 },
            ],
          },
        },
        { id: 'grid-card', component: 'Card', props: { title: 'Recent deploys', span: 'full' }, children: ['grid'] },
        DEPLOY_GRID,
      ],
    },
    {
      match: /deploy|who deployed|rollback|rolled back|history|search|sort|filter|paginat/i,
      text: 'Fourteen deploys in the last four days. Three failed and two were rolled back — sort by duration and the rollbacks stand out.',
      components: [
        { id: 'root', component: 'Column', children: ['card'] },
        { id: 'card', component: 'Card', props: { title: 'Deploys', subtitle: 'Sort, search, and filter without asking me again.' }, children: ['grid'] },
        DEPLOY_GRID,
      ],
    },
    {
      match: /latency|error rate|over time|trend|last 24|history of/i,
      text: 'Error rate tracks the traffic curve with about a two-hour lag, which points at queue depth rather than a bad deploy.',
      components: [
        { id: 'root', component: 'Column', children: ['c1', 'c2'] },
        { id: 'c1', component: 'Card', props: {}, children: ['err'] },
        {
          id: 'err',
          component: 'LineChart',
          props: {
            title: 'Error rate',
            subtitle: 'Percent of requests, last 24 hours',
            xLabels: HOURS,
            area: true,
            series: [{ name: 'error rate', points: [0.11, 0.09, 0.08, 0.12, 0.18, 0.24, 0.31, 0.29, 0.27, 0.22, 0.16, 0.13] }],
          },
        },
        { id: 'c2', component: 'Card', props: {}, children: ['lat'] },
        {
          id: 'lat',
          component: 'LineChart',
          props: {
            title: 'p99 latency',
            subtitle: 'Milliseconds, last 24 hours — a second chart, not a second axis',
            xLabels: HOURS,
            area: true,
            series: [{ name: 'p99 ms', points: [180, 172, 168, 185, 204, 219, 212, 208, 214, 201, 190, 183] }],
          },
        },
      ],
    },
    {
      match: /diff|differ|compare|staging|drift/i,
      text: 'Staging and production differ in five settings. Two look like drift rather than intent.',
      components: [
        { id: 'root', component: 'Column', children: ['warn', 'diff', 'ask'] },
        {
          id: 'warn',
          component: 'Alert',
          props: {
            tone: 'warn',
            title: 'Two differences look unintentional',
            body: 'Staging still runs TLS 1.2 and has every feature flag on. Neither is deliberate per the platform ADR.',
          },
        },
        {
          id: 'diff',
          component: 'ConfigDiff',
          props: {
            left: 'staging',
            right: 'production',
            entries: [
              { key: 'replicas', left: '2', right: '6', severity: 'info' },
              { key: 'logLevel', left: 'debug', right: 'warn', severity: 'info' },
              { key: 'featureFlags', left: 'all-on', right: 'gated', severity: 'warn' },
              { key: 'dbPool', left: '10', right: '50', severity: 'info' },
              { key: 'tlsMinVersion', left: '1.2', right: '1.3', severity: 'danger' },
            ],
          },
        },
        {
          id: 'ask',
          component: 'Button',
          props: {
            label: 'Show me the incidents',
            action: 'show_incidents',
            prompt: 'What incidents are open right now?',
            variant: 'primary',
          },
        },
      ],
    },
    {
      match: /incident|broken|failing|oom|alert/i,
      text: 'Two services are unhealthy. search-indexer is the one to look at first.',
      components: [
        { id: 'root', component: 'Column', children: ['a1', 'a2'] },
        {
          id: 'a1',
          component: 'Alert',
          props: {
            tone: 'danger',
            title: 'search-indexer — OOMKilled 14× in the last hour',
            body: 'Memory limit is 512Mi against a working set that now peaks near 700Mi.',
          },
        },
        {
          id: 'a2',
          component: 'Alert',
          props: {
            tone: 'warn',
            title: 'billing-worker — retry queue depth 4,102',
            body: 'Climbing steadily since 09:14 UTC. Two replicas are not draining it.',
          },
        },
      ],
    },
    {
      match: /.*/,
      text: 'Four services run in production. Two are healthy, one is degraded, and one is failing.',
      components: [
        { id: 'root', component: 'Column', children: ['grid', 'chart', 'ask'] },
        {
          id: 'grid',
          component: 'ServiceGrid',
          props: {
            services: [
              { name: 'api-gateway', health: 'ok', version: '4.2.1', replicas: '6', environment: 'production' },
              { name: 'auth-service', health: 'ok', version: '2.8.0', replicas: '4', environment: 'production' },
              { name: 'billing-worker', health: 'warn', version: '1.9.3', replicas: '2', environment: 'production' },
              { name: 'search-indexer', health: 'danger', version: '0.14.2', replicas: '1', environment: 'production' },
            ],
          },
        },
        {
          id: 'chart',
          component: 'Card',
          props: { title: 'Replicas per service' },
          children: ['bars'],
        },
        {
          id: 'bars',
          component: 'BarChart',
          props: {
            items: [
              { label: 'api-gateway', value: 6 },
              { label: 'auth-service', value: 4 },
              { label: 'billing-worker', value: 2 },
              { label: 'search-indexer', value: 1 },
            ],
          },
        },
        {
          id: 'ask',
          component: 'Button',
          props: {
            label: 'Compare staging to production',
            action: 'compare_envs',
            prompt: 'How does staging differ from production?',
          },
        },
      ],
    },
  ],

  data: [
    {
      match: /fresh|lag|sla|stale/i,
      text: 'Two of three datasets are within SLA. customer_360 has been breaching for about an hour.',
      components: [
        { id: 'root', component: 'Column', children: ['card', 'alert'] },
        { id: 'card', component: 'Card', props: { title: 'Freshness against SLA' }, children: ['meter'] },
        {
          id: 'meter',
          component: 'FreshnessMeter',
          props: {
            datasets: [
              { name: 'orders_daily', lagMinutes: 42, slaMinutes: 120 },
              { name: 'sessions_hourly', lagMinutes: 18, slaMinutes: 60 },
              { name: 'customer_360', lagMinutes: 310, slaMinutes: 240 },
            ],
          },
        },
        {
          id: 'alert',
          component: 'Alert',
          props: {
            tone: 'danger',
            title: 'customer_360 is 70 minutes past its SLA',
            body: 'Its upstream, orders_daily, failed on Monday and the backfill has not caught up.',
          },
        },
      ],
    },
    {
      match: /.*/,
      text: 'orders_daily has run four times this week; the Monday run failed and Sunday was skipped.',
      components: [
        { id: 'root', component: 'Column', children: ['timeline', 'ask'] },
        {
          id: 'timeline',
          component: 'PipelineTimeline',
          props: {
            pipeline: 'orders_daily',
            runs: [
              { startedAt: 'Today 06:00 UTC', status: 'success', duration: '4m 12s', rows: '1.2M' },
              { startedAt: 'Yesterday 06:00 UTC', status: 'success', duration: '4m 02s', rows: '1.1M' },
              { startedAt: 'Mon 06:00 UTC', status: 'failed', duration: '0m 31s', rows: '0' },
              { startedAt: 'Sun 06:00 UTC', status: 'skipped', duration: '—', rows: '0' },
            ],
          },
        },
        {
          id: 'ask',
          component: 'Button',
          props: {
            label: 'Check dataset freshness',
            action: 'check_freshness',
            prompt: 'Are all our datasets within their freshness SLA?',
            variant: 'primary',
          },
        },
      ],
    },
  ],
};

export async function runMockTurn({ team, messages, emit }) {
  const question = messages.at(-1)?.content ?? '';
  const scripts = PLAYBOOK[team.id] ?? [];
  const script = scripts.find((s) => s.match.test(question)) ?? scripts.at(-1);
  if (!script) {
    emit({ error: { message: `No mock script for team "${team.id}".` } });
    return;
  }

  await sleep(350);
  for (const word of script.text.split(' ')) {
    emit({ textDelta: { text: word + ' ' } });
    await sleep(28);
  }

  await sleep(180);
  emitSurface(emit, team.spec, { components: script.components });
}
