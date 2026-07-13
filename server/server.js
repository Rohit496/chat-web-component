import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { teams, teamServesCatalog, publicTeam } from './teams.js';
import { runTurn } from './agent.js';
import { runMockTurn } from './mock.js';
import { loadEnv } from './env.js';
import { createProvider } from './providers/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT ?? 8787);

loadEnv(ROOT); // A real env var still wins over .env.

// Mock mode is the default when there is no key at all, so `npm run dev` works
// with nothing configured.
const HAS_KEY = process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY;
const MOCK = process.env.AGENT_CHAT_MOCK === '1' || !HAS_KEY;

let provider = null;
if (!MOCK) {
  try {
    provider = await createProvider();
  } catch (err) {
    console.error(`\n  ${err.message}\n`);
    process.exit(1);
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  // DOMPurify ships its ESM build as .mjs. Served as octet-stream, a browser
  // refuses it outright — strict MIME checking applies to module scripts.
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  // Discovery: what bots can this deployment offer me? The connect screen
  // populates its team picker from here, so a new team appears in every app's
  // widget the moment it lands in teams.js.
  if (url.pathname === '/api/teams' && req.method === 'GET') {
    return json(res, 200, { teams: Object.values(teams).map(publicTeam) });
  }

  // Probe: does this endpoint exist, and what is on the other end? "Connect"
  // calls this so a typo fails at configuration time, not on the first message.
  const probe = url.pathname.match(/^\/api\/([^/]+)\/info$/);
  if (probe && req.method === 'GET') {
    const team = teams[probe[1]];
    if (!team) return json(res, 404, { error: `Unknown team "${probe[1]}".` });

    // Ask each source whether it is actually reachable. A wrong Glean token
    // should surface here, at connect time, not on the user's first question.
    const sources = await Promise.all(
      (team.connectors ?? []).map(async (c) => ({ id: c.id, type: c.type, label: c.label, ...(await c.health()) })),
    );
    return json(res, 200, { ok: true, mode: MOCK ? 'mock' : 'live', ...publicTeam(team), sources });
  }

  if (url.pathname.startsWith('/api/') && req.method === 'POST') {
    return handleChat(req, res, url);
  }
  if (req.method === 'GET') {
    return serveStatic(url.pathname, res);
  }

  res.writeHead(405).end('Method not allowed');
});

async function handleChat(req, res, url) {
  const teamId = url.pathname.split('/')[2];

  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch {
    return json(res, 400, { error: 'Body must be JSON.' });
  }

  // Trust the path, not the client-supplied catalogId — but make sure the two
  // agree, or the agent would emit components the page cannot draw. Teams that
  // use the standard catalog all report the same id; that is correct, and it is
  // the id, not the team, that has to match.
  const team = teams[teamId];
  if (!team) return json(res, 404, { error: `Unknown team "${teamId}".` });
  if (body.catalogId && !teamServesCatalog(team, body.catalogId)) {
    return json(res, 400, { error: 'catalogId does not match this team.' });
  }

  const messages = Array.isArray(body.messages) ? body.messages : [];
  if (!messages.length) return json(res, 400, { error: 'No messages.' });

  res.writeHead(200, {
    'content-type': 'text/event-stream',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  });

  const emit = (message) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(message)}\n\n`);
  };

  const controller = new AbortController();
  req.on('close', () => controller.abort());

  try {
    const run = MOCK ? runMockTurn : runTurn;
    await run({ provider, team, messages, emit, signal: controller.signal });
  } catch (err) {
    if (err.name !== 'AbortError') {
      console.error(`[${teamId}]`, err);
      emit({ error: { message: userFacingError(err) } });
    }
  } finally {
    if (!res.writableEnded) res.end('data: [DONE]\n\n');
  }
}

/**
 * The full error goes to the server log. The browser gets something a person
 * can act on — an upstream 401 is an operator problem, and echoing the API's
 * raw JSON at the end user tells them nothing and leaks our internals.
 */
function userFacingError(err) {
  // A billing failure arrives as a generic 400. Left unmapped it reads as
  // "your question was rejected", which sends the operator hunting in exactly
  // the wrong place.
  if (/credit balance|insufficient_quota|exceeded your current quota/i.test(err?.error?.error?.message ?? err?.message ?? '')) {
    return 'The assistant is out of API credits. Top up the model provider account to continue.';
  }

  switch (err.status) {
    case 401:
    case 403:
      return 'The assistant is not configured correctly on the server. Check its API credentials.';
    case 429:
      return 'The assistant is rate limited right now. Try again in a moment.';
    case 400:
      return 'The assistant rejected that request. The server log has the details.';
    default:
      if (err.status >= 500) return 'The assistant is temporarily unavailable. Try again shortly.';
      return 'The assistant hit an unexpected error.';
  }
}

// Vendored ESM builds, so a consumer needs no bundler. An import map in the
// page maps the bare specifiers `echarts` and `tabulator` here.
const VENDOR = {
  '/vendor/echarts.js': 'node_modules/echarts/dist/echarts.esm.min.js',
  '/vendor/tabulator.js': 'node_modules/tabulator-tables/dist/js/tabulator_esm.min.js',
  '/vendor/tabulator.css': 'node_modules/tabulator-tables/dist/css/tabulator.min.css',
  // Chat-bubble markdown. Loaded on first agent reply, never at startup.
  '/vendor/marked.js': 'node_modules/marked/lib/marked.esm.js',
  '/vendor/dompurify.js': 'node_modules/dompurify/dist/purify.es.mjs',
  // Built by `npm run vendor`: lang-core + zod, minified, MCP excluded.
  '/vendor/openui-lang.js': 'vendor/openui-lang.js',
};

async function serveStatic(pathname, res) {
  const relative = VENDOR[pathname] ?? (pathname === '/' ? 'demo/index.html' : pathname.slice(1));
  const file = path.join(ROOT, relative);

  // Resolve first, then confirm the result is still inside ROOT — `..` and
  // symlinks both fail this check.
  if (!path.resolve(file).startsWith(ROOT + path.sep)) {
    return res.writeHead(403).end('Forbidden');
  }

  try {
    const content = await fs.readFile(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
    res.end(content);
  } catch {
    res.writeHead(404).end('Not found');
  }
}

const readBody = (req) =>
  new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1e6) reject(new Error('Body too large'));
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });

const json = (res, status, payload) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(payload));
};

server.listen(PORT, () => {
  console.log(`\n  agent-chat  →  http://localhost:${PORT}`);
  console.log(`  mode: ${MOCK ? 'mock (no API key needed)' : `live — ${provider.id} / ${provider.model}`}`);
  console.log(`  teams: ${Object.keys(teams).join(', ')}\n`);
});
