// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page: the design system's GanttApp, mounted with the plan.
 *
 * @remarks
 * It draws nothing of its own: every element, token and style comes from `window.Vikha` and its stylesheets.
 * GanttApp is mounted once and given each new plan as its `data` (it keeps the route, the open panel, filters and
 * zoom). Settings come from the server (application/settings.ts) and every change goes back to it; money received
 * is recorded through `onPaymentSave` and `getRate` (application/payments.ts), procurements and referral fees through
 * `onCostSave` (application/costs.ts). The author is asked once by the page and kept in this browser: there is no login.
 * A save the server refused as stale is said by the design system's Toast, mounted into `#notice` beside the chart.
 */
import type { ReactElement } from 'react';
import type { GanttAppProps, GanttLoadResult, GanttSettingsShape } from '../../../design-system/index.d.ts';
import type { SharedSettings } from '../application/ports.ts';
import type { Opened } from '../application/loadPlan.ts';
import { emptyPlan, prepare } from '../domain/plan.ts';
import type { Notice, ToastProps } from './notice.ts';
import type { VersionProps } from './versionProps.ts';

/**
 * The part of the window the page mounts into: `#root`, React, ReactDOM and the design system.
 *
 * @remarks
 * The bundle's types declare GanttApp as a method, yet React only calls it as a plain function, so `this` plays no
 * part: typing it here as a function component says so to the type checker. The browser's window is one; `#root` is
 * any element ReactDOM takes, which only it reads.
 */
export interface Host {
  readonly document: { getElementById(id: string): object | null };
  readonly React: { createElement<P extends object>(type: (props: P) => ReactElement, props: P): ReactElement };
  readonly ReactDOM: { createRoot(host: object): { render(node: ReactElement): void } };
  readonly Vikha: {
    readonly GanttApp: (props: GanttAppProps) => ReactElement;
    readonly Toast: (props: ToastProps) => ReactElement;
    readonly GanttSettings: { shared(settings: GanttSettingsShape): SharedSettings };
  };
}

/** What the page needs from the composition root: the window it lives in, today, and the use cases it calls. */
interface PageDeps {
  readonly window: Host;
  /** The version, the update button and the reload offer, as they stand at each draw. */
  readonly versionProps: () => VersionProps;
  readonly today: string;
  readonly onRefresh: () => Promise<GanttLoadResult>;
  /**
   * Hears every settings change, as the shared part the host keeps.
   *
   * @remarks
   * That is GanttSettings.shared: no language, theme or `dark`, which stay this browser's.
   */
  readonly onSettings: (settings: SharedSettings) => void;
  readonly onPaymentSave: NonNullable<GanttAppProps['onPaymentSave']>;
  readonly getRate: NonNullable<GanttAppProps['getRate']>;
  readonly onCostSave: NonNullable<GanttAppProps['onCostSave']>;
  /** The note shown beside the chart at each draw, or null. */
  readonly notice: () => Notice | null;
  /** The Toast was closed. */
  readonly onNoticeDone: () => void;
}

/** What GanttApp's props are made from: the page's needs without the window, and the design system's share. */
export type PropDeps = Omit<PageDeps, 'window' | 'versionProps' | 'notice' | 'onNoticeDone'> & {
  /** The design system's GanttSettings.shared. */
  readonly share: (settings: GanttSettingsShape) => SharedSettings;
};

/**
 * GanttApp's props for one state of the page.
 *
 * @remarks
 * `settings` is null when the server could not be reached: GanttApp then keeps them in this browser and nothing it
 * reports goes to the server.
 */
export function appProps(
  opened: Opened | 'loading',
  deps: PropDeps,
  settings: Partial<GanttSettingsShape> | null,
): GanttAppProps {
  const state = opened === 'loading' ? 'loading' : opened.state;
  const strip = opened === 'loading' ? '' : opened.strip;
  const plan = opened !== 'loading' && opened.plan ? prepare(opened.plan) : emptyPlan(deps.today);
  return {
    data: plan,
    dataState: state,
    strip,
    mirrorAsOf: plan.asOf || null,
    paymentsAsOf: plan.paymentsAsOf ?? null,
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

/** The element with this id the page mounts into; refused when the page has none. */
function mountPoint(window: Host, id: string): object {
  const host = window.document.getElementById(id);
  if (host === null) throw new Error(`The page has no #${id}`);
  return host;
}

/** Mount GanttApp into `#root` and the Toast into `#notice`, and return the function that draws a state of the page. */
export function mountPage(
  deps: PageDeps,
): (opened: Opened | 'loading', settings: Partial<GanttSettingsShape> | null) => void {
  const { React, ReactDOM, Vikha } = deps.window;
  const [chart, note] = [mountPoint(deps.window, 'root'), mountPoint(deps.window, 'notice')] as const;
  const root = ReactDOM.createRoot(chart);
  const notes = ReactDOM.createRoot(note);
  const wired: PropDeps = { ...deps, share: (s) => Vikha.GanttSettings.shared(s) };
  return (opened, settings) => {
    const props: GanttAppProps = { ...appProps(opened, wired, settings), ...deps.versionProps() };
    root.render(React.createElement(Vikha.GanttApp, props));
    notes.render(React.createElement(Vikha.Toast, { toast: deps.notice(), onDone: deps.onNoticeDone }));
  };
}
