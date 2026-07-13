// Shipped as strings so the whole component stays buildless — one <script
// type="module"> tag and nothing else. Every value a team might want to
// override is a custom property.
//
// The sheet is split in three because a surface does not always render inside
// the shadow root. When `surface-target` points the agent's UI at a region of
// the host page, `surfaceStyles` is adopted into the *document* instead, and
// the tokens have to come with it — a light-DOM surface cannot inherit them
// from `:host`. Hence `tokens` living apart from the selectors that use it.

// The categorical series slots are the dataviz reference palette, re-validated
// against *our* surfaces (#f9fafb light, #171a20 dark) rather than the
// reference ones — contrast only means anything against the surface a chart
// actually renders on. Both modes pass; two obligations came back and are
// honoured in the chart code, not here:
//
//   light: aqua (2.69:1) and yellow (2.07:1) fall below 3:1 → the relief rule.
//          Every chart ships a legend, direct labels, and a table view.
//   dark:  worst adjacent CVD ΔE is 10.3, the 8–12 floor band → legal only with
//          secondary encoding. Same legend + labels + 2px surface gaps.
//
// Slots are assigned in fixed order and never cycled. Colour follows the
// entity, never its rank, so filtering a series never repaints the survivors.
const tokens = `
  --ac-font: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  --ac-mono: ui-monospace, "SF Mono", Menlo, monospace;
  --ac-bg: #ffffff;
  --ac-fg: #1a1a1a;
  --ac-muted: #6b7280;
  --ac-border: #e5e7eb;
  --ac-surface: #f9fafb;
  --ac-accent: #2563eb;
  --ac-accent-fg: #ffffff;
  --ac-danger: #dc2626;
  --ac-warn: #d97706;
  --ac-ok: #059669;
  --ac-radius: 10px;
  --ac-gap: 12px;

  --ac-s1: #2a78d6;
  --ac-s2: #1baf7a;
  --ac-s3: #eda100;
  --ac-s4: #008300;
  --ac-s5: #4a3aa7;
  --ac-s6: #e34948;
  --ac-grid: #e1e0d9;
  --ac-axis: #c3c2b7;
`;

const darkTokens = `
  --ac-bg: #0f1115;
  --ac-fg: #e6e8eb;
  --ac-muted: #9099a6;
  --ac-border: #262b33;
  --ac-surface: #171a20;
  --ac-accent: #3b82f6;
  --ac-danger: #f87171;
  --ac-warn: #fbbf24;
  --ac-ok: #34d399;

  --ac-s1: #3987e5;
  --ac-s2: #199e70;
  --ac-s3: #c98500;
  --ac-s4: #008300;
  --ac-s5: #9085e9;
  --ac-s6: #e66767;
  --ac-grid: #2c2c2a;
  --ac-axis: #383835;
`;

/** Component rules. Adopted into the shadow root, and into the document when a
 *  surface renders into the host page. `.ac-scope` carries the tokens there. */
export const surfaceStyles = `
.ac-scope { ${tokens} font-family: var(--ac-font); color: var(--ac-fg); }
.ac-scope, .ac-scope * { box-sizing: border-box; }

/* Follow the page unless a host overrides it. A surface rendered into someone
   else's dark app must not arrive wearing light-mode ink. */
@media (prefers-color-scheme: dark) {
  .ac-scope:not([data-theme="light"]) { ${darkTokens} }
}
.ac-scope[data-theme="dark"] { ${darkTokens} }
.ac-scope[data-theme="light"] { ${tokens} }

/* The rich UI the agent authored. Full width — it is not a chat bubble. */
.ac-surface { display: flex; flex-direction: column; gap: var(--ac-gap); width: 100%; }
.ac-surface:empty { display: none; }

.ac-render-error, .ac-error {
  padding: 10px 12px; border-radius: 8px; font-size: 13px;
  background: color-mix(in srgb, var(--ac-danger) 12%, transparent);
  color: var(--ac-danger);
  border: 1px solid color-mix(in srgb, var(--ac-danger) 30%, transparent);
}

.ac-card {
  border: 1px solid var(--ac-border); border-radius: var(--ac-radius);
  background: var(--ac-surface); padding: 14px 16px;
  display: flex; flex-direction: column; gap: 10px;
}
.ac-card > .ac-card-title { font-weight: 600; font-size: 14px; }
.ac-card > .ac-card-sub { font-size: 12px; color: var(--ac-muted); margin-top: -8px; }

.ac-row { display: flex; gap: var(--ac-gap); flex-wrap: wrap; align-items: flex-start; }
.ac-row > * { flex: 1 1 220px; min-width: 0; }
.ac-col { display: flex; flex-direction: column; gap: var(--ac-gap); }

.ac-heading { font-weight: 650; line-height: 1.3; margin: 0; }
.ac-text { font-size: 14px; line-height: 1.55; margin: 0; }
.ac-text.muted { color: var(--ac-muted); font-size: 13px; }
.ac-divider { border: none; border-top: 1px solid var(--ac-border); margin: 2px 0; }

.ac-badge {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 2px 9px; border-radius: 999px; font-size: 12px; font-weight: 600;
  background: color-mix(in srgb, var(--ac-muted) 15%, transparent); color: var(--ac-muted);
  white-space: nowrap;
}
.ac-badge[data-tone="ok"]     { background: color-mix(in srgb, var(--ac-ok) 15%, transparent);     color: var(--ac-ok); }
.ac-badge[data-tone="warn"]   { background: color-mix(in srgb, var(--ac-warn) 18%, transparent);   color: var(--ac-warn); }
.ac-badge[data-tone="danger"] { background: color-mix(in srgb, var(--ac-danger) 15%, transparent); color: var(--ac-danger); }
.ac-badge[data-tone="info"]   { background: color-mix(in srgb, var(--ac-accent) 15%, transparent); color: var(--ac-accent); }

.ac-kv { display: grid; grid-template-columns: minmax(120px, max-content) 1fr; gap: 8px 20px; font-size: 13px; }
.ac-kv dt { color: var(--ac-muted); }
.ac-kv dd { margin: 0; font-family: var(--ac-mono); font-size: 12.5px; overflow-wrap: anywhere; }

/* Inside a narrow tile the label column must not starve the value column,
   or short words like "production" get broken across three lines. */
.ac-kv.compact { grid-template-columns: max-content 1fr; gap: 6px 12px; }
.ac-kv.compact dd { text-align: right; }

/* Wide tables scroll inside their own container; the page never scrolls sideways. */
.ac-table-scroll { overflow-x: auto; border: 1px solid var(--ac-border); border-radius: 8px; }
table.ac-table { border-collapse: collapse; width: 100%; font-size: 13px; }
.ac-table th, .ac-table td { text-align: left; padding: 9px 12px; border-bottom: 1px solid var(--ac-border); }
.ac-table th { background: var(--ac-surface); font-weight: 600; white-space: nowrap; }
.ac-table tbody tr:last-child td { border-bottom: none; }
.ac-table td { font-family: var(--ac-mono); font-size: 12.5px; }

.ac-alert { display: flex; gap: 10px; padding: 11px 13px; border-radius: 8px; font-size: 13px; line-height: 1.5; border: 1px solid; }
.ac-alert[data-tone="info"]   { background: color-mix(in srgb, var(--ac-accent) 8%, transparent); border-color: color-mix(in srgb, var(--ac-accent) 30%, transparent); }
.ac-alert[data-tone="warn"]   { background: color-mix(in srgb, var(--ac-warn) 10%, transparent);  border-color: color-mix(in srgb, var(--ac-warn) 35%, transparent); }
.ac-alert[data-tone="danger"] { background: color-mix(in srgb, var(--ac-danger) 8%, transparent); border-color: color-mix(in srgb, var(--ac-danger) 30%, transparent); }
.ac-alert[data-tone="ok"]     { background: color-mix(in srgb, var(--ac-ok) 8%, transparent);     border-color: color-mix(in srgb, var(--ac-ok) 30%, transparent); }
.ac-alert strong { display: block; margin-bottom: 2px; }

.ac-bars { display: flex; flex-direction: column; gap: 8px; }
.ac-bar-row { display: grid; grid-template-columns: minmax(80px, 22%) 1fr max-content; gap: 10px; align-items: center; font-size: 13px; }
.ac-bar-label { color: var(--ac-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ac-bar-track { height: 8px; border-radius: 999px; background: color-mix(in srgb, var(--ac-muted) 18%, transparent); }
.ac-bar-fill { height: 100%; border-radius: 999px; background: var(--ac-accent); }
.ac-bar-value { font-family: var(--ac-mono); font-size: 12px; color: var(--ac-muted); }

pre.ac-code {
  margin: 0; padding: 12px; border-radius: 8px; overflow-x: auto;
  background: var(--ac-surface); border: 1px solid var(--ac-border);
  font-family: var(--ac-mono); font-size: 12.5px; line-height: 1.5;
}

button.ac-action {
  font: inherit; font-size: 13px; font-weight: 500; padding: 7px 13px;
  border-radius: 7px; cursor: pointer; align-self: flex-start;
  border: 1px solid var(--ac-border); background: var(--ac-bg); color: var(--ac-fg);
}
button.ac-action[data-variant="primary"] { background: var(--ac-accent); color: var(--ac-accent-fg); border-color: transparent; }
button.ac-action:hover { filter: brightness(0.97); }

/* ---- dashboard layout ---- */
.ac-dash { display: grid; gap: var(--ac-gap); grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); }
.ac-dash > [data-span="2"] { grid-column: span 2; }
.ac-dash > [data-span="full"] { grid-column: 1 / -1; }
@media (max-width: 700px) { .ac-dash > * { grid-column: 1 / -1 !important; } }

/* ---- stat tile ---- */
.ac-stat {
  border: 1px solid var(--ac-border); border-radius: var(--ac-radius);
  background: var(--ac-surface); padding: 15px 17px;
  display: flex; flex-direction: column; gap: 3px;
}
.ac-stat .label { font-size: 12px; color: var(--ac-muted); }
/* Proportional figures on a large standalone number: tabular-nums makes
   "121" look loose at display sizes. Tabular is for columns. */
.ac-stat .value { font-size: 25px; font-weight: 620; letter-spacing: -.02em; line-height: 1.2; }
.ac-stat .delta { font-size: 12px; color: var(--ac-muted); display: flex; align-items: center; gap: 4px; }
.ac-stat .delta[data-dir="good"] { color: var(--ac-ok); }
.ac-stat .delta[data-dir="bad"] { color: var(--ac-danger); }
.ac-stat .delta .period { color: var(--ac-muted); }
.ac-stat svg.spark { margin-top: 6px; width: 100%; height: 28px; overflow: visible; }
/* The sparkline is not inside .ac-chart, so it needs its own mark specs —
   without fill:none an open path renders as a filled blob. */
.ac-stat svg.spark path { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }

/* A lone stat tile is a figure, not a banner. Left to fill a 1400px page it
   stretches its sparkline into a flat line with a smear on the end, which
   reads as a rendering fault rather than as data. Inside a Dashboard cell or
   a Card the tile fills its column as before. */
.ac-surface > .ac-stat, .ac-surface > .ac-scope > .ac-stat { max-width: 340px; }

/* ---- charts ---- */
.ac-chart { display: flex; flex-direction: column; gap: 8px; position: relative; min-width: 0; }
.ac-chart .head { display: flex; align-items: baseline; gap: 12px; }
.ac-chart .head h4 { margin: 0; font-size: 14px; font-weight: 600; }
.ac-chart .head .sub { font-size: 12px; color: var(--ac-muted); }
.ac-chart .head .spacer { flex: 1; }
.ac-chart .toggle {
  font: inherit; font-size: 11.5px; color: var(--ac-muted); cursor: pointer;
  background: none; border: 1px solid var(--ac-border); border-radius: 6px; padding: 3px 8px;
}
.ac-chart .toggle:hover { color: var(--ac-fg); }
.ac-chart svg.plot { width: 100%; height: auto; display: block; touch-action: none; }
.ac-chart svg.plot:focus-visible { outline: 2px solid var(--ac-accent); outline-offset: 2px; border-radius: 6px; }

/* Gridlines and axes: solid hairlines, one shade off the surface. Never dashed. */
.ac-chart .grid line { stroke: var(--ac-grid); stroke-width: 1; }
.ac-chart .axis line { stroke: var(--ac-axis); stroke-width: 1; }
.ac-chart text { fill: var(--ac-muted); font-size: 10.5px; font-family: var(--ac-font); }
/* Axis ticks are a column of numbers — tabular is right here. */
.ac-chart text.tick { font-variant-numeric: tabular-nums; }
/* Text never wears the data colour; the mark beside it carries identity. */
.ac-chart text.direct { fill: var(--ac-fg); font-size: 11px; font-weight: 600; }

.ac-chart .line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.ac-chart .area { opacity: .10; }
/* 2px surface ring keeps a marker legible where it crosses a line. */
.ac-chart .dot { stroke: var(--ac-surface); stroke-width: 2; }
.ac-chart .crosshair { stroke: var(--ac-axis); stroke-width: 1; pointer-events: none; }

.ac-legend { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 12px; color: var(--ac-muted); }
.ac-legend span { display: inline-flex; align-items: center; gap: 6px; }
.ac-legend i { width: 10px; height: 10px; border-radius: 3px; flex: none; }

.ac-tip {
  position: absolute; pointer-events: none; z-index: 3; opacity: 0;
  transform: translate(-50%, -100%); transition: opacity .1s;
  background: var(--ac-bg); border: 1px solid var(--ac-border); border-radius: 8px;
  box-shadow: 0 4px 16px rgba(0,0,0,.12); padding: 8px 10px; min-width: 110px;
  font-size: 12px; line-height: 1.5;
}
.ac-tip[data-show] { opacity: 1; }
.ac-tip b { display: block; font-size: 11px; color: var(--ac-muted); font-weight: 500; margin-bottom: 3px; }
.ac-tip .row { display: flex; align-items: center; gap: 6px; }
.ac-tip .row i { width: 8px; height: 8px; border-radius: 2px; flex: none; }
.ac-tip .row .v { margin-left: auto; font-variant-numeric: tabular-nums; font-weight: 600; }

/* The table-view twin. Every value in a chart is reachable without colour. */
.ac-chart .tableview { display: none; }
.ac-chart[data-view="table"] .tableview { display: block; }
.ac-chart[data-view="table"] .plot, .ac-chart[data-view="table"] .ac-legend { display: none; }

/* ---- donut ---- */
.ac-donut-wrap { display: flex; align-items: center; gap: 20px; flex-wrap: wrap; }
.ac-donut-wrap svg { flex: none; }
.ac-donut-total { font-size: 20px; font-weight: 650; fill: var(--ac-fg); }
.ac-donut-cap { font-size: 10px; fill: var(--ac-muted); }
.ac-donut-legend { display: flex; flex-direction: column; gap: 7px; font-size: 12.5px; min-width: 150px; flex: 1; }
.ac-donut-legend .item { display: flex; align-items: center; gap: 8px; }
.ac-donut-legend i { width: 10px; height: 10px; border-radius: 3px; flex: none; }
.ac-donut-legend .v { margin-left: auto; font-variant-numeric: tabular-nums; color: var(--ac-muted); }

/* ---- data grid ---- */
.ac-grid-root { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
.ac-grid-controls { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.ac-grid-controls input[type="search"], .ac-grid-controls select {
  font: inherit; font-size: 13px; padding: 7px 10px; color: var(--ac-fg);
  border: 1px solid var(--ac-border); border-radius: 8px; background: var(--ac-bg);
}
.ac-grid-controls input[type="search"] { flex: 1 1 200px; min-width: 140px; }
.ac-grid-controls input:focus-visible, .ac-grid-controls select:focus-visible { outline: 2px solid var(--ac-accent); outline-offset: -1px; }
.ac-grid-controls .count { margin-left: auto; font-size: 12px; color: var(--ac-muted); white-space: nowrap; }
.ac-grid-controls button.toggle {
  font: inherit; font-size: 11.5px; color: var(--ac-muted); cursor: pointer;
  background: none; border: 1px solid var(--ac-border); border-radius: 6px; padding: 6px 10px;
}
.ac-grid-controls button.toggle:hover { color: var(--ac-fg); }

.ac-grid-table th[data-sortable] { cursor: pointer; user-select: none; white-space: nowrap; }
.ac-grid-table th[data-sortable]:hover { color: var(--ac-fg); }
.ac-grid-table th .arrow { opacity: .35; margin-left: 5px; font-size: 10px; }
.ac-grid-table th[aria-sort="ascending"] .arrow,
.ac-grid-table th[aria-sort="descending"] .arrow { opacity: 1; }
.ac-grid-table td[data-align="right"], .ac-grid-table th[data-align="right"] { text-align: right; font-variant-numeric: tabular-nums; }
.ac-grid-table .empty { text-align: center; color: var(--ac-muted); padding: 26px 12px; font-family: var(--ac-font); }

.ac-pager { display: flex; align-items: center; gap: 6px; }
.ac-pager .info { font-size: 12px; color: var(--ac-muted); margin-right: auto; font-variant-numeric: tabular-nums; }
.ac-pager button {
  font: inherit; font-size: 12.5px; padding: 5px 11px; cursor: pointer;
  border: 1px solid var(--ac-border); border-radius: 7px; background: var(--ac-bg); color: var(--ac-fg);
}
.ac-pager button:disabled { opacity: .4; cursor: default; }
.ac-pager button[aria-current="page"] { background: var(--ac-accent); color: var(--ac-accent-fg); border-color: transparent; font-weight: 600; }
`;

/** The chat chrome. Shadow root only. */
const chatStyles = `
:host {
  ${tokens}
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 320px;
  font-family: var(--ac-font);
  color: var(--ac-fg);
  background: var(--ac-bg);
  border: 1px solid var(--ac-border);
  border-radius: var(--ac-radius);
  overflow: hidden;
  box-sizing: border-box;
}

/* Inside the floating widget the chrome belongs to the panel, not to us. */
:host([bare]) { border: none; border-radius: 0; min-height: 0; }
:host([bare]) header { display: none; }

@media (prefers-color-scheme: dark) {
  :host(:not([theme="light"])) { ${darkTokens} }
}
:host([theme="dark"]) { ${darkTokens} }
:host([theme="light"]) { ${tokens} }

* { box-sizing: border-box; }

header {
  display: flex; align-items: center; gap: 8px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--ac-border);
  font-weight: 600; font-size: 14px;
}
header .ac-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--ac-ok); }
header .ac-sub { margin-left: auto; font-weight: 400; font-size: 12px; color: var(--ac-muted); }

.ac-log {
  flex: 1; overflow-y: auto; padding: 16px;
  display: flex; flex-direction: column; gap: 16px;
}

.ac-turn { display: flex; flex-direction: column; gap: 10px; max-width: 100%; }
.ac-turn[data-role="user"] { align-items: flex-end; }

.ac-bubble {
  padding: 10px 14px; border-radius: var(--ac-radius);
  line-height: 1.55; font-size: 14px; white-space: pre-wrap;
  max-width: 85%;
}
.ac-turn[data-role="user"] .ac-bubble { background: var(--ac-accent); color: var(--ac-accent-fg); }
.ac-turn[data-role="agent"] .ac-bubble { background: var(--ac-surface); }
.ac-bubble:empty { display: none; }

/* Markdown prose. Set once the bubble holds real block elements — their own
   margins do the spacing now, so the pre-wrap that was standing in for them
   would double every gap. */
.ac-bubble[data-md] { white-space: normal; }
.ac-bubble[data-md] > :first-child { margin-top: 0; }
.ac-bubble[data-md] > :last-child { margin-bottom: 0; }
.ac-bubble[data-md] p { margin: 0 0 8px; }
.ac-bubble[data-md] h3 { margin: 12px 0 6px; font-size: 15px; font-weight: 650; }
.ac-bubble[data-md] h4 { margin: 12px 0 6px; font-size: 13.5px; font-weight: 650; }
.ac-bubble[data-md] ul,
.ac-bubble[data-md] ol { margin: 0 0 8px; padding-left: 20px; }
.ac-bubble[data-md] li { margin: 2px 0; }
.ac-bubble[data-md] a { color: inherit; text-decoration: underline; text-underline-offset: 2px; }
.ac-bubble[data-md] blockquote {
  margin: 8px 0; padding-left: 10px;
  border-left: 2px solid var(--ac-border); color: var(--ac-muted);
}
.ac-bubble[data-md] hr { border: 0; border-top: 1px solid var(--ac-border); margin: 10px 0; }
.ac-bubble[data-md] code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px;
  background: color-mix(in srgb, currentColor 8%, transparent);
  padding: 1px 5px; border-radius: 4px;
}
/* The <code> inside carries the tint already; a second one would stack. */
.ac-bubble[data-md] pre {
  margin: 8px 0; padding: 10px 12px; overflow-x: auto;
  background: color-mix(in srgb, currentColor 6%, transparent);
  border-radius: var(--ac-radius);
}
.ac-bubble[data-md] pre code { background: none; padding: 0; }

/* Shown in the transcript when the surface was rendered into the host page
   instead. Without it the answer looks like prose with nothing behind it. */
.ac-elsewhere {
  display: inline-flex; align-items: center; gap: 6px; align-self: flex-start;
  font-size: 12px; color: var(--ac-muted);
  border: 1px dashed var(--ac-border); border-radius: 999px; padding: 4px 11px;
  background: none; cursor: pointer; font-family: inherit;
}
.ac-elsewhere:hover { color: var(--ac-fg); border-color: var(--ac-muted); }
.ac-elsewhere::before { content: "↗"; }

/* "Thinking… 3s" — a plain line of text, not a chip. The label shimmers so it
   reads as live rather than frozen; no box, no dot, no border. */
.ac-status {
  align-self: flex-start;
  font-size: 13px; line-height: 1.5;
  color: var(--ac-muted);
  padding: 2px 2px 2px 0;
}
.ac-status .ac-status-label {
  background: linear-gradient(
    90deg,
    var(--ac-muted) 0%, var(--ac-muted) 40%,
    var(--ac-fg) 50%,
    var(--ac-muted) 60%, var(--ac-muted) 100%
  );
  background-size: 250% 100%;
  -webkit-background-clip: text; background-clip: text;
  color: transparent;
  animation: ac-shimmer 2.2s linear infinite;
}
.ac-status .ac-status-time { color: var(--ac-muted); opacity: .75; font-variant-numeric: tabular-nums; }
@keyframes ac-shimmer { from { background-position: 150% 0; } to { background-position: -50% 0; } }
@media (prefers-reduced-motion: reduce) {
  .ac-status .ac-status-label { animation: none; color: var(--ac-muted); -webkit-text-fill-color: currentColor; }
}

.ac-thinking { display: flex; gap: 4px; padding: 4px 0; }
.ac-thinking i {
  width: 6px; height: 6px; border-radius: 50%; background: var(--ac-muted);
  animation: ac-pulse 1.2s infinite ease-in-out;
}
.ac-thinking i:nth-child(2) { animation-delay: .15s; }
.ac-thinking i:nth-child(3) { animation-delay: .3s; }
@keyframes ac-pulse { 0%, 60%, 100% { opacity: .25; } 30% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .ac-thinking i { animation: none; opacity: .5; } }

form {
  display: flex; gap: 8px; padding: 12px;
  border-top: 1px solid var(--ac-border); background: var(--ac-bg);
}
textarea {
  flex: 1; resize: none; font: inherit; font-size: 14px;
  padding: 10px 12px; border-radius: 8px; min-height: 42px; max-height: 140px;
  border: 1px solid var(--ac-border); background: var(--ac-bg); color: var(--ac-fg);
}
textarea:focus-visible { outline: 2px solid var(--ac-accent); outline-offset: -1px; }
button.ac-send {
  font: inherit; font-weight: 600; font-size: 14px; padding: 0 18px;
  border: none; border-radius: 8px; cursor: pointer;
  background: var(--ac-accent); color: var(--ac-accent-fg);
}
button.ac-send:disabled { opacity: .5; cursor: default; }
`;

/** What the shadow root adopts: chrome + the component rules. */
export const styles = chatStyles + surfaceStyles;
