import { defineCatalog } from '../src/catalog.js';
import baseSpec, { TONES } from './base.spec.js';
import { LineChart, BarChart, Donut, StatTile, DynamicChart, disposeChartsIn } from './parts/charts.js';
import { DataGrid } from './parts/datagrid.js';
import { el } from './parts/format.js';

// Every value that reaches the DOM goes through textContent, or through
// setAttribute of a value we chose. The model never supplies markup, and no
// renderer ever touches innerHTML.
export { el };

export const tone = (value) => (TONES.includes(value) ? value : 'neutral');

export const base = defineCatalog(baseSpec, {
  Column: (p, ctx) => {
    const node = el('div', 'ac-col');
    node.style.gap = { sm: '6px', lg: '20px' }[p.gap] ?? '';
    node.append(...ctx.children);
    return node;
  },

  Row: (_p, ctx) => {
    const node = el('div', 'ac-row');
    node.append(...ctx.children);
    return node;
  },

  Card: (p, ctx) => {
    const node = el('div', 'ac-card');
    if (['1', '2', 'full'].includes(p.span)) node.dataset.span = p.span;
    if (p.title) node.append(el('div', 'ac-card-title', p.title));
    if (p.subtitle) node.append(el('div', 'ac-card-sub', p.subtitle));
    node.append(...ctx.children);
    return node;
  },

  Heading: (p) => {
    const level = [2, 3, 4].includes(p.level) ? p.level : 3;
    const node = el(`h${level}`, 'ac-heading', p.text);
    node.style.fontSize = { 2: '18px', 3: '15px', 4: '13.5px' }[level];
    return node;
  },

  Text: (p) => el('p', p.muted ? 'ac-text muted' : 'ac-text', p.text),

  Divider: () => el('hr', 'ac-divider'),

  Badge: (p) => {
    const node = el('span', 'ac-badge', p.label);
    node.dataset.tone = tone(p.tone);
    return node;
  },

  KeyValue: (p) => {
    const node = el('dl', 'ac-kv');
    for (const item of p.items ?? []) {
      node.append(el('dt', null, item?.key ?? ''), el('dd', null, item?.value ?? ''));
    }
    return node;
  },

  // `String({})` is "[object Object]", which tells a reader nothing and hides
  // the fact that a cell was handed the wrong thing. Show the value instead.
  Table: (p) => {
    const cellText = (cell) => {
      if (cell == null) return '';
      if (typeof cell === 'object') return JSON.stringify(cell);
      return cell;
    };

    const scroll = el('div', 'ac-table-scroll');
    const table = el('table', 'ac-table');

    const thead = el('thead');
    const headerRow = el('tr');
    for (const column of p.columns ?? []) headerRow.append(el('th', null, column));
    thead.append(headerRow);

    const tbody = el('tbody');
    for (const row of p.rows ?? []) {
      const tr = el('tr');
      for (const cell of Array.isArray(row) ? row : [row]) tr.append(el('td', null, cellText(cell)));
      tbody.append(tr);
    }

    table.append(thead, tbody);
    scroll.append(table);
    return scroll;
  },

  Alert: (p) => {
    const node = el('div', 'ac-alert');
    const resolved = tone(p.tone);
    node.dataset.tone = resolved === 'neutral' ? 'info' : resolved;

    const content = el('div');
    if (p.title) content.append(el('strong', null, p.title));
    if (p.body) content.append(document.createTextNode(p.body));
    node.append(content);
    return node;
  },

  BarChart,
  LineChart,
  Donut,
  StatTile,
  DynamicChart,
  DataGrid,

  Dashboard: (p, ctx) => {
    const node = el('div', 'ac-dash');
    const columns = Number(p.columns);
    if (columns >= 1 && columns <= 4) {
      node.style.gridTemplateColumns = `repeat(auto-fit, minmax(min(100%, ${Math.floor(1000 / columns)}px), 1fr))`;
    }
    node.append(...ctx.children);
    return node;
  },

  CodeBlock: (p) => {
    const node = el('pre', 'ac-code', p.code);
    if (p.language) node.dataset.language = p.language;
    return node;
  },

  Button: (p, ctx) => {
    const node = el('button', 'ac-action', p.label ?? 'Continue');
    node.type = 'button';
    if (p.variant === 'primary') node.dataset.variant = 'primary';
    node.addEventListener('click', () =>
      ctx.dispatch(p.action ?? 'follow_up', { prompt: p.prompt, label: p.label }),
    );
    return node;
  },
});

// ECharts keeps a reference to every instance it creates, so detaching the DOM
// is not enough to free one. The element calls this before it removes a surface.
base.dispose = disposeChartsIn;

export default base;
