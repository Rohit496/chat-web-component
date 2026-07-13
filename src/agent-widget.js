import './agent-chat.js';
import { widgetStyles } from './widget-styles.js';

const sheet = new CSSStyleSheet();
sheet.replaceSync(widgetStyles);

// The components every team gets without configuring anything: layout, text,
// badges, tables, stat tiles, the four chart types, and the sortable,
// filterable, paginated data grid. Resolved against this module rather than the
// page, so the widget keeps working wherever a team copies it to.
const DEFAULT_CATALOG = new URL('../catalogs/base.js', import.meta.url).href;

/**
 * The catalog imports `echarts`, `tabulator`, and `@openuidev/lang-core` by bare
 * name. A bundler resolves those; a plain HTML page needs an import map, and
 * without one the browser throws "Failed to resolve module specifier" — which
 * names the mechanism and not the fix. Say the fix.
 */
function explainImport(err) {
  if (!/resolve module specifier/i.test(err?.message ?? '')) return err.message;
  return (
    'The page is missing an import map. Add this to <head>, before the widget script:\n\n' +
    '<script type="importmap">{"imports":{' +
    '"echarts":"/vendor/echarts.js",' +
    '"tabulator":"/vendor/tabulator.js",' +
    '"@openuidev/lang-core":"/vendor/openui-lang.js"}}</script>'
  );
}

const SPARK = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
  <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"
        stroke="currentColor" stroke-width="1.6" stroke-linecap="round" opacity=".55"/>
  <circle cx="12" cy="12" r="4.2" fill="currentColor"/>
</svg>`;
const GEAR = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.8"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M16.9 16.9l2.1 2.1M19.1 4.9l-2.1 2.1M7 16.9l-2.1 2.1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`;
const CLOSE = `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;

/**
 * <agent-chat-widget> — the floating agent icon that any team drops onto their
 * own app.
 *
 *   <script type="module" src="/src/agent-widget.js"></script>
 *   <agent-chat-widget discover="/api/teams"></agent-chat-widget>
 *
 * On first load it shows a connect screen: pick the bot for your app (or point
 * it at a custom endpoint and catalog), press Connect, and it verifies the
 * connection before you ever type a message. The choice is remembered per
 * origin, so every later visit opens straight into chat.
 *
 * A team that already knows its configuration can skip the screen entirely:
 *
 *   <agent-chat-widget endpoint="/api/platform" catalog="/catalogs/platform.js"></agent-chat-widget>
 *
 * Events: agent-chat-widget:connected { endpoint, catalogId }
 *         agent-chat-widget:disconnected
 *         (plus every agent-chat:* event, which bubbles through)
 */
export class AgentChatWidget extends HTMLElement {
  static observedAttributes = ['open'];

  #bots = [];
  #config = null;
  #chat = null;
  #connecting = false;

  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).adoptedStyleSheets = [sheet];
  }

  get storageKey() {
    return this.getAttribute('storage-key') ?? `agent-chat:${location.origin}`;
  }

  get open() {
    return this.hasAttribute('open');
  }
  set open(value) {
    this.toggleAttribute('open', !!value);
  }

  async connectedCallback() {
    this.#renderShell();

    // An explicitly configured widget never shows the connect screen. A catalog
    // is optional: without one the team gets the standard components, which is
    // the whole point of `<agent-chat-widget endpoint="/api/my-team">`.
    const endpoint = this.getAttribute('endpoint');
    if (endpoint) {
      await this.connect({
        endpoint,
        catalog: this.getAttribute('catalog') ?? undefined,
        heading: this.getAttribute('heading'),
      });
      return;
    }

    this.#bots = await this.#discover();
    const saved = this.#loadConfig();
    if (saved) {
      await this.connect(saved);
    } else {
      this.#renderConnect();
    }
  }

  attributeChangedCallback(name) {
    if (name !== 'open' || !this.shadowRoot?.firstChild) return;
    const fab = this.shadowRoot.querySelector('.fab');
    fab.setAttribute('aria-expanded', String(this.open));
    if (this.open) this.shadowRoot.querySelector('.panel [autofocus], .panel button')?.focus();
  }

  // ---------------------------------------------------------------- connect

  /**
   * Verify a configuration, then mount the chat against it.
   *
   * Two independent checks, reported separately, because they fail for
   * different reasons and the fix differs:
   *   1. the catalog must import and look like a catalog  → hard failure
   *   2. the endpoint should answer a probe               → soft failure
   * A custom endpoint may legitimately not implement /info. Refusing to connect
   * over that would block exactly the teams this screen exists to serve, so it
   * connects and says the endpoint is unverified.
   */
  async connect(config) {
    if (this.#connecting) return;
    this.#connecting = true;
    this.#setStatus('connecting', 'info', 'Connecting…');

    let probe = null;
    try {
      const res = await fetch(`${config.endpoint.replace(/\/$/, '')}/info`, { headers: { accept: 'application/json' } });
      if (res.ok) probe = await res.json();
    } catch {
      // Network failure and 404 are the same to us here — no probe, no proof.
    }

    // Where the components come from, in order of who knows best: this page,
    // then the endpoint itself, then the standard catalog that ships with the
    // component. A team that draws stat tiles, charts, tables, and grids —
    // which is nearly every team — never has to author or host anything.
    const catalogUrl = config.catalog || probe?.catalogUrl || DEFAULT_CATALOG;

    let catalog;
    try {
      const mod = await import(new URL(catalogUrl, document.baseURI).href);
      catalog = mod.default ?? mod.catalog;
      if (!catalog?.id || !catalog.components) throw new Error('not a catalog');
    } catch (err) {
      this.#connecting = false;
      this.#fail(config, `Could not load the catalog at ${catalogUrl}. ${explainImport(err)}`);
      return;
    }

    if (probe && probe.catalogId && probe.catalogId !== catalog.id) {
      this.#connecting = false;
      this.#fail(
        config,
        `That endpoint serves "${probe.catalogId}" but the catalog is "${catalog.id}". ` +
          `The agent would emit components this page cannot draw.`,
      );
      return;
    }

    this.#config = {
      endpoint: config.endpoint,
      catalog: catalogUrl,
      heading: config.heading || probe?.heading || 'Assistant',
      subheading: config.subheading ?? probe?.subheading ?? '',
      unverified: !probe,
    };
    this.#saveConfig(this.#config);
    this.#connecting = false;
    this.#renderChat(catalog);

    this.dispatchEvent(
      new CustomEvent('agent-chat-widget:connected', {
        detail: { endpoint: this.#config.endpoint, catalogId: catalog.id, verified: !!probe },
        bubbles: true, composed: true,
      }),
    );
  }

  /** Rebuild the connect screen, then paint the reason onto it. Order matters:
   *  #renderConnect() replaces the body, which would discard an earlier status. */
  #fail(config, message) {
    this.#renderConnect(config);
    this.#setStatus('error', 'error', message);
  }

  disconnect() {
    localStorage.removeItem(this.storageKey);
    this.#config = null;
    this.#chat = null;
    this.#renderConnect();
    this.dispatchEvent(new CustomEvent('agent-chat-widget:disconnected', { bubbles: true, composed: true }));
  }

  async #discover() {
    const url = this.getAttribute('discover');
    if (!url) return [];
    try {
      const res = await fetch(url, { headers: { accept: 'application/json' } });
      if (!res.ok) return [];
      const body = await res.json();
      return Array.isArray(body.teams) ? body.teams : [];
    } catch {
      return [];
    }
  }

  #loadConfig() {
    try {
      const raw = localStorage.getItem(this.storageKey);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed?.endpoint ? parsed : null;
    } catch {
      return null;
    }
  }

  #saveConfig(config) {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(config));
    } catch {
      // Private mode, quota, a blocked third-party context. The widget still
      // works for this session; it just will not remember.
    }
  }

  // ----------------------------------------------------------------- render

  #renderShell() {
    this.shadowRoot.innerHTML = `
      <div class="panel" role="dialog" aria-modal="false" aria-label="Assistant">
        <header>
          <span class="status-dot" data-state="idle"></span>
          <div class="grow">
            <div class="title">Assistant</div>
            <div class="sub"></div>
          </div>
          <button class="icon-btn settings" title="Change connection" aria-label="Change connection" hidden>${GEAR}</button>
          <button class="icon-btn close" title="Close" aria-label="Close">${CLOSE}</button>
        </header>
        <div class="body"></div>
      </div>
      <button class="fab" aria-expanded="false" aria-haspopup="dialog" aria-label="Open assistant">
        ${SPARK}<span class="unconfigured" hidden></span>
      </button>`;

    const fab = this.shadowRoot.querySelector('.fab');
    fab.addEventListener('click', () => (this.open = !this.open));
    this.shadowRoot.querySelector('.close').addEventListener('click', () => {
      this.open = false;
      fab.focus();
    });
    this.shadowRoot.querySelector('.settings').addEventListener('click', () => this.#renderConnect(this.#config));

    this.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.open) {
        this.open = false;
        fab.focus();
      }
    });
  }

  #setStatus(state, tone, message) {
    this.shadowRoot.querySelector('.status-dot').dataset.state = state;
    const status = this.shadowRoot.querySelector('.status');
    if (!status) return;
    if (tone) status.dataset.tone = tone;
    else delete status.dataset.tone;
    status.textContent = message ?? '';
  }

  #renderChat(catalog) {
    const { heading, subheading, endpoint, unverified } = this.#config;

    this.shadowRoot.querySelector('.title').textContent = heading;
    this.shadowRoot.querySelector('.sub').textContent = unverified
      ? `${endpoint} · unverified`
      : subheading || endpoint;
    this.shadowRoot.querySelector('.status-dot').dataset.state = 'connected';
    this.shadowRoot.querySelector('.settings').hidden = false;
    this.shadowRoot.querySelector('.unconfigured').hidden = true;

    const chat = document.createElement('agent-chat');
    chat.setAttribute('bare', '');
    chat.setAttribute('endpoint', endpoint);
    chat.setAttribute('greeting', `Connected to ${heading}. Ask me anything about it.`);
    chat.setAttribute('placeholder', 'Ask a question…');
    if (this.getAttribute('theme')) chat.setAttribute('theme', this.getAttribute('theme'));
    if (this.getAttribute('surface-mode')) chat.setAttribute('surface-mode', this.getAttribute('surface-mode'));
    chat.catalog = catalog; // Hand over the loaded module; don't make it re-import.

    // The chat lives in *our* shadow root, so a selector it resolves itself
    // would never escape to the host page. Resolve it here, against the
    // document, and hand over the element.
    const selector = this.getAttribute('surface-target');
    if (selector) {
      const target = document.querySelector(selector);
      if (target) chat.surfaceTarget = target;
      else console.warn(`<agent-chat-widget>: surface-target "${selector}" matched nothing.`);
    }

    this.shadowRoot.querySelector('.body').replaceChildren(chat);
    this.#chat = chat;
    queueMicrotask(() => chat.shadowRoot?.querySelector('textarea')?.focus());
  }

  #renderConnect(prefill = null) {
    this.shadowRoot.querySelector('.title').textContent = 'Connect an assistant';
    this.shadowRoot.querySelector('.sub').textContent = 'One-time setup for this app';
    this.shadowRoot.querySelector('.settings').hidden = true;
    this.shadowRoot.querySelector('.unconfigured').hidden = !!this.#config;
    if (!this.#config) this.shadowRoot.querySelector('.status-dot').dataset.state = 'idle';

    const selected = prefill?.endpoint;
    const known = this.#bots.some((bot) => bot.endpoint === selected);

    const form = document.createElement('form');
    form.className = 'connect';
    form.innerHTML = `
      <h2>Which assistant serves this app?</h2>
      <p class="lede">Pick your team's bot. It can only draw the components your team registered,
        so it will never render something this page does not understand.</p>

      <fieldset>
        <legend>Available assistants</legend>
        ${this.#bots
          .map(
            (bot, i) => `
          <label class="bot">
            <input type="radio" name="bot" value="${bot.endpoint}"
                   data-catalog="${bot.catalogUrl ?? ''}" data-heading="${escapeAttr(bot.heading)}"
                   data-sub="${escapeAttr(bot.subheading)}"
                   ${bot.endpoint === selected || (!selected && i === 0) ? 'checked' : ''}>
            <span>
              <span class="name"></span>
              <span class="desc"></span>
              <span class="meta">${bot.endpoint} · ${bot.components} components</span>
            </span>
          </label>`,
          )
          .join('')}
        <label class="bot">
          <input type="radio" name="bot" value="custom" ${selected && !known ? 'checked' : ''}>
          <span>
            <span class="name">Custom endpoint</span>
            <span class="desc">Point at your own agent. It uses the standard components unless you name a catalog.</span>
          </span>
        </label>
      </fieldset>

      <div class="custom">
        <label class="field">Endpoint
          <input name="endpoint" placeholder="/api/my-team" value="${!known && selected ? escapeAttr(selected) : ''}">
        </label>
        <label class="field">Catalog module URL <span class="hint">optional</span>
          <input name="catalog" placeholder="standard components" value="${!known && prefill?.catalog ? escapeAttr(prefill.catalog) : ''}">
        </label>
      </div>

      <div class="status"></div>

      <div class="actions">
        <button class="primary" type="submit" autofocus>Connect</button>
        ${this.#config ? '<button class="ghost" type="button" data-cancel>Cancel</button>' : ''}
      </div>`;

    // Text nodes, not interpolated markup: a team name arrives from a server
    // response, and this is the connect screen, not a place to be clever.
    form.querySelectorAll('.bot').forEach((label, i) => {
      const bot = this.#bots[i];
      if (!bot) return;
      label.querySelector('.name').textContent = bot.heading;
      label.querySelector('.desc').textContent = bot.description;
    });

    const custom = form.querySelector('.custom');
    const syncCustom = () => {
      const value = form.querySelector('input[name="bot"]:checked')?.value;
      custom.toggleAttribute('data-shown', value === 'custom');
    };
    form.addEventListener('change', syncCustom);
    syncCustom();

    form.querySelector('[data-cancel]')?.addEventListener('click', () => this.#renderChat(this.#chat.catalog));

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const choice = form.querySelector('input[name="bot"]:checked');
      if (!choice) return;

      const config =
        choice.value === 'custom'
          ? {
              endpoint: form.elements.endpoint.value.trim(),
              catalog: form.elements.catalog.value.trim(),
            }
          : {
              endpoint: choice.value,
              catalog: choice.dataset.catalog || undefined,
              heading: choice.dataset.heading,
              subheading: choice.dataset.sub,
            };

      if (!config.endpoint) {
        this.#setStatus('error', 'error', 'An endpoint is required.');
        return;
      }
      form.querySelector('.primary').disabled = true;
      this.connect(config).finally(() => {
        const button = this.shadowRoot.querySelector('.primary');
        if (button) button.disabled = false;
      });
    });

    this.shadowRoot.querySelector('.body').replaceChildren(form);
  }
}

const escapeAttr = (value) => String(value ?? '').replace(/"/g, '&quot;').replace(/</g, '&lt;');

if (!customElements.get('agent-chat-widget')) customElements.define('agent-chat-widget', AgentChatWidget);
