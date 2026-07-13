/**
 * Sanitizer for a model-authored ECharts option.
 *
 * DynamicChart hands the model the whole ECharts vocabulary — scatter, heatmap,
 * radar, gauge, sankey, boxplot, candlestick, treemap — instead of the four
 * chart types the catalog names. That is a real widening of what it may say, so
 * this file is the gate, and it is worth being precise about what it defends.
 *
 * The option arrives as JSON, so it cannot carry a function: the `formatter`
 * callbacks that made a raw option equivalent to script execution are already
 * impossible. What survives JSON is subtler, and each of these is live:
 *
 *   tooltip          Renders to a DOM node by default, and a `formatter` STRING
 *                    is interpolated into it as HTML. `<img src=x onerror=…>` in
 *                    a tooltip template is XSS. Forced to renderMode 'richText',
 *                    which paints to the canvas and cannot hold markup at all.
 *   extraCssText     Raw CSS injected into that tooltip node. Dropped.
 *   'image://…'      ECharts fetches this URL — as a symbol, a background, a
 *                    rich-text tile. A model that has read a hostile tool result
 *                    can encode the conversation into the query string and beacon
 *                    it out. Every image:// string is dropped.
 *   graphic          Free-form elements, including <image>. Dropped.
 *   toolbox          Its dataView feature renders a DOM panel. Dropped; the
 *                    catalog ships its own table view.
 *   title.link       A clickable URL on the chart title, navigating the host
 *                    page. Dropped — links belong in prose.
 *
 * Everything not on ALLOWED_ROOT is dropped rather than passed through, so a
 * capability added by a future ECharts release is denied by default instead of
 * silently becoming reachable.
 */

// Top-level keys the model may set. Anything else — toolbox, graphic, media,
// title, backgroundColor, brush — is dropped, either because we own it (title,
// colour, fonts) or because it is a DOM/network surface (the list above).
const ALLOWED_ROOT = new Set([
  'series', 'dataset',
  'xAxis', 'yAxis', 'axisPointer',
  'grid', 'legend', 'tooltip',
  'polar', 'angleAxis', 'radiusAxis', 'radar',
  'singleAxis', 'calendar', 'parallel', 'parallelAxis',
  'visualMap', 'dataZoom',
]);

// Dropped wherever they appear, at any depth.
const DENIED_KEYS = new Set([
  'extraCssText',   // CSS injection into the tooltip node
  'graphic',        // free-form elements, incl. <image>
  'toolbox',        // dataView renders a DOM panel
  'link', 'target', // navigates the host page
  'renderMode',     // we force richText; the model may not opt back into HTML
  'appendToBody',   // would escape the shadow root
  'media',          // responsive overrides, a second way to set anything above
  'image',          // `color: {image: 'https://…', repeat}` — a pattern fill is
                    // a fetch, so it is the same beacon as image://, wearing an
                    // object instead of a string.
]);

// Anchored at the start, because these are URL schemes and only a scheme is
// dangerous. An unanchored /data:/ would quietly delete the label "Big data:
// growth" — a sanitizer that eats legitimate content teaches people to route
// around it.
const HOSTILE_URL = /^\s*(?:image:\/\/|javascript:|vbscript:|data:)/i;
// These have no legal place in a colour, a label, or a template, at any offset.
const HOSTILE_CSS = /url\s*\(|expression\s*\(/i;
const hostile = (s) => HOSTILE_URL.test(s) || HOSTILE_CSS.test(s);

// A runaway option is a hung tab, and "1e9 points" is a plausible model error
// rather than an attack. Cheaper to bound it than to explain the freeze.
const MAX_DEPTH = 12;
const MAX_SERIES = 12;
const MAX_POINTS = 20000;

function clean(value, depth = 0) {
  if (depth > MAX_DEPTH) return undefined;

  // JSON cannot carry a function, so this only fires when a caller passes an
  // option from code. Belt and braces: it is the one thing we must never pass on.
  if (typeof value === 'function') return undefined;

  if (typeof value === 'string') return hostile(value) ? undefined : value;
  if (value === null || typeof value !== 'object') return value;

  if (Array.isArray(value)) {
    return value.map((v) => clean(v, depth + 1)).filter((v) => v !== undefined);
  }

  const out = {};
  for (const [key, v] of Object.entries(value)) {
    if (DENIED_KEYS.has(key)) continue;
    const cleaned = clean(v, depth + 1);
    if (cleaned !== undefined) out[key] = cleaned;
  }
  return out;
}

const countPoints = (series) =>
  series.reduce((sum, s) => sum + (Array.isArray(s?.data) ? s.data.length : 0), 0);

/**
 * @returns {{ option: object } | { error: string }}
 * An error is returned rather than thrown, so the renderer can say what was
 * wrong with the chart in the place the chart would have been.
 */
export function safeOption(raw, tokens) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { error: 'The chart option must be an object.' };
  }

  const option = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!ALLOWED_ROOT.has(key)) continue;
    const cleaned = clean(value);
    if (cleaned !== undefined) option[key] = cleaned;
  }

  const series = [].concat(option.series ?? []).filter((s) => s && typeof s === 'object');
  if (!series.length) return { error: 'The chart option has no series to plot.' };
  if (series.length > MAX_SERIES) return { error: `${series.length} series is past the ${MAX_SERIES} this chart will draw.` };
  if (countPoints(series) > MAX_POINTS) return { error: `That is more than ${MAX_POINTS.toLocaleString()} points — use a DataGrid, or aggregate first.` };
  option.series = series;

  return {
    option: {
      // The model chose the chart. It does not choose the brand: palette,
      // typography and chrome are ours, and are applied over whatever it sent.
      ...option,
      color: tokens.series,
      backgroundColor: 'transparent',
      textStyle: { fontFamily: tokens.font, color: tokens.muted, fontSize: 11 },
      animationDuration: 220,
      tooltip: {
        ...(option.tooltip ?? {}),
        // The whole reason a raw option is safe to render. Not negotiable —
        // it is spread last precisely so the model cannot override it.
        renderMode: 'richText',
        backgroundColor: tokens.bg,
        borderColor: tokens.border,
        borderWidth: 1,
        textStyle: { color: tokens.fg, fontSize: 12 },
      },
    },
  };
}
