# agent-chat

A floating agent icon that any team drops onto their own app. Click it, pick the bot that serves your app, connect — and chat. The answers come back as **rich UI**, not a wall of text.

```html
<script type="module" src="/src/agent-widget.js"></script>
<agent-chat-widget discover="/api/teams" surface-target="#workspace"></agent-chat-widget>
```

That is the entire integration. Two lines on a page that knows nothing else about the assistant. `surface-target` names a region of **your** page — the agent's answer is drawn there, full size, not squeezed into a chat bubble.

**A team configures a URL, not a codebase.** Point the widget at your endpoint and it uses the standard catalog — layout, text, badges, tables, stat tiles, line/bar/donut charts, and a sortable, searchable, paginated data grid:

```html
<agent-chat-widget endpoint="/api/my-team" surface-target="#workspace"></agent-chat-widget>
```

No catalog file, no renderers, nothing to build or host. On the server, a team is one object naming its data sources. Write a catalog only when you want a component the standard eighteen do not cover — the Platform team adds `ServiceGrid` and `ConfigDiff`, the Data team adds `PipelineTimeline` and `FreshnessMeter`, and everything else they draw is standard.

Ask the Platform bot *"how does staging differ from production?"* and a diff table appears. Ask the Data bot about pipelines and you get a run timeline. Same widget, same core, different catalog.

No framework, no build step: it is a custom element, so it works inside React, Angular, Vue, or a plain HTML file. It is not dependency-free in the browser — the charts are ECharts, the grid is Tabulator, and the wire format is parsed by `@openuidev/lang-core`. A bundler resolves those three by name; a plain HTML page needs a three-line import map (the widget says so, with the snippet, if you forget).

---

## The flow a team sees

1. **The icon** sits in the corner of their existing app. An amber dot means it isn't connected to anything yet.
2. **Click it** → the connect screen lists every bot this deployment offers, discovered from `/api/teams`. Or point it at a custom endpoint and catalog.
3. **Connect** verifies before you ever type: the catalog must import and look like a catalog, and the endpoint is probed at `GET {endpoint}/info`. If the endpoint serves a *different* catalog than the one loaded, it refuses — an agent that emits components the page cannot draw is a broken chat, and it should fail at setup, not mid-conversation.
4. **Chat.** The choice is remembered per origin, so every later visit opens straight into the conversation. The gear icon re-opens the connect screen.

## Where the data comes from: connectors

A team turns on the sources it needs. The agent then **queries** them — it has no facts except what a tool returns, and it says so when a question is out of reach.

```js
// server/teams.js
sources: [
  { type: 'demo', data: FIXTURES },              // in-memory, for the demo
  ...ifEnv('GLEAN_TOKEN',        { type: 'glean' }),      // company knowledge
  ...ifEnv('DATAROBOT_API_TOKEN',{ type: 'datarobot' }),  // model deployments
  ...ifEnv('MCP_URL',            { type: 'mcp' }),        // any MCP server
],
```

| Source | Tools the agent gets |
|---|---|
| **Glean** | `glean_search(query, pageSize, datasource)` — ranked docs with snippets and URLs |
| **DataRobot** | `datarobot_list_deployments`, `datarobot_get_deployment`, `datarobot_predict` |
| **MCP** | whatever the server's own `listTools()` returns, prefixed and passed through with its published JSON Schema |
| **demo** | fixtures; derives its tools from whichever fixtures a team hands it |

**The model never writes a query.** It picks a typed tool and fills in typed arguments, exactly as it picks a component and fills in typed props. This is the same rule applied twice, and it isn't ceremony — [Cube's semantic-layer team](https://cube.dev/articles/semantic-layer-for-ai-agents-2026) put it well: *"Pointed at raw tables, an LLM re-derives joins, grain, and metric logic on every prompt — so the same question returns different answers, and nothing enforces who can see what."* Constrain it to a vocabulary you own and a bad generation is a schema violation the API rejects, not an incident.

Three details that matter more than they look:

- **Glean's `actAs` is the permission model.** Passing the end user through means the agent can only surface what that person could already find. Authorization stays in Glean, where it belongs.
- **`datarobot_predict` refuses oversized batches** rather than truncating them. A partial scoring reported as complete is worse than an error the model can explain.
- **Tool results are capped** before they enter the context window. A truncated result the model can see beats a 400 it cannot recover from.
- **A source that fails is handed back to the model**, not thrown at the user, so it can narrow the query or try another source.

Adding a connector means implementing five methods — `describe`, `tools`, `call`, `health`, and an `id`. Nothing else in the system changes.

While a tool runs, the chat shows which source it's talking to (`Glean: search`) via a `status` directive on the wire. The model's pre-tool narration is streamed too, then cleared by a `textReset` when the data lands — a preamble is worth showing while a slow query runs, but it isn't part of the answer.

## Latency: never let it look stuck

A turn takes seconds — the model thinks, queries, then composes. The failure mode isn't the wait, it's the *silence*. Measured on a dashboard question, before and after:

| | before | after |
|---|---|---|
| First thing on screen | 3.4s | **0.02s** |
| Answer text wiped and regenerated | yes | never |
| Model calls per turn | 3 | 2 |
| Time to the rendered surface | 17.5s | 11.5s |
| Moments where the screen showed nothing | several | **0** |

Six changes, each earned by a measurement rather than a guess:

**The reasoning streams.** `thinking: { type: 'adaptive', display: 'summarized' }` — the default is `'omitted'`, which streams *empty* thinking blocks and looks exactly like a hang. Now the model's own summary of what it is doing arrives at ~3s and renders as plain muted text above the reply: *"I'm pulling the by_service metric now."* It is the most interesting thing on screen during the wait, and it is what a person expects a thinking assistant to do.

**The surface builds as the model writes it.** Components are pushed to the browser the moment their braces close, so a dashboard appears piece by piece — `Dashboard`, then `Card`, `LineChart`, `Card`, `BarChart`, `DataGrid` — over about five seconds, instead of all at once at the end.

Two things had to be true for that to work, and neither was obvious:

- **`eager_input_streaming: true` on the `render_ui` tool.** Without it the API buffers and validates the whole tool argument before releasing any of it: the block opens at 3.3s, six seconds of silence, then all 200 deltas in 30ms. Measured, not guessed.
- **Parse the raw deltas, not the SDK's snapshot.** `stream.on('inputJson')` hands back a `jsonSnapshot` that only populates when the block *closes* — useless for streaming. `server/partial-json.js` scans the raw text for array elements whose braces have actually closed. A half-parsed component is a lie — a truncated component name, half a props object — so it stays invisible until it isn't. It handles `}` and `[` inside strings, and never emits a partial object.

**A status line that narrates, and counts.** `Thinking… → Demo data: list deploys… → Composing the answer… 9s`. Plain shimmering text, not a chip — no border, no box, no dot. Past three seconds it counts up; a number that keeps moving is the difference between "slow" and "stuck".

**The answer is no longer thrown away.** The old code emitted `textReset` after *every* step, wiping the prose that streamed alongside `render_ui`, then made a **third model call** to rewrite it. Now text is only discarded when it was a preamble to a data query, and the prose that ships with the render call *is* the answer.

**`$ref`: the data never round-trips through the model.** Any prop may be a pointer into a tool's result:

```jsonc
{ "id": "grid", "component": "DataGrid", "props": {
    "columns": [ /* … */ ],
    "rows": { "$ref": "demo_list_deploys#/deploys" }   // resolved server-side
} }
```

Each tool result is announced to the model with its own key (`[data_ref: demo_get_metrics_2]`). The same tool called twice in one turn — metrics for requests, then again for the traffic split — used to collide on the tool name, and a `$ref` would silently resolve against the *wrong* result.

Fourteen deploy rows retyped into JSON was eleven seconds of pure generation. Now the model emits a pointer and the connector's rows go straight to the browser: on the dashboard it generated 1,094 characters and rendered 3,106; on the deploy grid, 539 → 2,454. It's a correctness win too — data the model never touches is data it cannot silently alter. The server logs the ratio (`[render_ui] 3 refs, 1094 chars generated -> 3106 chars rendered`).

**The answer is written in a language, not in JSON.** By default (`AGENT_CHAT_LANG=openui`) the model's entire reply is [OpenUI Lang](https://github.com/thesysdev/openui) (MIT) — one statement per line, positional arguments, no scripting:

```
root = Screen(reply, [dashboard])
reply = Reply("Two services need attention.")
dashboard = Dashboard([healthCard, trafficCard], 2)
healthCard = Card([serviceGrid], "Service health")
serviceGrid = ServiceGrid($demo_list_services.services)
trafficCard = Card([trafficChart], "Request volume")
trafficChart = BarChart($demo_get_metrics.byService, "Requests per minute", "service", "requestsPerMin")
```

The catalog constraint is unchanged: `@openuidev/lang-core` builds its parser from the *same* spec the renderers come from, so a component this team never registered is a parse error, not a rendering surprise. The language has no `eval`, no function props, and no way to express markup.

Two things make it fast. `$state` declarations are injected by the server ahead of the model's text, so tool results reach the browser without the model retyping them. And the browser parses as it receives: a node is drawn once the parser moves on to its next sibling, so a dashboard fills in tile by tile.

Measured on the same question and the same model (`gpt-5.5`, platform team, service health + traffic chart + 14-row deploy grid):

| | OpenUI Lang | `render_ui` JSON |
|---|---:|---:|
| characters the model wrote | 1,373 | 1,535 |
| time to first paint | **3.3s** | 8.0s |
| total turn | 6.1s | 10.9s |
| incremental paints | 22 | 10 |

The character counts are close; the latency is not. JSON has to close a tool-call argument before much of it is usable, while a line of language is drawable the moment the next line starts.

**Name fields, don't retype rows.** A tool returns `{service, requestsPerMin}`; `BarChart` wants `{label, value}`. The language has no `map`, so a model told to "reference only arrays that already fit" will dutifully unroll the rows one object literal at a time — which cost 873 extra characters and silently froze the chart at however many rows it happened to see. Charts take `labelField`/`valueField` instead: the array passes through untouched, and it works for four rows or four hundred.

**Effort where it earns its keep.** Choosing *which tool answers a question* is easy; composing the surface is where the judgement lives. `effort: 'low'` on the first step, `'medium'` once the data is in.

Fast mode (`AGENT_CHAT_FAST=1`) is available as an opt-in and attacks the composing phase directly, but it draws on a separate rate-limit pool. An org without that quota gets a 429 on the first request, so the server catches it, warns once, and falls back to the standard endpoint for the life of the process — an opt-in speed flag must never become a broken assistant.

## Charts, dashboards, and an interactive data grid

The base catalog ships `StatTile`, `LineChart`, `BarChart`, `Donut`, `Dashboard`, and `DataGrid`, built on [Apache ECharts](https://echarts.apache.org/) (Apache-2.0) and [Tabulator](https://tabulator.info/) (MIT). Both ship ESM builds, so the component stays buildless — the demo maps the bare specifiers with an import map and the server vendors the files:

```html
<script type="importmap">
{ "imports": { "echarts": "/vendor/echarts.js", "tabulator": "/vendor/tabulator.js",
              "@openuidev/lang-core": "/vendor/openui-lang.js" } }
</script>
```

**The model never sees an ECharts option object.** It emits the typed props the catalog declares, and the renderer maps them to an option. That boundary is load-bearing: an ECharts option accepts `formatter` *functions*, so letting the model author one would hand it script execution in the page — precisely what the catalog exists to prevent. Typed props in, option out.

Tabulator buys virtual-DOM rows (100k rows scroll), column resize and reorder, and CSV export. ECharts brings canvas rendering and a tooltip/legend layer that would otherwise be hand-written. The sparkline in a `StatTile` stays hand-drawn SVG on purpose — it's a mark, not a chart, and a canvas per tile to draw eleven line segments costs more than it returns.

One thing a charting library forces you to remember: **ECharts holds a reference to every instance it creates**, so detaching the DOM leaks the canvas and its resize observer. Catalogs expose a `dispose(root)` hook, and `<agent-chat>` calls it before it removes a surface.

**Sorting, searching, filtering, and pagination never touch the model.** The agent sends every row once and declares what the grid can do; Tabulator handles the rest locally. Re-asking an LLM to sort a table costs a round trip and a few thousand tokens to do worse — and leaves it free to invent a row.

```jsonc
{ "id": "grid", "component": "DataGrid", "props": {
    "columns": [
      { "key": "id",          "label": "Deploy" },
      { "key": "status",      "label": "Status" },
      { "key": "durationSec", "label": "Duration (s)", "type": "number" }
    ],
    "rows": [ /* all 14 — do not pre-paginate */ ],
    "filters": [{ "key": "env" }, { "key": "status" }],
    "pageSize": 6, "sortBy": "durationSec", "sortDir": "desc"
} }
```

Grid state lives on the element and the renderer caches by component id, so a later `updateDataModel` — or a sibling component arriving late in the stream — does not reset the user's sort or page.

### The chart rules are enforced in the code, not left to the model

Colour is the part that is computable, so it is computed. The categorical palette was run through the `dataviz` validator against **this component's own surfaces** (`#f9fafb` light, `#171a20` dark) rather than the reference ones — contrast only means something against the surface a chart actually renders on. Both modes pass, and the two warnings it returned are discharged in code:

- light-mode aqua (2.69:1) and yellow (2.07:1) fall below 3:1 → **the relief rule**: every chart ships a legend, direct labels, and a table-view twin, so no value is reachable by colour alone.
- dark-mode worst adjacent CVD ΔE is 10.3, the 8–12 floor band → legal **only** with secondary encoding: same legend, plus 2px surface gaps and ringed markers.

Also baked in, because these are the mistakes that make a chart lie:

- **Never a dual axis.** Two measures on different scales are two `LineChart`s. The system prompt says so and the component has one y-scale.
- **Never a value-ramp on nominal categories.** One series, one colour.
- **Colour follows the entity, never its rank** — filtering a series cannot repaint the survivors.
- **End-labels that would collide are dropped entirely**, not nudged apart; the legend and tooltip carry identity instead.
- Axis ticks share one formatter (`0 / 5K / 10K / 15K`, never `0 / 5,000 / 10K`), and use `tabular-nums`; stat-tile values use proportional figures.
- Keyboard reaches exactly what hover reaches — arrow keys walk the crosshair, `Escape` dismisses it.

## Where the UI renders

By default a surface renders inline in the transcript. Point `surface-target` at a selector and it renders into your page instead, while the transcript keeps a small "Rendered in the page ↗" chip so the answer is never orphaned.

```html
<section id="workspace"></section>

<agent-chat-widget discover="/api/teams" surface-target="#workspace"></agent-chat-widget>
```

`surface-mode="replace"` (default) keeps one answer on screen; `"append"` stacks them.

**Making it full-page is the host's call, not the library's.** The widget appends into whatever element you name; how much of the page that element occupies is your CSS. `demo/index.html` listens for the `agent-chat:surface` event and hides its own dashboard, so the answer takes over the content area:

```js
document.addEventListener('agent-chat:surface', () => {
  document.body.dataset.answer = 'true';   // CSS swaps the empty state for the answer
});
```

```css
body[data-answer] .empty     { display: none; }
body[data-answer] #workspace { display: block; }
```

The demo injects no title, toolbar, or "clear" chrome around the surface — the answer *is* the content. Each new answer replaces the last, because `surface-mode` defaults to `replace`.

Because a surface rendered into your page sits outside every shadow root, the component styles are adopted into the document (once, and only if some surface actually needs them), and each surface is wrapped in an `.ac-scope` div carrying the design tokens — a light-DOM surface cannot inherit them from `:host`.

A team that already knows its wiring skips the connect screen entirely:

```html
<agent-chat-widget endpoint="/api/platform" catalog="/catalogs/platform.js"></agent-chat-widget>
```

And the chat element works standalone, inline in a page, with no widget around it — see [`demo/embedded.html`](demo/embedded.html):

```html
<agent-chat endpoint="/api/platform" catalog="/catalogs/platform.js" heading="Platform Team"></agent-chat>
```

---

## The idea

The industry converged on one pattern for this in the last year, and it is worth stating plainly because it is not the obvious one:

> **The model does not emit HTML. It emits JSON constrained to a catalog of components the browser already knows how to draw.**

This is what [Google's A2UI](https://a2ui.org/) protocol formalizes, and what [Vercel's json-render](https://github.com/vercel-labs/json-render) implements for React. Two things fall out of it:

- **Safety.** UI is data, not code. A prompt injection cannot produce a `<script>` tag, because the renderer never sees markup — every value reaches the DOM through `textContent`. There is a test for this.
- **Pluggability.** The catalog *is* the per-team configuration. Ten teams, ten catalogs, one core.

`agent-chat` speaks A2UI's message shape (`createSurface` / `updateComponents` / `updateDataModel` / `deleteSurface`), so a team can later swap this renderer for A2UI's official Lit, Angular, or Flutter renderers without touching their agent.

## Run it

```bash
npm run dev          # mock agent, no API key needed
# → http://localhost:8787
```

To drive it with a real model, put a key in `.env` (gitignored):

```bash
cp .env.example .env   # then paste ANTHROPIC_API_KEY or OPENAI_API_KEY into it
npm install
npm run dev            # mode: live — openai / gpt-5.5
```

**Either provider works.** The agent loop is vendor-neutral; `server/providers/` owns the only three things that actually differ — how a tool is shaped, how a streaming turn is driven, and how a tool result is handed back. Set one key, or set both and pick with `AGENT_CHAT_PROVIDER=openai`.

One difference is load-bearing: **Claude writes prose in the same message as a tool call; OpenAI emits the call alone.** So the spoken reply travels *inside* `render_ui` as a required `summary` argument, and both providers behave identically. Tool-argument deltas stream on both, so the surface paints progressively either way (Anthropic needs `eager_input_streaming: true`; OpenAI streams by default).

The server reads `.env` itself, so nothing has to live in your shell. A real environment variable still wins over the file. With no key it falls back to the mock agent and the demo works unchanged.

`/` is a stand-in for a team's own app, with the widget floating over it. `/demo/embedded.html` shows two teams inline, side by side. `/?reset` clears the saved connection.

## How a team plugs in

Most teams write **no browser code at all**. There are two paths, and the first one covers nearly every case.

### Path A — standard components (no catalog)

**1. Register the team on the server.** One entry in `server/teams.js`, naming only where its data lives:

```js
billing: {
  id: 'billing',
  heading: 'Billing Team',
  description: 'Answers about invoices, dunning, and revenue.',
  systemPrompt: `You answer questions about the Billing team's data. …`,
  sources: [
    // Each connector takes per-team config, so ten teams do not share one token.
    { type: 'mcp', id: 'billing-mcp', url: 'https://billing.internal/mcp', token: process.env.BILLING_MCP_TOKEN },
    // `actAs` is sent verbatim as the acting user. Glean then applies THAT
    // person's document permissions — so in production it must be set per
    // request from the signed-in user, not pinned here.
    { type: 'glean', id: 'billing-docs', actAs: 'billing-bot@acme.com' },
  ],
},
```

No `spec`, no `catalogUrl`. The team gets the standard catalog: layout, text, badges, tables, stat tiles, line/bar/donut charts, and the sortable, searchable, paginated data grid. Its tools come from whatever its MCP server's `listTools()` returns — so adding a tool means deploying that server, not touching this repo.

**2. Drop it on their page.** Three lines of HTML:

```html
<script type="importmap">
{"imports":{"echarts":"/vendor/echarts.js","tabulator":"/vendor/tabulator.js",
            "@openuidev/lang-core":"/vendor/openui-lang.js"}}
</script>
<script type="module" src="/src/agent-widget.js"></script>
<agent-chat-widget endpoint="/api/billing" surface-target="#workspace"></agent-chat-widget>
```

`surface-target` names the region of *their* page the answer is drawn into. Omit `endpoint` and pass `discover="/api/teams"` instead, and the user picks their team from a list.

That is the whole integration. The `starter` team in `server/teams.js` is exactly this, and nothing else.

### Path B — a custom component

Only when the standard eighteen cannot express something. The Platform team adds `ServiceGrid` and `ConfigDiff`; the Data team adds `PipelineTimeline` and `FreshnessMeter`. Everything else those teams draw is standard.

Write a spec entry and a renderer, point the team at them with `spec` and `catalogUrl`, and the agent may now name that component. It is two files, and they are the two below.

### 1. A catalog spec — what the agent may say

```js
// catalogs/platform.spec.js
import { extendSpec } from '../src/catalog.js';
import baseSpec from './base.spec.js';

export default extendSpec(baseSpec, {
  id: 'https://acme.dev/catalogs/platform@1',
  components: {
    ServiceGrid: {
      description:
        'The preferred way to answer "what services do we run". Use this instead ' +
        'of Table whenever the records are services.',
      props: { services: { type: 'array', items: { /* ... */ } } },
    },
  },
});
```

The `description` is the only thing telling the model when to reach for this component. Write it for the model.

### 2. Renderers — how the browser draws it

```js
// catalogs/platform.js
import { defineCatalog, renderersOf } from '../src/catalog.js';
import base, { el } from './base.js';
import spec from './platform.spec.js';

export default defineCatalog(spec, {
  ...renderersOf(base),
  ServiceGrid: (props, ctx) => { /* returns an HTMLElement */ },
});
```

`defineCatalog` fails loudly if the two halves disagree — a component in the spec with no renderer, or a renderer for a component the model was never told about.

**The split matters.** The spec is pure data with no DOM access, so the *server* imports the same file to build the model's tool schema. There is exactly one source of truth for what the agent is allowed to say, and it cannot drift from what the browser can draw.

### The team's entry on the server

```js
// server/teams.js
export const teams = {
  platform: {
    spec: platformSpec,
    systemPrompt: 'You answer questions about the Platform team's infrastructure…',
    context: async () => fetchYourRealConfig(),   // k8s, Terraform, a config service, MCP
  },
};
```

Onboarding team #11 is one entry here and one catalog file. No core code changes.

## How the constraint is enforced

`server/catalog-tool.js` turns the spec into a single tool, `render_ui`, whose `component` field is a **JSON Schema enum of exactly the component names in that team's catalog**:

```jsonc
{
  "name": "render_ui",
  "input_schema": {
    "properties": {
      "components": {
        "type": "array",
        "items": {
          "properties": {
            "id":        { "type": "string" },
            "component": { "type": "string", "enum": ["Column", "Card", "ServiceGrid", …] },
            "props":     { "type": "object" },
            "children":  { "type": "array", "items": { "type": "string" } }
          }
        }
      }
    }
  }
}
```

A hallucinated component name is a schema violation the API rejects before it ever reaches the browser. Should a catalog ever be edited out from under a cached prompt, `emitSurface()` catches the mismatch server-side and emits an error instead of rendering a hole.

Prose streams token by token, and so does the surface. What never renders is a *half-parsed* node: in JSON mode the scanner only emits objects whose braces have closed, and in language mode a node waits until the parser starts its next sibling. A truncated component name is worse than a spinner.

`props` stays an open object, because JSON Schema cannot express *"props must match the shape for whichever value `component` took"* in a form the strict-tool validator accepts. The browser therefore treats every prop as untrusted and never renders it as markup.

## The wire protocol

Server-sent events, one JSON directive per event.

```jsonc
{ "textDelta":        { "text": "Four services run in production. " } }
{ "createSurface":    { "surfaceId": "s1", "catalogId": "https://acme.dev/catalogs/platform@1" } }
{ "updateDataModel":  { "surfaceId": "s1", "path": "/", "contents": { … } } }
{ "updateComponents": { "surfaceId": "s1", "components": [ { "id": "root", "component": "Column", "children": ["grid"] }, … ] } }
{ "deleteSurface":    { "surfaceId": "s1" } }
{ "error":            { "message": "…" } }
```

In OpenUI Lang mode the surface directives are replaced by two, and the answer arrives as text the browser parses:

```jsonc
{ "uiDelta": { "text": "trafficChart = BarChart($demo_get_metrics.byService, \"rpm\", \"service\", \"requestsPerMin\")\n" } }
{ "uiEnd":   {} }
```

The first `uiDelta` of a turn carries the `$state` declarations the server injected; the rest is the model. Nothing is drawn into the host page until a component actually renders, so `Screen(Reply("Hi"), [])` — a greeting — leaves the page exactly as it was.

Components are a flat adjacency list — containers reference children by id — so the tree can be built from messages that arrive incrementally and out of order. Exactly one component has the id `root`.

A prop may be `{ "$bind": "/json/pointer" }` to read from the shared data model instead of repeating a value, which keeps two components showing the same numbers in sync.

## Element API

### `<agent-chat-widget>` — the floating icon

**Attributes:** `discover` (URL returning `{ teams: [...] }`), `endpoint` + `catalog` (skip the connect screen), `surface-target`, `surface-mode`, `heading`, `theme="dark"`, `position="bottom-left"`, `storage-key`, `open`.

**Methods:** `.connect({ endpoint, catalog, heading })`, `.disconnect()`, `.open = true`.

**Events:** `agent-chat-widget:connected` `{ endpoint, catalogId, verified }`, `agent-chat-widget:disconnected`. Every `agent-chat:*` event bubbles through it too.

### `<agent-chat>` — the chat element

**Attributes:** `endpoint`, `catalog` (a module URL), `surface-target`, `surface-mode`, `heading`, `subheading`, `greeting`, `placeholder`, `theme="dark"`, `bare` (drops its own chrome, for use inside the widget).

**Properties:** `.catalog = catalogObject` (skip the URL), `.surfaceTarget = element` (skip the selector), `.endpoint`.

**Methods:** `.send(text)`, `.abort()`, `.reset()` (also clears anything drawn into your page).

**Events** — all `bubbles` **and** `composed`, so they escape the widget's shadow root and you can listen on `document`:

| Event | Detail | Notes |
|---|---|---|
| `agent-chat:surface` | `{ surfaceId, target, element }` | The agent drew into your page. The seam where the host decides what that means. |
| `agent-chat:action` | `{ action, payload }` | A catalog `Button` was pressed. Call `preventDefault()` to handle it yourself — otherwise `payload.prompt` round-trips to the agent as the next user turn. |
| `agent-chat:message` | `{ role, text }` | Fires for the user turn on send, and the assistant turn on completion. |
| `agent-chat:error` | `{ message }` | |

**Theming** is CSS custom properties on the host — `--ac-accent`, `--ac-bg`, `--ac-fg`, `--ac-border`, `--ac-radius`, and friends. Set them from the light DOM; the shadow root reads them.

**Dark mode follows the page by default.** A surface rendered into someone else's dark app must not arrive wearing light-mode ink, so `prefers-color-scheme` is honoured with no configuration. `theme="dark"` and `theme="light"` pin it explicitly when a host wants to override the OS.

## What's verified

Driven end to end in a real browser against the **live model**, not just typechecked:

- The agent **queries before it answers**: "which services are unhealthy?" calls `demo_list_services` then renders `Alert` + `ServiceGrid`; "every deploy" calls `demo_list_deploys` then renders a `DataGrid`; the Data team's freshness question calls `demo_get_dataset_freshness`.
- Asked *"what is our revenue this quarter?"* — a question no source can answer — it **called no tool and refused**, naming what its tools actually cover. It did not invent a number.
- ECharts canvases and a themed Tabulator grid render inside a light-DOM surface, with working pagination and CSV download.
- Sampling the chat panel every 250ms across a full turn: **zero frames where the user sees nothing**, and the final answer text survives to the end.
- A dashboard paints progressively — 1, 2, 3 … 7 components on screen across ~5s — while the status line counts and the reasoning streams above the reply.
- `server/partial-json.js` fed one character at a time never emits a half-parsed component, and survives `}` / `[` inside string values.
- With `AGENT_CHAT_FAST=1` on an org with no fast-mode quota, the 429 is swallowed, warned once, and the turn completes on the standard endpoint.

- Claude, given each team's catalog and nothing else, reaches for the domain components: `ConfigDiff` + `Alert` for environment drift, `FreshnessMeter` + `Alert` for SLA breaches, `PipelineTimeline` for runs, `ServiceGrid` for health. It never named a component outside its team's catalog.
- The full widget flow: land on the app → click the icon → pick a bot → Connect → ask → the answer takes over the page while the panel steps aside.
- Clicking a `Button` the agent drew *into the page* sends a new turn and **replaces** the surface (one `.ac-scope`, never stacked), and the page header updates to the new question.
- Surface styles reach the document and the `.ac-scope` tokens resolve, so a light-DOM surface looks identical to one in the transcript.
- The `DataGrid`'s sort, search, filter, pagination, and empty state all work — with **zero network calls** during interaction (counted by patching `window.fetch`).
- `aria-sort` tracks the sorted column, the row count announces via `role="status"`, headers are keyboard-operable, and the chart crosshair is reachable by arrow keys.
- Converging series drop their direct labels rather than stacking them; axis ticks share one unit; the sparkline strokes rather than fills.
- The connection is remembered across a reload; the second visit skips the connect screen and mounts the chat directly.
- Connecting `/api/platform` with the Data team's catalog is **refused**, naming both catalog ids.
- Both teams stream, render, and scroll; prose arrives token by token and the surface lands after it.
- A catalog `Button` fires `agent-chat:action` and round-trips as a new user turn.
- `<img onerror>` and `<script>` in a prop render as inert text. `window.__pwned` stays `null`.
- The Platform catalog **rejects** the Data team's `FreshnessMeter`, and any invented component name.
- A surface with no `root` is refused rather than half-drawn.
- An upstream `401` reaches the user as *"the assistant is not configured correctly on the server"*, while the real cause stays in the server log. The server survives it.

## Layout

```
src/
  agent-widget.js  the floating icon + connect screen
  agent-chat.js    the chat element
  renderer.js      surface state → DOM, with per-id caching
  protocol.js      SSE parsing + directive dispatch
  catalog.js       defineCatalog / extendSpec / renderersOf
  pointer.js       JSON Pointer + $bind resolution
  styles.js        adopted stylesheets (strings, to stay buildless)
  widget-styles.js
catalogs/
  base.spec.js     ← imported by the server AND the browser
  base.js          renderers
  parts/charts.js   LineChart · BarChart · Donut · StatTile (inline SVG, no deps)
  parts/datagrid.js sort · search · filter · paginate, all client-side
  parts/format.js   compact numbers, nice ticks, one-unit tick formatter, table-view twin
  platform.spec.js  platform.js
  data.spec.js      data.js
server/
  server.js        node:http, SSE, discovery + probe, vendored ESM, static demo
  teams.js         per-team config: catalog + prompt + which data sources
  catalog-tool.js  spec → model prose + tool schema
  agent.js         the tool loop: query the sources, then render
  connectors/      glean.js · datarobot.js · mcp.js · demo.js
  mock.js          keyword-matched stand-in, so the demo runs keyless
demo/
  index.html       a team's app: blank until the assistant draws an answer on it
  embedded.html    two teams inline, side by side
```

Two routes exist for the widget alone: `GET /api/teams` (discovery — a new team appears in every app's connect screen the moment it lands in `teams.js`) and `GET /api/:team/info` (the probe). Neither exposes the system prompt or the context loader; a browser has no business seeing either.

## Prior art considered

| Project | Why not just use it |
|---|---|
| [A2UI](https://a2ui.org/) (Google) | The right protocol — adopted here. Its renderers are Lit/Angular/Flutter and it is early (v0.9); this is ~600 lines with no dependency on that cadence. |
| [json-render](https://github.com/vercel-labs/json-render) (Vercel Labs) | The most mature catalog implementation, but React/Vue/Svelte-specific. No web-component renderer, so it can't be team-agnostic. |
| [MCP-UI](https://mcpui.dev/) | Right answer if teams should own their UI *server*-side; ships HTML/remote-dom into a sandboxed iframe. Heavier isolation than needed here. |
| [CopilotKit / AG-UI](https://github.com/copilotkit/copilotkit) | Full agent runtime with state sync. Powerful, React-first, far heavier than a drop-in widget. |
| [Deep Chat](https://deepchat.dev/), [ChatKit.js](https://openai.github.io/chatkit-js/) | Excellent chat *shells* as web components — they solve the input box, not the rich rendering. |
| [assistant-ui](https://www.assistant-ui.com/) | The most popular chat UI library, and React-only — which fails the "any team, any stack" requirement outright. |

## License

MIT
