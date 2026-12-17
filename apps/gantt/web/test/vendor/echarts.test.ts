// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's chart library draws every chart kind and component the design system may use.
 *
 * @remarks
 * The library is `vendor/echarts.mjs`, the tree-shaken Apache ECharts that `builder/build.mjs` ships as
 * `window.echarts`. Each part is drawn here once, server-side to SVG, so a part dropped from the list fails a test
 * instead of a chart on the page.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHART_PARTS, echarts } from '../../vendor/echarts.mjs';
import type { ChartOption as Option } from '../../vendor/echarts.mjs';

/** The option drawn to an SVG string, as the browser's SVG renderer would. */
function svg(option: Option): string {
  const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 400, height: 200 });
  try {
    chart.setOption({ animation: false, ...option });
    return chart.renderToSVGString();
  } finally {
    chart.dispose();
  }
}

const weeks = ['w1', 'w2', 'w3'];
/** For each chart, whether its SVG holds a drawn shape, a path or a rectangle. */
function drawsShapes(options: Option[]): boolean[] {
  return options.map((option) => /<path|<rect/.test(svg(option)));
}

/** What a custom series' renderItem uses of ECharts' api argument. */
interface CustomApi {
  value(dim: number): number;
  coord(point: number[]): [number, number];
}

void test('the parts registered are the ones agreed with design (ask-2026-12-04-charts-on-echarts)', () => {
  assert.deepEqual(CHART_PARTS, {
    renderers: ['SVGRenderer', 'CanvasRenderer'],
    charts: ['LineChart', 'BarChart', 'HeatmapChart', 'SankeyChart', 'CustomChart'],
    components: [
      'GridComponent',
      'TooltipComponent',
      'LegendComponent',
      'MarkLineComponent',
      'MarkAreaComponent',
      'DataZoomComponent',
      'VisualMapComponent',
      'AriaComponent',
      'DatasetComponent',
    ],
    features: ['LabelLayout', 'UniversalTransition'],
  });
});

void test('a line chart with a today line draws to SVG', () => {
  const out = svg({
    xAxis: { type: 'category', data: weeks },
    yAxis: { type: 'value' },
    series: [{ type: 'line', data: [1, 3, 5], markLine: { symbol: 'none', data: [{ xAxis: 'w2' }] } }],
  });
  assert.match(out, /^<svg/);
  const strokes = (out.match(/<path [^>]*stroke=/g) ?? []).length;
  const withoutToday = svg({
    xAxis: { type: 'category', data: weeks },
    yAxis: { type: 'value' },
    series: [{ type: 'line', data: [1, 3, 5] }],
  });
  assert.equal(
    strokes,
    (withoutToday.match(/<path [^>]*stroke=/g) ?? []).length + 1,
    'one more stroke: the today line',
  );
});

void test('the screen-reader description is on: aria fills its sentence templates', () => {
  const chart = echarts.init(null, null, { renderer: 'svg', ssr: true, width: 100, height: 100 });
  try {
    chart.setOption({
      aria: { enabled: true, label: { description: 'Earned value by week' } },
      xAxis: { type: 'category', data: weeks },
      yAxis: {},
      series: [{ type: 'line', data: [1, 2, 3] }],
    });
    const { aria } = chart.getOption() as { aria?: { label: { description: string; general?: unknown } } };
    assert.ok(aria, 'the aria option is kept');
    assert.equal(aria.label.description, 'Earned value by week');
    assert.ok(aria.label.general, 'AriaComponent registered: its default sentences are merged in');
  } finally {
    chart.dispose();
  }
});

/** The category axes the heatmap and the custom series draw on. */
const grid = {
  xAxis: { type: 'category' as const, data: weeks },
  yAxis: { type: 'category' as const, data: ['a', 'b'] },
};

void test('bars, and a heatmap with its colour scale, each draw', () => {
  const drawn: Option[] = [
    {
      xAxis: { type: 'category', data: weeks },
      yAxis: { type: 'value' },
      series: [{ type: 'bar', data: [1, 2, 3] }],
    },
    {
      ...grid,
      visualMap: { min: 0, max: 1, show: false },
      series: [
        {
          type: 'heatmap',
          data: [
            [0, 0, 0.5],
            [1, 1, 1],
          ],
        },
      ],
    },
  ];
  assert.deepEqual(drawsShapes(drawn), [true, true]);
});

void test('a money flow and a custom series each draw', () => {
  const drawn: Option[] = [
    {
      series: [
        { type: 'sankey', data: [{ name: 'in' }, { name: 'out' }], links: [{ source: 'in', target: 'out', value: 1 }] },
      ],
    },
    {
      ...grid,
      series: [
        {
          type: 'custom',
          data: [[0, 0]],
          renderItem: (_p: unknown, api: CustomApi) => {
            const [x, y] = api.coord([api.value(0), api.value(1)]);
            return { type: 'rect', shape: { x, y, width: 10, height: 10 } };
          },
        },
      ],
    },
  ];
  assert.deepEqual(drawsShapes(drawn), [true, true]);
});

/** A line over a shared dataset of two weeks, with a legend, a tooltip, a zoom slider and a band over the period. */
function makeZoomedLine(): Option {
  return {
    dataset: {
      source: [
        ['w', 'plan'],
        ['w1', 1],
        ['w2', 2],
      ],
    },
    legend: {},
    tooltip: { trigger: 'axis' },
    dataZoom: [{ type: 'slider' }],
    xAxis: { type: 'category' },
    yAxis: { type: 'value' },
    series: [{ type: 'line', name: 'plan', markArea: { data: [[{ xAxis: 'w1' }, { xAxis: 'w2' }]] } }],
  };
}

void test('zoom, a period band, a legend and a shared dataset are accepted', () => {
  const out = svg(makeZoomedLine());
  assert.match(out, /plan/);
});
