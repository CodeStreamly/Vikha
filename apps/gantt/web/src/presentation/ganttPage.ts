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
 */
import type { ReactElement } from 'react';
import type { GanttAppProps, GanttLoadResult, GanttSettingsShape } from '../../../design-system/index.d.ts';
import type { SharedSettings } from '../application/ports.ts';
import type { Opened } from '../application/loadPlan.ts';
import { emptyPlan, prepare } from '../domain/plan.ts';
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
  readonly React: { createElement(type: (props: GanttAppProps) => ReactElement, props: GanttAppProps): ReactElement };
  readonly ReactDOM: { createRoot(host: object): { render(node: ReactElement): void } };
  readonly Vikha: {
    readonly GanttApp: (props: GanttAppProps) => ReactElement;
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
}

/** What GanttApp's props are made from: the page's needs without the window, and the design system's share. */
export type PropDeps = Omit<PageDeps, 'window' | 'versionProps'> & {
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

/** Mount GanttApp into `#root` and return the function that draws a state of the page. */
export function mountPage(
  deps: PageDeps,
): (opened: Opened | 'loading', settings: Partial<GanttSettingsShape> | null) => void {
  const host = deps.window.document.getElementById('root');
  if (host === null) throw new Error('The page has no #root');
  const { React, ReactDOM, Vikha } = deps.window;
  const root = ReactDOM.createRoot(host);
  const wired: PropDeps = { ...deps, share: (s) => Vikha.GanttSettings.shared(s) };
  return (opened, settings) => {
    const props: GanttAppProps = { ...appProps(opened, wired, settings), ...deps.versionProps() };
    root.render(React.createElement(Vikha.GanttApp, props));
  };
}
