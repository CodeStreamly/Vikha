/**
 * The page: the design system's GanttApp, mounted with the plan. It draws nothing of its own (CR-772): every
 * element, token and style comes from window.ConeRedGantt and its stylesheets.
 *
 * @remarks
 * GanttApp is mounted once and given each new plan as its `data` (it keeps the route, the open panel, filters and
 * zoom). Settings come from the server (application/settings.ts) and every change goes back to it; money received
 * is recorded through `onPaymentSave` and `getRate` (application/payments.ts), procurements and referral fees through
 * `onCostSave` (application/costs.ts). The author is asked once by the page
 * and kept in this browser: there is no login.
 * @module
 */
import type { GanttAppProps, GanttLoadResult, GanttSettingsShape } from '../../../design-system/index.d.ts';
import type { SharedSettings } from '../application/ports.ts';
import type { Opened } from '../application/loadPlan.ts';
import { emptyPlan, prepare } from '../domain/plan.ts';

interface PageDeps {
  readonly window: Window;
  readonly today: string;
  readonly onRefresh: () => Promise<GanttLoadResult>;
  /** Hears every settings change, as the shared part the host keeps (GanttSettings.shared: no language, theme or
   * `dark`, which stay this browser's). */
  readonly onSettings: (settings: SharedSettings) => void;
  readonly onPaymentSave: NonNullable<GanttAppProps['onPaymentSave']>;
  readonly getRate: NonNullable<GanttAppProps['getRate']>;
  readonly onCostSave: NonNullable<GanttAppProps['onCostSave']>;
}

export type PropDeps = Omit<PageDeps, 'window'> & {
  /** The design system's GanttSettings.shared. */
  readonly share: (settings: GanttSettingsShape) => SharedSettings;
};

/** GanttApp's props for one state of the page. `settings` null: the server could not be reached, so GanttApp keeps
 * them in this browser and nothing it reports goes to the server. */
export function appProps(
  opened: Opened | 'loading',
  deps: PropDeps,
  settings: Partial<GanttSettingsShape> | null,
): GanttAppProps {
  const state = opened === 'loading' ? 'loading' : opened.state;
  const strip = opened === 'loading' ? '' : opened.strip;
  const data = opened !== 'loading' && opened.plan ? prepare(opened.plan) : emptyPlan(deps.today);
  return {
    data,
    dataState: state,
    strip,
    mirrorAsOf: data.asOf || null,
    paymentsAsOf: data.paymentsAsOf ?? null,
    onRefresh: deps.onRefresh,
    onRetry: deps.onRefresh,
    ...(settings === null
      ? {}
      : {
          settings,
          onSettings: (reported) => {
            deps.onSettings(deps.share(reported));
          },
        }),
    onPaymentSave: deps.onPaymentSave,
    getRate: deps.getRate,
    onCostSave: deps.onCostSave,
  };
}

/** Mount GanttApp into #root and return the function that draws a state of the page. */
export function mountPage(
  deps: PageDeps,
): (opened: Opened | 'loading', settings: Partial<GanttSettingsShape> | null) => void {
  const host = deps.window.document.getElementById('root');
  if (host === null) throw new Error('The page has no #root');
  const { React, ReactDOM, ConeRedGantt } = deps.window;
  // GanttApp is a function component handed to React, never called as a method: `this` is not involved
  // eslint-disable-next-line @typescript-eslint/unbound-method
  const GanttApp = ConeRedGantt.GanttApp;
  const root = ReactDOM.createRoot(host);
  const wired: PropDeps = { ...deps, share: (s) => ConeRedGantt.GanttSettings.shared(s) };
  return (opened, settings) => {
    root.render(React.createElement(GanttApp, appProps(opened, wired, settings)));
  };
}
