// Shared helpers for the chart and grid renderers.

export const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = String(text);
  return node;
};

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Create an SVG node. Attributes only — never innerHTML, never model markup. */
export const svg = (tag, attrs = {}) => {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v != null) node.setAttribute(k, String(v));
  }
  return node;
};

/** 1,284 · 12.9K · 4.2M — for stat values and tooltips, not axis ticks. */
export function compact(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value ?? '');
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${trim(n / 1e9)}B`;
  if (abs >= 1e6) return `${trim(n / 1e6)}M`;
  if (abs >= 1e4) return `${trim(n / 1e3)}K`;
  return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
}
const trim = (n) => Number(n.toFixed(1)).toString();

/**
 * One formatter for a whole tick set. Formatting each tick independently gives
 * an axis reading 0 / 5,000 / 10K / 15K — three notations on one scale. The
 * largest tick decides the unit for all of them.
 */
export function tickFormatter(ticks) {
  const max = Math.max(...ticks.map((t) => Math.abs(t)));
  const [divisor, suffix] = max >= 1e9 ? [1e9, 'B'] : max >= 1e6 ? [1e6, 'M'] : max >= 1e4 ? [1e3, 'K'] : [1, ''];
  return (t) => {
    const scaled = t / divisor;
    const text = Number(scaled.toFixed(divisor === 1 ? 2 : 1)).toLocaleString();
    return t === 0 ? '0' : `${text}${suffix}`;
  };
}

/** Round axis ticks to clean numbers — 0 / 1,000 / 2,000 — never 0 / 917 / 1834. */
export function niceTicks(min, max, count = 4) {
  if (!(max > min)) return [min || 0, (min || 0) + 1];
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].find((m) => raw <= m * mag) * mag;
  const start = Math.floor(min / step) * step;
  const end = Math.ceil(max / step) * step;

  const ticks = [];
  for (let v = start; v <= end + step / 2; v += step) ticks.push(Number(v.toFixed(10)));
  return ticks;
}

/** Categorical slots, in fixed order. Never cycled: a 7th series folds to muted. */
export const SERIES = ['--ac-s1', '--ac-s2', '--ac-s3', '--ac-s4', '--ac-s5', '--ac-s6'];
export const seriesColor = (i) => (i < SERIES.length ? `var(${SERIES[i]})` : 'var(--ac-muted)');

/**
 * The table-view twin every chart carries. The palette validator flagged two
 * light-mode hues below 3:1 contrast, which makes this mandatory rather than
 * nice-to-have: no value may be reachable only by colour or only by hover.
 */
export function tableView(columns, rows) {
  const wrap = el('div', 'tableview');
  const scroll = el('div', 'ac-table-scroll');
  const table = el('table', 'ac-table');

  const thead = el('thead');
  const hr = el('tr');
  for (const [i, c] of columns.entries()) {
    const th = el('th', null, c);
    if (i > 0) th.dataset.align = 'right';
    hr.append(th);
  }
  thead.append(hr);

  const tbody = el('tbody');
  for (const row of rows) {
    const tr = el('tr');
    for (const [i, cell] of row.entries()) {
      const td = el('td', null, cell);
      if (i > 0) td.dataset.align = 'right';
      tr.append(td);
    }
    tbody.append(tr);
  }

  table.append(thead, tbody);
  scroll.append(table);
  wrap.append(scroll);
  return wrap;
}

/** Chart header with an optional title and the table-view toggle. */
export function chartHead(root, title, subtitle) {
  const head = el('div', 'head');
  if (title) head.append(el('h4', null, title));
  if (subtitle) head.append(el('span', 'sub', subtitle));
  head.append(el('span', 'spacer'));

  const toggle = el('button', 'toggle', 'Table view');
  toggle.type = 'button';
  toggle.setAttribute('aria-pressed', 'false');
  toggle.addEventListener('click', () => {
    const table = root.dataset.view === 'table';
    if (table) delete root.dataset.view;
    else root.dataset.view = 'table';
    toggle.textContent = table ? 'Table view' : 'Chart view';
    toggle.setAttribute('aria-pressed', String(!table));
  });
  head.append(toggle);
  return head;
}
