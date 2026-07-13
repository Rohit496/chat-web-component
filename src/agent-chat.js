import { Surface } from './renderer.js';
import { readEventStream, applyMessage } from './protocol.js';
import { styles, surfaceStyles } from './styles.js';

const sheet = new CSSStyleSheet();
sheet.replaceSync(styles);

// In OpenUI Lang mode the answer is a single surface, and each turn's answer
// replaces the last. One stable id is all it needs.
const LANG_SURFACE = 'lang';

// The markdown source behind each agent bubble. Held off to the side because a
// bubble painted as plain text (the formatter has not loaded yet) has to be
// repaintable from its source once the formatter arrives — and by then its own
// textContent may have been collapsed by the markup it never got.
const BUBBLE_TEXT = new WeakMap();

// A surface rendered into the host page is outside every shadow root, so the
// component rules have to reach the document. Adopted once per page, no matter
// how many <agent-chat> elements ask for it, and never when nothing does.
let documentSheet = null;
function adoptSurfaceStyles() {
  if (documentSheet) return;
  documentSheet = new CSSStyleSheet();
  documentSheet.replaceSync(surfaceStyles);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, documentSheet];
}

/**
 * <agent-chat> — a buildless chat element that renders agent-authored UI.
 *
 *   <agent-chat
 *     endpoint="/api/platform/chat"
 *     catalog="./catalogs/platform.js"
 *     heading="Platform Team"
 *     theme="dark">
 *   </agent-chat>
 *
 * A team supplies two things and nothing else: an `endpoint` that streams the
 * protocol, and a `catalog` of components the agent is allowed to compose.
 * Everything below is generic.
 *
 * Events dispatched on the element:
 *   agent-chat:action  { action, payload }  a catalog Button was pressed
 *   agent-chat:message { role, text }       a turn completed
 *   agent-chat:error   { message }
 */
export class AgentChat extends HTMLElement {
  static observedAttributes = ['heading', 'placeholder', 'greeting'];

  #catalog = null;
  #surfaces = new Map();
  #mounts = new Map(); // surfaceId → the element we appended, wherever it lives
  #history = [];
  #busy = false;
  #controller = null;
  #target = null;
  #renderMarkdown = null; // resolved once ./markdown.js has loaded
  #markdownReady = null;

  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).adoptedStyleSheets = [sheet];
  }

  /** Set a catalog object directly, bypassing the `catalog` URL attribute. */
  set catalog(value) {
    this.#catalog = value;
  }
  get catalog() {
    return this.#catalog;
  }

  get endpoint() {
    return this.getAttribute('endpoint') ?? '/api/chat';
  }

  /**
   * Where the agent's rich UI renders. Unset, surfaces appear inline in the
   * transcript. Set to an element (or a selector via `surface-target`), each
   * answer's UI is mounted into your own page instead — a workspace region, a
   * side panel, a dashboard slot.
   */
  set surfaceTarget(element) {
    this.#target = element;
  }
  get surfaceTarget() {
    if (this.#target) return this.#target;
    const selector = this.getAttribute('surface-target');
    if (!selector) return null;
    // Resolved per turn, not cached: the host may render the region lazily.
    const root = this.getRootNode();
    return root.querySelector?.(selector) ?? document.querySelector(selector);
  }

  /** `replace` (default) keeps one answer on screen; `append` stacks them. */
  get surfaceMode() {
    return this.getAttribute('surface-mode') === 'append' ? 'append' : 'replace';
  }

  async connectedCallback() {
    this.#renderShell();

    const href = this.getAttribute('catalog');
    if (!this.#catalog && href) {
      try {
        const mod = await import(new URL(href, document.baseURI).href);
        this.#catalog = mod.default ?? mod.catalog;
      } catch (err) {
        this.#showError(`Could not load catalog "${href}": ${err.message}`);
        return;
      }
    }
    if (!this.#catalog) {
      this.#showError('No catalog. Set a `catalog` attribute or assign `element.catalog`.');
      return;
    }

    const greeting = this.getAttribute('greeting');
    if (greeting) this.#prose(this.#addTurn('agent').bubble, greeting);
  }

  /**
   * Paint agent prose into a bubble as markdown.
   *
   * The renderer (marked + DOMPurify) is imported on first use, so a page whose
   * agent only ever draws a surface never downloads it. Until it lands — and
   * forever, if it fails to load — the text is painted with textContent, which
   * is the pre-markdown behaviour. Prose that renders as literal asterisks is a
   * blemish; prose that fails to appear is a broken chat.
   *
   * Only agent text goes through here. User input stays on textContent: it is
   * echoed straight back into the DOM, and there is no reason to parse markup
   * out of something the user typed.
   */
  #prose(bubble, text) {
    BUBBLE_TEXT.set(bubble, text);

    if (this.#renderMarkdown) {
      bubble.dataset.md = '';
      bubble.innerHTML = this.#renderMarkdown(text);
      return;
    }

    bubble.textContent = text;
    this.#markdownReady ??= import('./markdown.js')
      .then(({ renderMarkdown }) => { this.#renderMarkdown = renderMarkdown; })
      .catch(() => {}); // Stay on plain text. A missing formatter is not an error worth showing.
    this.#markdownReady.then(() => {
      if (this.#renderMarkdown && bubble.isConnected) this.#prose(bubble, BUBBLE_TEXT.get(bubble));
    });
  }

  attributeChangedCallback(name, _old, value) {
    if (!this.shadowRoot?.firstChild) return;
    if (name === 'heading') this.shadowRoot.querySelector('.ac-heading-text').textContent = value;
    if (name === 'placeholder') this.shadowRoot.querySelector('textarea').placeholder = value;
  }

  disconnectedCallback() {
    this.#controller?.abort();
  }

  #renderShell() {
    const root = this.shadowRoot;
    root.innerHTML = `
      <header>
        <span class="ac-dot"></span>
        <span class="ac-heading-text">${this.getAttribute('heading') ?? 'Assistant'}</span>
        <span class="ac-sub">${this.getAttribute('subheading') ?? ''}</span>
      </header>
      <div class="ac-log" role="log" aria-live="polite"></div>
      <form>
        <textarea rows="1" placeholder="${this.getAttribute('placeholder') ?? 'Ask about your team configuration…'}"
                  aria-label="Message"></textarea>
        <button class="ac-send" type="submit">Send</button>
      </form>`;

    const form = root.querySelector('form');
    const input = root.querySelector('textarea');

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.send(input.value);
      input.value = '';
      input.style.height = 'auto';
    });

    input.addEventListener('input', () => {
      input.style.height = 'auto';
      input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
    });

    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        form.requestSubmit();
      }
    });
  }

  /** Send a message. Also the entry point for programmatic / action-driven turns. */
  async send(text) {
    const message = String(text ?? '').trim();
    if (!message || this.#busy || !this.#catalog) return;

    this.#addTurn('user').bubble.textContent = message;
    this.#history.push({ role: 'user', content: message });
    this.#setBusy(true);
    this.dispatchEvent(
      new CustomEvent('agent-chat:message', { detail: { role: 'user', text: message }, bubbles: true, composed: true }),
    );

    const turn = this.#addTurn('agent');
    const thinking = document.createElement('div');
    thinking.className = 'ac-thinking';
    thinking.innerHTML = '<i></i><i></i><i></i>';
    turn.el.append(thinking);

    // "Thinking… 3s". The label shimmers, the clock ticks. A number that keeps
    // moving is the difference between "slow" and "stuck".
    const status = document.createElement('div');
    status.className = 'ac-status';
    const statusLabel = document.createElement('span');
    statusLabel.className = 'ac-status-label';
    const statusTime = document.createElement('span');
    statusTime.className = 'ac-status-time';
    status.append(statusLabel, statusTime);

    const startedAt = Date.now();
    const paint = () => {
      const seconds = Math.floor((Date.now() - startedAt) / 1000);
      // Below three seconds a clock is just noise; past it, it is reassurance.
      statusTime.textContent = seconds >= 3 ? `  ${seconds}s` : '';
    };
    const ticker = setInterval(() => {
      if (status.isConnected) paint();
    }, 1000);

    this.#controller = new AbortController();
    let assistantText = '';

    // OpenUI Lang state for this turn. One surface per turn: the answer replaces
    // the last one rather than accumulating beside it.
    let lang = null;
    let langReady = null;
    let pending = '';

    const ctx = {
      createSurface: (id) => {
        const surface = new Surface(this.#catalog, {
          onAction: ({ action, payload }) => this.#onAction(action, payload),
        });
        this.#surfaces.set(id, surface);
        this.#mountSurface(id, surface, turn);
        return surface;
      },
      getSurface: (id) => this.#surfaces.get(id),
      deleteSurface: (id) => {
        this.#unmount(id);
        this.#surfaces.delete(id);
      },
      appendText: (delta) => {
        assistantText += delta;
        this.#prose(turn.bubble, assistantText);
        this.#scroll();
      },

      // OpenUI Lang mode: the model's answer *is* the UI, so it streams as
      // language rather than as protocol messages. The parser is imported on
      // first use — pages that never see a `uiDelta` never pay for it.
      appendUI: (delta) => {
        pending += delta;
        langReady ??= import('./openui-render.js')
          .then(({ LangSurface }) => {
            lang = new LangSurface(this.#catalog, {
              onAction: ({ action, payload }) => this.#onAction(action, payload),
              // Greetings and refusals arrive as a reply with an empty body.
              // They belong in the chat; the host's page is left alone.
              onReply: (text) => {
                assistantText = text;
                this.#prose(turn.bubble, text);
                this.#scroll();
              },
              // Mounted on the first component, not on the first character, so
              // an empty-bodied answer never blanks the host's page.
              onPaint: () => this.#mountSurface(LANG_SURFACE, lang, turn),
            });
          })
          .catch((err) => this.#showError(`Could not load the UI renderer: ${err.message}`, turn.el));

        langReady.then(() => {
          if (!lang || !pending) return;
          lang.push(pending);
          pending = '';
        });
      },
      endUI: () => {
        langReady?.then(() => lang?.end());
      },
      // Through #prose, not straight to textContent: it also clears the source
      // this bubble would otherwise be repainted from when the formatter lands.
      resetText: () => {
        assistantText = '';
        this.#prose(turn.bubble, '');
      },
      // While the agent thinks, queries, or composes, say which. A silent pause
      // reads as a hang — and composing a large surface genuinely takes ten
      // seconds, during which there is nothing to show but the fact of it.
      setStatus: (text) => {
        if (!text) {
          clearInterval(ticker);
          status.remove();
          return;
        }
        statusLabel.textContent = `${text}…`;
        paint();
        if (!status.isConnected) turn.el.append(status);
        this.#scroll();
      },
      showError: (m) => this.#showError(m, turn.el),
    };

    try {
      const response = await fetch(this.endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
        body: JSON.stringify({ messages: this.#history, catalogId: this.#catalog.id }),
        signal: this.#controller.signal,
      });

      for await (const msg of readEventStream(response, this.#controller.signal)) {
        thinking.remove();
        applyMessage(msg, ctx);
        this.#scroll();
      }
    } catch (err) {
      if (err.name !== 'AbortError') this.#showError(err.message, turn.el);
    } finally {
      clearInterval(ticker);
      thinking.remove();
      status.remove();
      this.#setBusy(false);
      this.#controller = null;
    }

    if (assistantText) this.#history.push({ role: 'assistant', content: assistantText });
    this.dispatchEvent(
      new CustomEvent('agent-chat:message', {
        detail: { role: 'assistant', text: assistantText },
        bubbles: true, composed: true,
      }),
    );
  }

  /** Stop an in-flight turn. */
  abort() {
    this.#controller?.abort();
  }

  /** Clear the transcript, the history, and anything drawn into the host page. */
  reset() {
    this.abort();
    this.#history = [];
    this.#surfaces.clear();
    for (const id of [...this.#mounts.keys()]) this.#unmount(id);

    const target = this.surfaceTarget;
    if (target) delete target.dataset.acHasSurface;
    this.shadowRoot.querySelector('.ac-log').replaceChildren();
  }

  /**
   * Put a surface where it belongs.
   *
   * Inline: straight into the transcript, as part of the answer.
   *
   * Into the host page: wrapped in an `.ac-scope` div that carries the design
   * tokens, since a light-DOM surface cannot inherit them from `:host`. The
   * transcript keeps a small chip pointing at it — an answer whose prose says
   * "here is the drift" while the panel shows nothing is a broken answer.
   */
  #mountSurface(id, surface, turn) {
    const target = this.surfaceTarget;

    if (!target) {
      turn.el.append(surface.root);
      this.#mounts.set(id, surface.root);
      return;
    }

    adoptSurfaceStyles();

    const scope = document.createElement('div');
    scope.className = 'ac-scope';
    scope.dataset.surfaceId = id;
    const theme = this.getAttribute('theme');
    if (theme) scope.dataset.theme = theme;
    scope.append(surface.root);

    if (this.surfaceMode === 'replace') {
      // Drop only what we put there. The host's own empty-state markup is
      // hidden by CSS on the target, not destroyed, so it can come back.
      for (const id of [...this.#mounts.keys()]) this.#unmount(id);
      target.dataset.acHasSurface = 'true';
    }
    target.append(scope);
    this.#mounts.set(id, scope);

    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'ac-elsewhere';
    chip.textContent = 'Rendered in the page';
    chip.addEventListener('click', () => scope.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
    turn.el.append(chip);

    this.dispatchEvent(
      new CustomEvent('agent-chat:surface', {
        detail: { surfaceId: id, target, element: scope },
        bubbles: true, composed: true,
      }),
    );
  }

  /**
   * Remove a mounted surface. The catalog gets a chance to clean up first —
   * a charting library holds a reference to every instance it creates, so
   * detaching the DOM would leak the canvas and its resize observer.
   */
  #unmount(id) {
    const mount = this.#mounts.get(id);
    if (!mount) return;
    try {
      this.#catalog?.dispose?.(mount);
    } catch (err) {
      console.warn('agent-chat: catalog dispose() threw', err);
    }
    mount.remove();
    this.#mounts.delete(id);
  }

  #onAction(action, payload) {
    const event = new CustomEvent('agent-chat:action', {
      detail: { action, payload },
      bubbles: true, composed: true,
      cancelable: true,
    });
    // A host that calls preventDefault() handles the action itself; otherwise
    // it round-trips to the agent as a user turn, which is what makes catalog
    // buttons work with no wiring.
    if (this.dispatchEvent(event)) {
      this.send(payload?.prompt ?? `[action] ${action}`);
    }
  }

  #addTurn(role) {
    const el = document.createElement('div');
    el.className = 'ac-turn';
    el.dataset.role = role;

    const bubble = document.createElement('div');
    bubble.className = 'ac-bubble';
    el.append(bubble);

    this.shadowRoot.querySelector('.ac-log').append(el);
    this.#scroll();
    return { el, bubble };
  }

  #showError(message, parent) {
    const el = document.createElement('div');
    el.className = 'ac-error';
    el.textContent = message;
    (parent ?? this.shadowRoot.querySelector('.ac-log')).append(el);
    this.#scroll();
    this.dispatchEvent(new CustomEvent('agent-chat:error', { detail: { message }, bubbles: true, composed: true }));
  }

  #setBusy(busy) {
    this.#busy = busy;
    const button = this.shadowRoot.querySelector('.ac-send');
    if (button) {
      button.disabled = busy;
      button.textContent = busy ? '…' : 'Send';
    }
  }

  #scroll() {
    const log = this.shadowRoot.querySelector('.ac-log');
    log.scrollTop = log.scrollHeight;
  }
}

if (!customElements.get('agent-chat')) customElements.define('agent-chat', AgentChat);
