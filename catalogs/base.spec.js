// Pure data. No DOM. Imported by the server to constrain the model, and by
// base.js to bind renderers. Descriptions are written for the model, not for
// humans — they are the only thing telling it when to pick each component.

export const TONES = ['neutral', 'info', 'ok', 'warn', 'danger'];

export const baseSpec = {
  id: 'https://agent-chat.dev/catalogs/base@1',
  description:
    'A general-purpose catalog for rendering structured answers: layout containers, ' +
    'text, tables, key/value pairs, status badges, alerts, bar charts, and actions.',

  components: {
    Column: {
      required: [],
      description: 'Vertical stack. Use as the root of most surfaces.',
      container: true,
      props: { gap: { type: 'string', enum: ['sm', 'md', 'lg'] } },
    },

    Row: {
      required: [],
      description: 'Horizontal stack that wraps on narrow screens. Good for side-by-side cards.',
      container: true,
      props: {},
    },

    Card: {
      required: [],
      description: 'A titled container. Group one coherent chunk of information per card.',
      container: true,
      props: {
        title: { type: 'string' },
        subtitle: { type: 'string', description: 'Optional one-line context under the title.' },
        span: {
          type: 'string',
          enum: ['1', '2', 'full'],
          description: 'Only inside a Dashboard. Give charts and grids "full" so they get the width they need.',
        },
      },
    },

    Heading: {
      required: ["text"],
      description: 'A section heading. Prefer level 3 or 4 inside a chat transcript.',
      props: { text: { type: 'string' }, level: { type: 'integer', enum: [2, 3, 4] } },
    },

    Text: {
      required: ["text"],
      description: 'A paragraph of plain prose. No markdown, no HTML.',
      props: { text: { type: 'string' }, muted: { type: 'boolean' } },
    },

    Divider: {
      required: [],
      description: 'A horizontal rule between sections.',
      props: {},
    },

    Badge: {
      required: ["label"],
      description: 'A small status pill. Use tone to convey health: ok, warn, danger, info.',
      props: { label: { type: 'string' }, tone: { type: 'string', enum: TONES } },
    },

    KeyValue: {
      required: ["items"],
      description:
        'A definition list for configuration settings. The canonical way to show a flat set ' +
        'of key/value pairs such as environment variables or service settings.',
      props: {
        items: {
          type: 'array',
          description: 'Array of { key, value } objects.',
          items: {
            type: 'object',
            properties: { key: { type: 'string' }, value: { type: 'string' } },
          },
        },
      },
    },

    Table: {
      required: ["columns", "rows"],
      description:
        'A data table. Use when there are multiple records sharing the same fields — ' +
        'services, environments, deployments, members.',
      props: {
        columns: { type: 'array', items: { type: 'string' }, description: 'Header labels, in order.' },
        rows: {
          type: 'array',
          description: 'Array of arrays. Each inner array must match the length of `columns`.',
          items: { type: 'array', items: { type: 'string' } },
        },
      },
    },

    Alert: {
      required: ["title"],
      description: 'A callout for something the reader must not miss: a drift, a failure, a warning.',
      props: {
        title: { type: 'string' },
        body: { type: 'string' },
        tone: { type: 'string', enum: ['info', 'ok', 'warn', 'danger'] },
      },
    },

    BarChart: {
      required: ["items"],
      description:
        'A horizontal bar chart for comparing a handful of labelled numbers — replica counts, ' +
        'error rates, cost per environment. Not for time series: use LineChart. Not for one ' +
        'number: use StatTile.',
      props: {
        title: { type: 'string' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string' },
              value: { type: 'number' },
              display: { type: 'string', description: 'Formatted value, e.g. "1.2k" or "43%".' },
              tone: { type: 'string', enum: ['default', 'warn', 'danger'], description: 'Only when the bar means a breach.' },
            },
          },
        },
        labelField: {
          type: 'string',
          description:
            'When the rows come straight from a tool and already carry their own field names, name the ' +
            'field holding the label here (e.g. "service") rather than rewriting every row.',
        },
        valueField: { type: 'string', description: 'The field holding the number, e.g. "requestsPerMin".' },
      },
    },

    Dashboard: {
      required: [],
      description:
        'A responsive grid for laying several cards, charts, or stat tiles side by side. ' +
        'Use it as the root when the answer is a dashboard rather than a single object. ' +
        'Give a wide child a Card with span "full" to make it span the row.',
      container: true,
      props: {
        columns: { type: 'integer', description: 'Preferred column count, 1-4. The grid still reflows on narrow screens.' },
      },
    },

    StatTile: {
      required: ["label", "value"],
      description:
        'One headline number. This is the right answer whenever the story is a single figure — ' +
        'a count, an error rate, a total. A one-bar bar chart or a two-slice pie is always a ' +
        'StatTile instead. Add a trend array to draw a sparkline under it.',
      props: {
        label: { type: 'string', description: 'Sentence case, no trailing colon.' },
        value: { type: 'string', description: 'Pre-formatted, e.g. "18.4k" or "212ms".' },
        delta: { type: 'string', description: 'Signed change, e.g. "+4.2%".' },
        deltaDirection: {
          type: 'string',
          enum: ['good', 'bad', 'neutral'],
          description: 'Whether this change is good news, not whether the number went up.',
        },
        deltaPeriod: { type: 'string', description: 'What it is compared against, e.g. "vs last hour".' },
        trend: { type: 'array', items: { type: 'number' }, description: 'About 12 points, oldest first.' },
      },
    },

    LineChart: {
      required: ["xLabels", "series"],
      description:
        'Change over time. One y-axis only — never plot two measures of different scale on ' +
        'one chart (requests and latency, users and revenue); emit two LineCharts instead. ' +
        'Up to 6 series. Ships a crosshair tooltip and a table view automatically.',
      props: {
        title: { type: 'string' },
        subtitle: { type: 'string' },
        xLabels: { type: 'array', items: { type: 'string' }, description: 'One label per point, oldest first.' },
        area: { type: 'boolean', description: 'Fill under the line. Only honoured for a single series.' },
        series: {
          type: 'array',
          description: 'Up to 6. Each series must have the same number of points as xLabels.',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              points: { type: 'array', items: { type: 'number' } },
            },
            required: ['name', 'points'],
          },
        },
      },
    },

    Donut: {
      required: ["segments"],
      description:
        'Part-to-whole, at a glance, for at most 6 segments. Do not use it to compare values ' +
        'that are close together — use BarChart. Do not use it for two segments — use StatTile.',
      props: {
        title: { type: 'string' },
        caption: { type: 'string', description: 'Word under the centre total, e.g. "requests".' },
        segments: {
          type: 'array',
          items: {
            type: 'object',
            properties: { label: { type: 'string' }, value: { type: 'number' } },
            required: ['label', 'value'],
          },
        },
        labelField: { type: 'string', description: 'Read labels from this field of each row, e.g. "status".' },
        valueField: { type: 'string', description: 'Read numbers from this field of each row, e.g. "count".' },
      },
    },

    DynamicChart: {
      required: ["option"],
      description:
        'A chart of any type the named components do not cover: scatter, heatmap, radar, gauge, ' +
        'sankey, boxplot, candlestick, treemap, funnel, graph. You write a real Apache ECharts ' +
        'option object and it is rendered. USE IT LAST. A trend over time is a LineChart, a ' +
        'comparison of categories is a BarChart, a part-to-whole is a Donut, a single number is a ' +
        'StatTile — those carry the house rules for axes, legends and colour, and a hand-written ' +
        'option will get them wrong. Reach for DynamicChart only when the shape of the data has no ' +
        'named component: a correlation between two measures (scatter), a value across two ' +
        'dimensions (heatmap), a flow between stages (sankey), a distribution (boxplot). ' +
        'Set the data inline in the option, or bind $ref on this component. Do not set colours, ' +
        'fonts, or a title inside the option: the palette and typography are applied for you, and ' +
        'the title belongs in the `title` prop. `toolbox`, `graphic`, and any image URL are ' +
        'removed before rendering — a chart that needs one of those is the wrong chart.',
      props: {
        title: { type: 'string' },
        subtitle: { type: 'string' },
        height: { type: 'number', description: 'Plot height in px, 160–520. Defaults to 280.' },
        option: {
          type: 'object',
          description:
            'An ECharts option. `series` is required. xAxis/yAxis/grid/legend/tooltip/visualMap/' +
            'radar/polar/dataZoom/dataset are honoured; everything else is dropped. At most 12 ' +
            'series and 20,000 points.',
        },
      },
    },

    DataGrid: {
      required: ["columns", "rows"],
      description:
        'An interactive table: sortable columns, a search box, dropdown filters, and pagination. ' +
        'Prefer this over Table whenever there are more than about 8 rows, or whenever the user ' +
        'might want to sort, search, or filter. The browser does all of that locally, so send ' +
        'every row once and never ask the user to re-query for a sort.',
      props: {
        columns: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              key: { type: 'string', description: 'The property name on each row object.' },
              label: { type: 'string' },
              type: { type: 'string', enum: ['text', 'number'], description: 'number sorts numerically and right-aligns.' },
              sortable: { type: 'boolean', description: 'Default true.' },
            },
            required: ['key', 'label'],
          },
        },
        rows: {
          type: 'array',
          description: 'Array of objects keyed by column key. Send all rows; do not pre-paginate.',
          items: { type: 'object' },
        },
        searchable: { type: 'boolean', description: 'Default true. Set false for a grid with nothing worth searching.' },
        filters: {
          type: 'array',
          description: 'Dropdown filters. Only for columns with a small set of repeated values, like status or environment.',
          items: {
            type: 'object',
            properties: { key: { type: 'string' }, label: { type: 'string' } },
            required: ['key'],
          },
        },
        pageSize: {
          type: 'integer',
          description:
            'Rows per page. Default 10. Leave it alone unless the rows are unusually tall or short — ' +
            'setting it to the row count turns pagination off, which is rarely what the user wanted.',
        },
        sortBy: { type: 'string', description: 'Column key to sort by initially.' },
        sortDir: { type: 'string', enum: ['asc', 'desc'] },
        rowAction: { type: 'string', description: 'If set, clicking a row emits this action with the row.' },
      },
    },

    CodeBlock: {
      required: ["code"],
      description: 'Preformatted text: a config file excerpt, a command, a log line.',
      props: { code: { type: 'string' }, language: { type: 'string' } },
    },

    Button: {
      required: ["label", "prompt"],
      description:
        'A follow-up action. Pressing it sends `prompt` back to you as the next user turn, ' +
        'so write `prompt` as a complete question. Offer at most two per surface.',
      props: {
        label: { type: 'string' },
        action: { type: 'string', description: 'Stable id, emitted on the agent-chat:action event.' },
        prompt: { type: 'string', description: 'The message sent when pressed.' },
        variant: { type: 'string', enum: ['default', 'primary'] },
      },
    },
  },
};

export default baseSpec;
