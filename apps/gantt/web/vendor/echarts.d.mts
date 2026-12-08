/**
 * The surface of vendor/echarts.mjs the page and its tests rely on: Apache ECharts' own types do not compile under
 * this package's exactOptionalPropertyTypes and skipLibCheck: false, so they are never loaded; this is the contract.
 * @module
 */

/** A chart's option, as ECharts takes it (https://echarts.apache.org/en/option.html). */
export type ChartOption = Readonly<Record<string, unknown>>;

/** One chart instance. */
export interface ChartInstance {
  setOption(option: ChartOption): void;
  getOption(): Record<string, unknown>;
  /** The chart as an SVG document (an instance made with `ssr: true` and the SVG renderer). */
  renderToSVGString(): string;
  dispose(): void;
}

/** ECharts' entry point, with only the parts the page registers. */
export declare const echarts: {
  init(
    dom: HTMLElement | null,
    theme: string | null,
    opts: {
      renderer: 'svg' | 'canvas';
      ssr?: boolean;
      width?: number;
      height?: number;
    },
  ): ChartInstance;
};

/** The names of the registered parts, by kind, in the order they are registered. */
export declare const CHART_PARTS: {
  readonly renderers: readonly string[];
  readonly charts: readonly string[];
  readonly components: readonly string[];
  readonly features: readonly string[];
};
