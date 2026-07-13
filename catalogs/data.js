import { defineCatalog, renderersOf } from '../src/catalog.js';
import base, { el } from './base.js';
import dataSpec from './data.spec.js';

export const data = defineCatalog(dataSpec, {
  ...renderersOf(base),

  PipelineTimeline: (p) => {
    const wrap = el('div', 'ac-col');
    if (p.pipeline) wrap.append(el('div', 'ac-card-title', p.pipeline));

    const toneOf = { success: 'ok', failed: 'danger', running: 'info', skipped: 'neutral' };
    const dotOf = { success: 'ok', failed: 'danger', running: 'accent' };

    for (const run of p.runs ?? []) {
      const row = el('div');
      row.style.cssText =
        'display:flex;align-items:center;gap:12px;padding:9px 12px;' +
        'border:1px solid var(--ac-border);border-radius:8px;font-size:13px';

      const dot = el('span');
      dot.style.cssText = `width:8px;height:8px;border-radius:50%;flex:none;background:var(--ac-${dotOf[run.status] ?? 'muted'})`;

      const when = el('span', null, run.startedAt ?? '');
      when.style.cssText = 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';

      const badge = el('span', 'ac-badge', run.status ?? 'unknown');
      badge.dataset.tone = toneOf[run.status] ?? 'neutral';

      row.append(dot, when, el('span', 'ac-bar-value', run.rows ?? ''), el('span', 'ac-bar-value', run.duration ?? ''), badge);
      wrap.append(row);
    }
    return wrap;
  },

  FreshnessMeter: (p) => {
    const wrap = el('div', 'ac-bars');

    for (const dataset of p.datasets ?? []) {
      const lag = Number(dataset.lagMinutes) || 0;
      const sla = Number(dataset.slaMinutes) || 1;
      const breached = lag > sla;

      const row = el('div', 'ac-bar-row');
      const track = el('div', 'ac-bar-track');
      const fill = el('div', 'ac-bar-fill');
      fill.style.width = `${Math.min(lag / sla, 1) * 100}%`;
      if (breached) fill.style.background = 'var(--ac-danger)';
      track.append(fill);

      const value = el('div', 'ac-bar-value', `${lag}m / ${sla}m`);
      if (breached) value.style.color = 'var(--ac-danger)';

      row.append(el('div', 'ac-bar-label', dataset.name ?? ''), track, value);
      wrap.append(row);
    }
    return wrap;
  },
});

// Inherit the base catalog's chart cleanup: a team catalog that adds components
// still renders base charts, and those instances still need disposing.
data.dispose = base.dispose;

export default data;
