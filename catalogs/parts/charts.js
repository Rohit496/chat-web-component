import * as echarts from 'echarts';
import { el, svg, compact, tableView, chartHead } from './format.js';
import { safeOption } from './echarts-safe.js';

/**
 * Charts, backed by Apache ECharts (Apache-2.0).
 *
 * The model never sees an ECharts option object. It emits the typed props the
 * catalog declares, and this file maps them to an option. That boundary is not
 * decoration: an ECharts option accepts `formatter` functions, so handing the
 * model authorship of one would hand it script execution in the page — the very
 * thing the component catalog exists to prevent. Typed props in, option out.
 *
 * The dataviz rules (validated palette, one y-axis, no value-ramp on nominal
 * categories, hairline solid gridlines, 2px marks, legend for ≥2 series, a
 * table-view twin) are encoded here rather than left to the caller.
 */

const CHARTS = new WeakMap();

/** ECharts holds a reference to every instance it creates; detaching the DOM is not enough. */
export function disposeChartsIn(root) {
  if (!root?.querySelectorAll) return;
  for (const node of [root, ...root.querySelectorAll('[data-ac-chart]')]) {
    const entry = CHARTS.get(node);
    if (!entry) continue;
    entry.observer.disconnect();
    entry.chart.dispose();
    CHARTS.delete(node);
  }
}

/** Read the design tokens off the element, so a chart matches its surface and theme. */
function tokens(node) {
  const style = getComputedStyle(node);
  const v = (name, fallback) => style.getPropertyValue(name).trim() || fallback;
  return {
    series: [1, 2, 3, 4, 5, 6].map((i) => v(`--ac-s${i}`, '#2a78d6')),
    fg: v('--ac-fg', '#1a1a1a'),
    muted: v('--ac-muted', '#6b7280'),
    grid: v('--ac-grid', '#e1e0d9'),
    axis: v('--ac-axis', '#c3c2b7'),
    surface: v('--ac-surface', '#f9fafb'),
    bg: v('--ac-bg', '#ffffff'),
    border: v('--ac-border', '#e5e7eb'),
    font: v('--ac-font', 'system-ui, sans-serif'),
    // Resolved to real colours: ECharts paints to a canvas and cannot see a
    // CSS custom property.
    danger: v('--ac-danger', '#dc2626'),
    warn: v('--ac-warn', '#d97706'),
  };
}

/**
 * ECharts measures the DOM at init, and a surface is built detached and
 * appended afterwards. So wait for a real size before initialising, and keep
 * the observer to resize on layout changes.
 */
function mount(node, buildOption) {
  const observer = new ResizeObserver(() => {
    if (!node.isConnected || !node.clientWidth) return;

    const existing = CHARTS.get(node);
    if (existing) {
      existing.chart.resize();
      return;
    }
    // A builder may decline (DynamicChart, when the model's option does not
    // survive the sanitizer). It has drawn its own error in our place; stop
    // watching rather than initialise a chart over the top of it.
    const option = buildOption(tokens(node));
    if (!option) {
      observer.disconnect();
      return;
    }
    const chart = echarts.init(node, null, { renderer: 'canvas' });
    chart.setOption(option);
    CHARTS.set(node, { chart, observer });
  });
  observer.observe(node);
  node.dataset.acChart = 'true';
}

const baseOption = (t) => ({
  color: t.series,
  textStyle: { fontFamily: t.font, color: t.muted, fontSize: 11 },
  animationDuration: 220,
  grid: { left: 8, right: 24, top: 12, bottom: 4, containLabel: true },
  tooltip: {
    backgroundColor: t.bg,
    borderColor: t.border,
    borderWidth: 1,
    padding: [8, 10],
    textStyle: { color: t.fg, fontSize: 12 },
    extraCssText: 'box-shadow: 0 4px 16px rgba(0,0,0,.12); border-radius: 8px;',
  },
});

// Gridlines and axes: one shade off the surface, hairline, solid. Never dashed.
const axisCommon = (t) => ({
  axisLine: { lineStyle: { color: t.axis, width: 1 } },
  axisTick: { show: false },
  splitLine: { lineStyle: { color: t.grid, width: 1, type: 'solid' } },
  axisLabel: { color: t.muted, fontSize: 10.5 },
});

export function LineChart(p) {
  const root = el('div', 'ac-chart');
  const xLabels = p.xLabels ?? [];
  const series = (p.series ?? []).filter((s) => Array.isArray(s?.points) && s.points.length).slice(0, 6);

  root.append(chartHead(root, p.title, p.subtitle));
  if (!series.length) {
    root.append(el('p', 'ac-text muted', 'No data to plot.'));
    return root;
  }

  const plot = el('div', 'plot');
  plot.style.height = '260px';
  plot.setAttribute('role', 'img');
  plot.setAttribute('aria-label', `${p.title ?? 'Line chart'}: ${series.length} series. Use the table view for the values.`);
  root.append(plot);

  mount(plot, (t) => ({
    ...baseOption(t),
    // A legend is always present for ≥2 series; a single series is named by the
    // title, so a one-swatch box would just restate it.
    legend: series.length > 1 ? { data: series.map((s) => s.name), bottom: 0, icon: 'roundRect', itemWidth: 10, itemHeight: 10, textStyle: { color: t.muted } } : undefined,
    grid: { left: 8, right: 46, top: 12, bottom: series.length > 1 ? 30 : 4, containLabel: true },
    tooltip: { ...baseOption(t).tooltip, trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: t.axis, width: 1 } } },
    xAxis: { type: 'category', boundaryGap: false, data: xLabels, ...axisCommon(t), splitLine: { show: false } },
    yAxis: { type: 'value', ...axisCommon(t), axisLine: { show: false } },
    series: series.map((s, i) => ({
      name: s.name,
      type: 'line',
      data: s.points,
      smooth: false,
      symbol: 'circle',
      symbolSize: 8, // ≥8px markers, with a 2px surface ring so they stay legible.
      showSymbol: false,
      lineStyle: { width: 2, cap: 'round', join: 'round' },
      itemStyle: { borderColor: t.surface, borderWidth: 2 },
      areaStyle: p.area && series.length === 1 ? { opacity: 0.1 } : undefined,
      // Direct end-labels, but only when they fit: hideOverlap drops the ones
      // that would collide rather than stacking them into noise.
      // '{c}' is a declarative template, not a callback: the value, not the
      // series name (which the legend already carries).
      endLabel: series.length <= 4 ? { show: true, color: t.fg, fontWeight: 600, fontSize: 11, formatter: '{c}' } : undefined,
      labelLayout: { hideOverlap: true },
      emphasis: { focus: 'series' },
    })),
  }));

  root.append(
    tableView(
      ['Point', ...series.map((s) => s.name ?? 'value')],
      xLabels.map((label, i) => [label, ...series.map((s) => compact(s.points[i]))]),
    ),
  );
  return root;
}

/**
 * Rows arriving straight from a tool carry the source's field names, not ours.
 * Naming the two fields is the cheap way across: it costs the model a word,
 * where reshaping every row costs it a line each and pins the row count to
 * whatever it happened to see.
 */
function project(rows, labelField, valueField) {
  if (!labelField && !valueField) return rows;
  return rows.map((row) => ({
    ...row,
    label: labelField ? row?.[labelField] : row?.label,
    value: valueField ? row?.[valueField] : row?.value,
  }));
}

/** Horizontal bars. One series, one colour — never a value-ramp on categories. */
export function BarChart(p) {
  const given = project(p.items ?? [], p.labelField, p.valueField);
  const items = given.filter((i) => Number.isFinite(Number(i?.value)));
  const root = el('div', 'ac-chart');
  root.append(chartHead(root, p.title, p.subtitle));

  if (!items.length) {
    // Items that arrived but carry no numeric `value` mean the agent pointed a
    // $ref at an array of the wrong shape. Say so — a silently empty chart
    // reads as "no data", which is a different and much worse claim.
    root.append(
      given.length
        ? el('div', 'ac-render-error', `${given.length} items, none with a numeric "value" — the data has the wrong shape for a bar chart.`)
        : el('p', 'ac-text muted', 'Nothing to compare.'),
    );
    return root;
  }

  const plot = el('div', 'plot');
  plot.style.height = `${Math.max(120, items.length * 34 + 30)}px`;
  plot.setAttribute('role', 'img');
  plot.setAttribute('aria-label', `${p.title ?? 'Bar chart'} comparing ${items.length} values.`);
  root.append(plot);

  mount(plot, (t) => ({
    ...baseOption(t),
    grid: { left: 8, right: 56, top: 6, bottom: 6, containLabel: true },
    tooltip: { ...baseOption(t).tooltip, trigger: 'item' },
    xAxis: { type: 'value', ...axisCommon(t), axisLine: { show: false }, axisLabel: { show: false }, splitLine: { show: false } },
    yAxis: { type: 'category', data: items.map((i) => i.label ?? ''), ...axisCommon(t), splitLine: { show: false }, inverse: true },
    series: [
      {
        type: 'bar',
        data: items.map((item) => ({
          value: Number(item.value),
          // Status tone is reserved for state, never for "series 4".
          itemStyle: {
            color: item.tone === 'danger' ? t.danger : item.tone === 'warn' ? t.warn : t.series[0],
            borderRadius: [0, 4, 4, 0], // 4px rounded data-end, square at the baseline.
          },
        })),
        barMaxWidth: 24,
        label: { show: true, position: 'right', color: t.muted, fontSize: 11 },
      },
    ],
  }));

  root.append(tableView(['Item', 'Value'], items.map((i) => [i.label ?? '', i.display ?? compact(i.value)])));
  return root;
}

/** Part-to-whole at a glance. ≤6 segments; close values belong in a BarChart. */
export function Donut(p) {
  const segments = project(p.segments ?? [], p.labelField, p.valueField)
    .filter((s) => Number(s?.value) > 0)
    .slice(0, 6);
  const root = el('div', 'ac-chart');
  root.append(chartHead(root, p.title, p.subtitle));

  const total = segments.reduce((sum, s) => sum + Number(s.value), 0);
  if (!total) {
    root.append(el('p', 'ac-text muted', 'Nothing to break down.'));
    return root;
  }

  const plot = el('div', 'plot');
  plot.style.height = '220px';
  plot.setAttribute('role', 'img');
  plot.setAttribute('aria-label', `${p.title ?? 'Breakdown'} of ${compact(total)} across ${segments.length} segments.`);
  root.append(plot);

  mount(plot, (t) => ({
    ...baseOption(t),
    tooltip: { ...baseOption(t).tooltip, trigger: 'item' },
    legend: { orient: 'vertical', right: 0, top: 'middle', icon: 'roundRect', itemWidth: 10, itemHeight: 10, textStyle: { color: t.muted, fontSize: 12 } },
    series: [
      {
        type: 'pie',
        radius: ['58%', '82%'],
        center: ['32%', '50%'],
        avoidLabelOverlap: true,
        // 2px gap in the surface colour separates touching arcs. Not a border.
        itemStyle: { borderColor: t.surface, borderWidth: 2 },
        label: { show: true, position: 'center', formatter: () => `${compact(total)}\n${p.caption ?? 'total'}`, color: t.fg, fontSize: 18, fontWeight: 650, lineHeight: 20 },
        emphasis: { label: { show: true }, scale: false },
        labelLine: { show: false },
        data: segments.map((s) => ({ name: s.label, value: Number(s.value) })),
      },
    ],
  }));

  root.append(
    tableView(['Segment', 'Value', 'Share'], segments.map((s) => [s.label ?? '', compact(s.value), `${Math.round((s.value / total) * 100)}%`])),
  );
  return root;
}

/**
 * The escape hatch: any ECharts type the named components do not cover —
 * scatter, heatmap, radar, gauge, sankey, boxplot, candlestick, treemap.
 *
 * The model writes a real ECharts option here, so this is the one component
 * whose props are not a closed shape. That is exactly why the option goes
 * through safeOption() before it is drawn — see echarts-safe.js for what it
 * takes away and why. What comes back is still an option the model composed;
 * only the DOM and network reach have been removed from it.
 *
 * This is a fallback, not a default. A line over time is a LineChart: the named
 * components carry the dataviz rules (one y-axis, table view, legend at ≥2
 * series) that a hand-written option will get wrong.
 */
export function DynamicChart(p) {
  const root = el('div', 'ac-chart');
  root.append(chartHead(root, p.title, p.subtitle));

  const plot = el('div', 'plot');
  plot.style.height = `${Math.min(520, Math.max(160, Number(p.height) || 280))}px`;
  plot.setAttribute('role', 'img');
  plot.setAttribute('aria-label', p.title ?? 'Chart');
  root.append(plot);

  mount(plot, (t) => {
    const result = safeOption(p.option, t);
    if (result.error) {
      // In the chart's place, not the console: a surface that silently drops a
      // chart reads as "there was nothing to show", which is a lie.
      plot.replaceWith(el('div', 'ac-render-error', result.error));
      return null;
    }
    return result.option;
  });

  const rows = tabulate(p.option?.series);
  if (rows) root.append(tableView(rows.head, rows.body));
  return root;
}

/**
 * A table twin for an option we did not design. Only attempted for the shapes
 * where a row is unambiguous — a flat list of numbers, [x, y] pairs, or
 * {name, value} objects. A heatmap or a sankey has no honest two-column
 * reading, and inventing one is worse than leaving it out.
 */
function tabulate(series) {
  const list = [].concat(series ?? []).filter((s) => Array.isArray(s?.data) && s.data.length);
  if (!list.length || list.length > 4) return null;

  const cell = (d) => {
    if (Array.isArray(d)) return d.length === 2 ? d : null;
    if (d && typeof d === 'object') return d.name != null && d.value != null ? [d.name, d.value] : null;
    return Number.isFinite(Number(d)) ? d : null;
  };

  const columns = [];
  for (const s of list) {
    const cells = s.data.map(cell);
    if (cells.some((c) => c === null)) return null; // not a shape we can read
    columns.push({ name: s.name ?? 'value', cells });
  }

  const paired = Array.isArray(columns[0].cells[0]);
  if (paired) {
    if (columns.length > 1) return null; // one pair-series, or the rows do not line up
    return {
      head: ['Label', columns[0].name],
      body: columns[0].cells.map(([label, value]) => [String(label), compact(value)]),
    };
  }
  return {
    head: ['#', ...columns.map((c) => c.name)],
    body: columns[0].cells.map((_, i) => [String(i + 1), ...columns.map((c) => compact(c.cells[i]))]),
  };
}

/**
 * Stat tile: label · value · optional delta · optional 12-point sparkline.
 *
 * The sparkline stays hand-drawn SVG on purpose. It is a mark, not a chart —
 * no axes, no legend, no tooltip — and spinning up an ECharts canvas per tile
 * to draw eleven line segments would cost more than it returns.
 */
export function StatTile(p) {
  const root = el('div', 'ac-stat');
  root.append(el('div', 'label', p.label ?? ''));
  root.append(el('div', 'value', p.value ?? '—'));

  if (p.delta) {
    const delta = el('div', 'delta');
    if (p.deltaDirection === 'good' || p.deltaDirection === 'bad') delta.dataset.dir = p.deltaDirection;
    delta.append(el('span', null, p.delta));
    if (p.deltaPeriod) delta.append(el('span', 'period', p.deltaPeriod));
    root.append(delta);
  }

  const points = (p.trend ?? []).map(Number).filter(Number.isFinite);
  if (points.length > 1) {
    const w = 120;
    const h = 28;
    const min = Math.min(...points);
    const max = Math.max(...points);
    const sx = (i) => (i / (points.length - 1)) * w;
    const sy = (v) => h - ((v - min) / (max - min || 1)) * (h - 4) - 2;

    const spark = svg('svg', { class: 'spark', viewBox: `0 0 ${w} ${h}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    spark.append(
      svg('path', {
        d: points.map((v, i) => `${i ? 'L' : 'M'}${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(' '),
        stroke: 'var(--ac-s1)',
        'vector-effect': 'non-scaling-stroke',
      }),
    );
    // The end marker cannot be a <circle>. This viewBox is stretched to the
    // tile's width with preserveAspectRatio="none", so x and y scale by wildly
    // different factors and any shape with area is squashed into an ellipse.
    // A zero-length line with a round cap draws a dot whose diameter is the
    // stroke width — and stroke width is in screen pixels, immune to the
    // transform. The wider surface-coloured one beneath it is the 2px ring
    // that keeps the dot legible where it sits on the line.
    const [ex, ey] = [w, sy(points.at(-1))];
    for (const [width, stroke] of [[7, 'var(--ac-surface)'], [5, 'var(--ac-s1)']]) {
      spark.append(
        svg('line', {
          x1: ex, y1: ey, x2: ex, y2: ey,
          stroke,
          'stroke-width': width,
          'stroke-linecap': 'round',
          'vector-effect': 'non-scaling-stroke',
        }),
      );
    }
    root.append(spark);
  }
  return root;
}
