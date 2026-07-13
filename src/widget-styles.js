export const widgetStyles = `
:host {
  --acw-accent: #2563eb;
  --acw-accent-fg: #ffffff;
  --acw-bg: #ffffff;
  --acw-fg: #1a1a1a;
  --acw-muted: #6b7280;
  --acw-border: #e5e7eb;
  --acw-surface: #f9fafb;
  --acw-ok: #059669;
  --acw-danger: #dc2626;
  --acw-warn: #d97706;
  --acw-shadow: 0 12px 40px rgba(0,0,0,.16), 0 2px 8px rgba(0,0,0,.08);

  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 2147483000;
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  color: var(--acw-fg);
}
:host([position="bottom-left"]) { right: auto; left: 24px; }

@media (prefers-color-scheme: dark) {
  :host(:not([theme="light"])) {
    --acw-bg: #12151a;
    --acw-fg: #e6e8eb;
    --acw-muted: #9099a6;
    --acw-border: #262b33;
    --acw-surface: #191d24;
    --acw-ok: #34d399;
    --acw-danger: #f87171;
    --acw-warn: #fbbf24;
    --acw-shadow: 0 12px 40px rgba(0,0,0,.5), 0 2px 8px rgba(0,0,0,.4);
  }
}

:host([theme="dark"]) {
  --acw-bg: #12151a;
  --acw-fg: #e6e8eb;
  --acw-muted: #9099a6;
  --acw-border: #262b33;
  --acw-surface: #191d24;
  --acw-ok: #34d399;
  --acw-danger: #f87171;
  --acw-warn: #fbbf24;
  --acw-shadow: 0 12px 40px rgba(0,0,0,.5), 0 2px 8px rgba(0,0,0,.4);
}

* { box-sizing: border-box; }

/* ---- the floating agent icon ---- */
.fab {
  width: 58px; height: 58px; border-radius: 50%;
  border: none; cursor: pointer; padding: 0;
  display: grid; place-items: center;
  background: var(--acw-accent); color: var(--acw-accent-fg);
  box-shadow: var(--acw-shadow);
  transition: transform .18s ease, box-shadow .18s ease;
}
.fab:hover { transform: translateY(-2px) scale(1.03); }
.fab:active { transform: translateY(0) scale(.97); }
.fab:focus-visible { outline: 3px solid var(--acw-accent); outline-offset: 3px; }
.fab svg { width: 26px; height: 26px; }
:host([open]) .fab { transform: scale(.9); opacity: .85; }

/* A dot on the icon when the widget is not yet connected to anything. */
.fab .unconfigured {
  position: absolute; top: 2px; right: 2px;
  width: 13px; height: 13px; border-radius: 50%;
  background: var(--acw-warn); border: 2px solid var(--acw-bg);
}
.fab { position: relative; }

/* ---- the panel ---- */
.panel {
  position: absolute; bottom: 74px; right: 0;
  width: 420px; max-width: calc(100vw - 32px);
  height: 640px; max-height: calc(100vh - 130px);
  display: none; flex-direction: column;
  background: var(--acw-bg);
  border: 1px solid var(--acw-border);
  border-radius: 16px;
  box-shadow: var(--acw-shadow);
  overflow: hidden;
}
:host([position="bottom-left"]) .panel { right: auto; left: 0; }
:host([open]) .panel { display: flex; animation: acw-in .18s ease-out; }
@keyframes acw-in { from { opacity: 0; transform: translateY(8px); } }
@media (prefers-reduced-motion: reduce) {
  :host([open]) .panel { animation: none; }
  .fab { transition: none; }
}

@media (max-width: 520px) {
  :host { right: 16px; bottom: 16px; left: 16px; }
  .panel { width: auto; left: 0; right: 0; height: calc(100vh - 110px); }
}

.panel header {
  display: flex; align-items: center; gap: 10px;
  padding: 13px 14px 13px 16px;
  border-bottom: 1px solid var(--acw-border);
  background: var(--acw-surface);
}
.panel header .title { font-weight: 600; font-size: 14px; line-height: 1.2; }
.panel header .sub { font-size: 11.5px; color: var(--acw-muted); }
.panel header .grow { flex: 1; min-width: 0; }
.panel header .title, .panel header .sub { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.status-dot { width: 9px; height: 9px; border-radius: 50%; flex: none; background: var(--acw-muted); }
.status-dot[data-state="connected"] { background: var(--acw-ok); }
.status-dot[data-state="error"] { background: var(--acw-danger); }
.status-dot[data-state="connecting"] { background: var(--acw-warn); animation: acw-blink 1s infinite; }
@keyframes acw-blink { 50% { opacity: .3; } }

.icon-btn {
  width: 30px; height: 30px; flex: none; padding: 0;
  display: grid; place-items: center;
  border: none; border-radius: 7px; cursor: pointer;
  background: transparent; color: var(--acw-muted);
}
.icon-btn:hover { background: var(--acw-border); color: var(--acw-fg); }
.icon-btn:focus-visible { outline: 2px solid var(--acw-accent); outline-offset: 1px; }
.icon-btn svg { width: 16px; height: 16px; }

.body { flex: 1; min-height: 0; display: flex; flex-direction: column; }
agent-chat { flex: 1; min-height: 0; }

/* ---- the connect screen ---- */
.connect { flex: 1; overflow-y: auto; padding: 20px; display: flex; flex-direction: column; gap: 18px; }
.connect h2 { font-size: 15px; margin: 0; }
.connect p.lede { margin: -12px 0 0; font-size: 13px; line-height: 1.5; color: var(--acw-muted); }

fieldset { border: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
legend { font-size: 11px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--acw-muted); padding: 0 0 8px; }

/* Each discovered bot is a radio card. Clicking the card picks the bot. */
.bot {
  display: flex; gap: 11px; align-items: flex-start;
  padding: 12px 13px; cursor: pointer;
  border: 1px solid var(--acw-border); border-radius: 10px;
  background: var(--acw-bg); transition: border-color .12s ease, background .12s ease;
}
.bot:hover { border-color: color-mix(in srgb, var(--acw-accent) 45%, var(--acw-border)); }
.bot:has(input:checked) {
  border-color: var(--acw-accent);
  background: color-mix(in srgb, var(--acw-accent) 6%, transparent);
}
.bot:has(input:focus-visible) { outline: 2px solid var(--acw-accent); outline-offset: 1px; }
.bot input { margin: 2px 0 0; accent-color: var(--acw-accent); flex: none; }
.bot > span { display: flex; flex-direction: column; min-width: 0; }
.bot .name { font-size: 13.5px; font-weight: 600; }
.bot .desc { font-size: 12px; line-height: 1.45; color: var(--acw-muted); margin-top: 2px; }
.bot .meta { font-size: 11px; color: var(--acw-muted); margin-top: 5px; font-family: ui-monospace, Menlo, monospace; }

.custom { display: none; flex-direction: column; gap: 10px; padding-top: 2px; }
.custom[data-shown] { display: flex; }
label.field { display: flex; flex-direction: column; gap: 5px; font-size: 12px; color: var(--acw-muted); }
label.field input {
  font: inherit; font-size: 13px; padding: 9px 11px;
  border: 1px solid var(--acw-border); border-radius: 8px;
  background: var(--acw-bg); color: var(--acw-fg);
  font-family: ui-monospace, Menlo, monospace;
}
label.field input:focus-visible { outline: 2px solid var(--acw-accent); outline-offset: -1px; }

.actions { display: flex; gap: 8px; align-items: center; margin-top: auto; padding-top: 4px; }
button.primary {
  font: inherit; font-size: 13.5px; font-weight: 600;
  padding: 10px 18px; border: none; border-radius: 8px; cursor: pointer;
  background: var(--acw-accent); color: var(--acw-accent-fg);
}
button.primary:disabled { opacity: .55; cursor: default; }
button.ghost {
  font: inherit; font-size: 13px; padding: 10px 14px; cursor: pointer;
  border: 1px solid var(--acw-border); border-radius: 8px;
  background: transparent; color: var(--acw-fg);
}

.status { font-size: 12.5px; line-height: 1.5; padding: 10px 12px; border-radius: 8px; display: none; }
.status[data-tone] { display: block; }
.status[data-tone="ok"]     { background: color-mix(in srgb, var(--acw-ok) 12%, transparent);     color: var(--acw-ok); }
.status[data-tone="error"]  { background: color-mix(in srgb, var(--acw-danger) 12%, transparent); color: var(--acw-danger); }
.status[data-tone="warn"]   { background: color-mix(in srgb, var(--acw-warn) 14%, transparent);   color: var(--acw-warn); }
.status[data-tone="info"]   { background: var(--acw-surface); color: var(--acw-muted); }
`;
