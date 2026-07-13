import { TabulatorFull as Tabulator } from 'tabulator';
import { el } from './format.js';

/**
 * An interactive table, backed by Tabulator (MIT).
 *
 * Sorting, searching, filtering and pagination all run **in the browser,
 * against the rows the agent already sent**. That is the whole point: re-asking
 * the model to sort a table would cost a round trip and a few thousand tokens
 * to do what a comparator does in a microsecond — and would leave it free to
 * invent a row on the way back.
 *
 * Tabulator buys what the hand-rolled version was missing: virtual DOM rows
 * (100k rows scroll), column resizing, and CSV/JSON download.
 */

const STYLED = new WeakSet();

/** Run once the node is actually in a document — a surface is built detached. */
function whenConnected(node, callback) {
  if (node.isConnected) return callback();
  const observer = new ResizeObserver(() => {
    if (!node.isConnected) return;
    observer.disconnect();
    callback();
  });
  observer.observe(node);
}

/**
 * Tabulator's stylesheet must live in the same root as the table. A surface may
 * render in the host document (`surface-target`) or inside the chat's shadow
 * root, so resolve the root per grid and adopt once into each.
 *
 * This has to wait for attachment: `getRootNode()` on a detached subtree
 * returns its topmost plain element, which has no `adoptedStyleSheets` at all.
 */
function ensureStyles(node) {
  whenConnected(node, async () => {
    const root = node.getRootNode();
    if (!('adoptedStyleSheets' in root) || STYLED.has(root)) return;
    STYLED.add(root);

    const href = globalThis.AGENT_CHAT_VENDOR?.tabulatorCss ?? '/vendor/tabulator.css';
    try {
      const css = await fetch(href).then((r) => r.text());
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css + THEME);
      root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
    } catch (err) {
      console.warn(`agent-chat: could not load Tabulator CSS from ${href}. The grid will be unstyled.`, err);
      STYLED.delete(root);
    }
  });
}

/** Bend Tabulator onto our tokens rather than shipping a second design system. */
const THEME = `
.tabulator {
  background: transparent; border: 1px solid var(--ac-border); border-radius: 8px;
  font-family: var(--ac-font); font-size: 13px; color: var(--ac-fg);
}
.tabulator .tabulator-header { background: var(--ac-surface); border-bottom: 1px solid var(--ac-border); color: var(--ac-fg); }
.tabulator .tabulator-header .tabulator-col { background: transparent; border-right: none; }
.tabulator .tabulator-header .tabulator-col-title { font-size: 12px; font-weight: 600; color: var(--ac-muted); }
.tabulator .tabulator-row { background: transparent; border-bottom: 1px solid var(--ac-border); }
.tabulator .tabulator-row.tabulator-row-even { background: transparent; }
.tabulator .tabulator-row:hover { background: var(--ac-surface); }
.tabulator .tabulator-row .tabulator-cell { border-right: none; font-family: var(--ac-mono); font-size: 12.5px; padding: 9px 12px; }
.tabulator .tabulator-row .tabulator-cell[tabulator-field][data-numeric] { text-align: right; font-variant-numeric: tabular-nums; }
.tabulator .tabulator-footer { background: var(--ac-surface); border-top: 1px solid var(--ac-border); color: var(--ac-muted); }
.tabulator .tabulator-footer .tabulator-page { background: var(--ac-bg); border: 1px solid var(--ac-border); border-radius: 7px; color: var(--ac-fg); }
.tabulator .tabulator-footer .tabulator-page.active { background: var(--ac-accent); color: var(--ac-accent-fg); border-color: transparent; }
.tabulator .tabulator-footer .tabulator-page:disabled { opacity: .4; }
.tabulator-placeholder { color: var(--ac-muted); font-family: var(--ac-font); }
`;

export function DataGrid(props, ctx) {
  const columns = (props.columns ?? []).filter((c) => c?.key);
  const rows = Array.isArray(props.rows) ? props.rows : [];

  const root = el('div', 'ac-grid-root');
  if (!columns.length) {
    root.append(el('p', 'ac-text muted', 'This grid has no columns.'));
    return root;
  }

  // The model reliably picks a sensible pageSize for small sets — often the row
  // count itself, which is a fine call for 14 rows. It is not trusted with the
  // upper bound: a pageSize of 5,000 would paint 5,000 rows in one frame.
  const pageSize = Math.min(50, Math.max(1, Number(props.pageSize) || 10));

  const controls = el('div', 'ac-grid-controls');
  const host = el('div');
  const count = el('span', 'count');
  count.setAttribute('role', 'status'); // Announces the new total after a filter.

  root.append(controls, host);

  const searchable = columns.filter((c) => c.searchable !== false).map((c) => c.key);
  let query = '';
  const facets = new Map();

  /** One predicate for search + every dropdown; Tabulator re-runs it locally. */
  const matches = (data) => {
    for (const [key, value] of facets) {
      if (String(data[key] ?? '') !== value) return false;
    }
    if (!query) return true;
    return searchable.some((k) => String(data[k] ?? '').toLowerCase().includes(query));
  };

  const table = new Tabulator(host, {
    data: rows,
    reactiveData: false, // `rows` belongs to the agent's data model, not to us.
    layout: 'fitColumns',
    height: rows.length > 25 ? '460px' : undefined, // Virtual scroll only when it earns its keep.
    pagination: rows.length > pageSize,
    paginationSize: pageSize,
    paginationCounter: 'rows',
    placeholder: 'No rows match those filters.',
    movableColumns: true,
    initialSort: props.sortBy ? [{ column: props.sortBy, dir: props.sortDir === 'asc' ? 'asc' : 'desc' }] : undefined,
    columns: columns.map((c) => ({
      title: c.label ?? c.key,
      field: c.key,
      sorter: c.type === 'number' ? 'number' : 'string',
      headerSort: c.sortable !== false,
      hozAlign: c.align ?? (c.type === 'number' ? 'right' : 'left'),
      headerHozAlign: c.align ?? (c.type === 'number' ? 'right' : 'left'),
      resizable: true,
    })),
  });

  const refresh = () => {
    table.setFilter(matches);
    const shown = table.getDataCount('active');
    count.textContent = shown === rows.length ? `${rows.length} ${rows.length === 1 ? 'row' : 'rows'}` : `${shown} of ${rows.length} rows`;
  };

  table.on('tableBuilt', () => {
    refresh();
    if (props.rowAction) {
      host.style.cursor = 'pointer';
      table.on('rowClick', (_e, row) => ctx.dispatch(props.rowAction, { row: row.getData() }));
    }
  });

  // ---- controls -----------------------------------------------------------
  if (props.searchable !== false && searchable.length) {
    const search = el('input');
    search.type = 'search';
    search.placeholder = props.searchPlaceholder ?? 'Search…';
    search.setAttribute('aria-label', 'Search rows');

    let timer;
    search.addEventListener('input', () => {
      clearTimeout(timer); // Debounced: a keystroke should not re-filter 8 times.
      timer = setTimeout(() => {
        query = search.value.trim().toLowerCase();
        refresh();
      }, 140);
    });
    controls.append(search);
  }

  for (const filter of props.filters ?? []) {
    const column = columns.find((c) => c.key === filter.key);
    if (!column) continue;

    const values = [...new Set(rows.map((r) => r?.[filter.key]).filter((v) => v != null && v !== ''))].sort();
    if (values.length < 2) continue; // A filter with one option filters nothing.

    const label = filter.label ?? column.label ?? filter.key;
    const select = el('select');
    select.setAttribute('aria-label', `Filter by ${label}`);
    select.append(new Option(`All ${label}`, ''));
    for (const value of values) select.append(new Option(String(value), String(value)));

    select.addEventListener('change', () => {
      if (select.value) facets.set(filter.key, select.value);
      else facets.delete(filter.key);
      refresh();
    });
    controls.append(select);
  }

  controls.append(count);

  if (props.downloadable !== false && rows.length > 3) {
    const download = el('button', 'toggle', 'CSV');
    download.type = 'button';
    download.setAttribute('aria-label', 'Download the filtered rows as CSV');
    download.addEventListener('click', () => table.download('csv', 'data.csv', { bom: true }));
    controls.append(download);
  }

  ensureStyles(host);
  return root;
}
