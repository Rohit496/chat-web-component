import { toolName, capResult } from './index.js';

/**
 * DataRobot — model deployments, their health, and predictions.
 *
 * Every endpoint hangs off a base URL ending in /api/v2, authenticated with
 * `Authorization: Bearer <API key>` (docs.datarobot.com). Serverless prediction
 * requests go to /deployments/:id/predictions and need no datarobot-key header.
 *
 * The prediction tool is deliberately narrow. Scoring is the one thing here
 * that costs real money per call and can be fired in a loop, so it takes an
 * explicit deployment id and a bounded number of rows — the model cannot decide
 * on its own to score ten thousand records because a user said "check them all".
 */
export function dataRobotConnector(config) {
  const token = config.token ?? process.env.DATAROBOT_API_TOKEN;
  const endpoint = (config.endpoint ?? process.env.DATAROBOT_ENDPOINT ?? 'https://app.datarobot.com/api/v2').replace(/\/$/, '');
  if (!token) throw new Error('needs `token` (or DATAROBOT_API_TOKEN)');

  const id = config.id ?? 'datarobot';
  const maxRows = Number(config.maxPredictionRows ?? 100);
  const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };

  async function get(path, signal) {
    const res = await fetch(`${endpoint}${path}`, { headers, signal });
    if (!res.ok) throw new Error(`DataRobot ${path} returned ${res.status} ${res.statusText}`);
    return res.json();
  }

  const T = {
    list: toolName(id, 'list_deployments'),
    detail: toolName(id, 'get_deployment'),
    predict: toolName(id, 'predict'),
  };

  return {
    id,
    label: config.label ?? 'DataRobot',
    type: 'datarobot',

    describe: () =>
      'Machine-learning model deployments: what is deployed, its service and accuracy health, ' +
      'and scoring. Use it for questions about model health, drift, or predictions. Deployment ' +
      'health has three separate signals (service, model, accuracy) — do not collapse them into ' +
      'one "healthy" badge without saying which one you mean.',

    tools: () => [
      {
        name: T.list,
        description: 'List the model deployments, with their service, model, and accuracy health status.',
        input_schema: {
          type: 'object',
          properties: { limit: { type: 'integer', description: 'How many, 1-100. Default 20.' } },
        },
      },
      {
        name: T.detail,
        description: 'Full detail for one deployment: model, target, drift, and prediction volume.',
        input_schema: {
          type: 'object',
          properties: { deploymentId: { type: 'string' } },
          required: ['deploymentId'],
        },
      },
      {
        name: T.predict,
        description:
          `Score rows against a deployment. Costs money per row, so pass only the rows you were ` +
          `asked about — at most ${maxRows}. Never call this to explore.`,
        input_schema: {
          type: 'object',
          properties: {
            deploymentId: { type: 'string' },
            rows: { type: 'array', items: { type: 'object' }, description: 'Records to score, keyed by feature name.' },
          },
          required: ['deploymentId', 'rows'],
        },
      },
    ],

    async call(name, input, { signal } = {}) {
      if (name === T.list) {
        const limit = Math.min(100, Math.max(1, Number(input.limit) || 20));
        const json = await get(`/deployments/?limit=${limit}`, signal);
        const deployments = (json.data ?? []).map((d) => ({
          id: d.id,
          label: d.label,
          modelType: d.model?.type,
          target: d.model?.targetName,
          serviceHealth: d.serviceHealth?.status,
          modelHealth: d.modelHealth?.status,
          accuracyHealth: d.accuracyHealth?.status,
          predictionsPerDay: d.predictionUsage?.dailyRates,
          createdAt: d.createdAt,
        }));
        return capResult({ count: deployments.length, deployments });
      }

      if (name === T.detail) {
        const json = await get(`/deployments/${encodeURIComponent(input.deploymentId)}/`, signal);
        return capResult(json);
      }

      if (name === T.predict) {
        const rows = Array.isArray(input.rows) ? input.rows : [];
        if (!rows.length) throw new Error('predict needs at least one row.');
        if (rows.length > maxRows) {
          // Refuse rather than silently truncate: a partial scoring reported as
          // complete is worse than an error the model can explain to the user.
          throw new Error(`predict was asked for ${rows.length} rows; the limit is ${maxRows}.`);
        }

        const res = await fetch(`${endpoint}/deployments/${encodeURIComponent(input.deploymentId)}/predictions`, {
          method: 'POST',
          headers,
          body: JSON.stringify(rows),
          signal,
        });
        if (!res.ok) throw new Error(`DataRobot predictions returned ${res.status} ${res.statusText}`);
        return capResult(await res.json());
      }

      throw new Error(`Unknown DataRobot tool "${name}"`);
    },

    async health() {
      try {
        const res = await fetch(`${endpoint}/deployments/?limit=1`, { headers });
        return res.ok ? { ok: true } : { ok: false, detail: `HTTP ${res.status}` };
      } catch (err) {
        return { ok: false, detail: err.message };
      }
    },
  };
}
