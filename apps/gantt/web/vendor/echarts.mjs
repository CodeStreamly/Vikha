/**
 * The page's chart library: Apache ECharts (Apache-2.0; zrender BSD-3, tslib 0BSD), only the parts the design system
 * may draw with. builder/build.mjs bundles this file into dist/vendor/echarts.js as the global `window.echarts`,
 * loaded by index.html before the design system's bundle, like React. src/ never imports it.
 *
 * @remarks
 * The list is agreed with design in the thread project/dialogs/ask-2026-12-04-charts-on-echarts.json: SVG first
 * (crisp, prints and exports), canvas for large data; lines, bars, a heatmap (load by person and week), a money flow
 * (sankey) and custom series (a waterfall, anything else); zoom and period bands; the screen-reader description
 * (aria). A part added here is added to CHART_PARTS and drawn once in test/vendor/echarts.test.ts.
 *
 * Plain JavaScript with its own declaration (echarts.d.mts): ECharts' published types do not compile under this
 * package's exactOptionalPropertyTypes, so the page is typed against the narrow surface it uses, not the library's.
 * @module
 */
import * as echarts from 'echarts/core';
import { BarChart, CustomChart, HeatmapChart, LineChart, SankeyChart } from 'echarts/charts';
import {
  AriaComponent,
  DataZoomComponent,
  DatasetComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  TooltipComponent,
  VisualMapComponent,
} from 'echarts/components';
import { LabelLayout, UniversalTransition } from 'echarts/features';
import { CanvasRenderer, SVGRenderer } from 'echarts/renderers';

const parts = {
  renderers: { SVGRenderer, CanvasRenderer },
  charts: { LineChart, BarChart, HeatmapChart, SankeyChart, CustomChart },
  components: {
    GridComponent,
    TooltipComponent,
    LegendComponent,
    MarkLineComponent,
    MarkAreaComponent,
    DataZoomComponent,
    VisualMapComponent,
    AriaComponent,
    DatasetComponent,
  },
  features: { LabelLayout, UniversalTransition },
};

/** The names of the registered parts, by kind, in the order they are registered. */
export const CHART_PARTS = {
  renderers: Object.keys(parts.renderers),
  charts: Object.keys(parts.charts),
  components: Object.keys(parts.components),
  features: Object.keys(parts.features),
};

echarts.use(Object.values(parts).flatMap((kind) => Object.values(kind)));

export { echarts };
