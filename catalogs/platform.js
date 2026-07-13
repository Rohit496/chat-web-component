import { defineCatalog, renderersOf } from '../src/catalog.js';
import base, { el } from './base.js';
import platformSpec from './platform.spec.js';

export const platform = defineCatalog(platformSpec, {
  ...renderersOf(base),

  ServiceGrid: (p) => {
    const grid = el('div', 'ac-row');

    for (const service of p.services ?? []) {
      const tile = el('div', 'ac-card');
      tile.style.flex = '1 1 200px';

      const header = el('div');
      header.style.cssText = 'display:flex;align-items:center;gap:8px;justify-content:space-between';
      header.append(el('div', 'ac-card-title', service.name ?? 'unnamed'));

      const badge = el('span', 'ac-badge', service.health ?? 'unknown');
      badge.dataset.tone = ['ok', 'warn', 'danger'].includes(service.health) ? service.health : 'neutral';
      header.append(badge);

      const meta = el('dl', 'ac-kv compact');
      for (const [key, value] of [
        ['version', service.version],
        ['replicas', service.replicas],
        ['env', service.environment],
      ]) {
        if (value == null || value === '') continue;
        meta.append(el('dt', null, key), el('dd', null, value));
      }

      tile.append(header, meta);
      grid.append(tile);
    }
    return grid;
  },

  ConfigDiff: (p) => {
    const scroll = el('div', 'ac-table-scroll');
    const table = el('table', 'ac-table');

    const thead = el('thead');
    const headerRow = el('tr');
    for (const label of ['setting', p.left ?? 'left', p.right ?? 'right', '']) {
      headerRow.append(el('th', null, label));
    }
    thead.append(headerRow);

    const tbody = el('tbody');
    for (const entry of p.entries ?? []) {
      const tr = el('tr');
      tr.append(
        el('td', null, entry.key ?? ''),
        el('td', null, entry.left ?? '—'),
        el('td', null, entry.right ?? '—'),
      );

      const cell = el('td');
      if (entry.severity && entry.severity !== 'info') {
        const badge = el('span', 'ac-badge', entry.severity);
        badge.dataset.tone = entry.severity;
        cell.append(badge);
      }
      tr.append(cell);
      tbody.append(tr);
    }

    table.append(thead, tbody);
    scroll.append(table);
    return scroll;
  },
});

// Inherit the base catalog's chart cleanup: a team catalog that adds components
// still renders base charts, and those instances still need disposing.
platform.dispose = base.dispose;

export default platform;
