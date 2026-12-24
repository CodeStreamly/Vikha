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
 * `onCostSave` (application/costs.ts). The author is the person signed in, or entered by name on the copy's own
 * machine, found in the team by the server; for a person the team does not list, GanttApp asks once and keeps the
 * answer in this browser. «Help and feedback» comes from presentation/helpProps.ts, rules from application/rules.ts.
 */
import { SUPPORT } from '../domain/support.ts';
import type { ReactElement } from 'react';
import type { GanttAppProps, GanttSettingsShape, SignInProps } from '../../../design-system/index.d.ts';
import { refreshing, withMembers, type TeamState } from './members.ts';
import { keepingPlan } from './keptPlan.ts';
import { whoProps, type SignedInHere } from './signedIn.ts';
import type { SharedSettings } from '../application/ports.ts';
import type { Opened, Refreshed } from '../application/loadPlan.ts';
import { DOMAIN_RULES } from '../application/rules.ts';
import { emptyPlan, prepare } from '../domain/plan.ts';
import { watchingFreshness } from './freshness.ts';
import { watchingTracker } from './tracker.ts';
import type { VersionProps } from './versionProps.ts';
import type { openSetup } from './workspaceSetup.ts';
import { helpProps, type HelpDeps } from './helpProps.ts';

/**
 * The part of the window the page mounts into: `#root`, React, ReactDOM and the design system.
 *
 * @remarks
 * The bundle's types declare GanttApp as a method, yet React only calls it as a plain function, so `this` plays no
 * part, as typing it as a function component says. `#root` is any element ReactDOM takes, which only it reads.
 */
export interface Host {
  readonly document: { getElementById(id: string): object | null };
  readonly React: { createElement<P extends object>(type: (props: P) => ReactElement, props: P): ReactElement };
  readonly ReactDOM: { createRoot(host: object): { render(node: ReactElement): void } };
  readonly Vikha: {
    readonly GanttApp: (props: GanttAppProps) => ReactElement;
    readonly SignIn: (props: SignInProps) => ReactElement;
    readonly GanttSettings: { shared(settings: GanttSettingsShape): SharedSettings };
  };
}

/** What the page needs from the composition root: the window it lives in, today, and the use cases it calls. */
interface PageDeps extends HelpDeps {
  readonly window: Host;
  /** The version, the update button and the reload offer, as they stand at each draw. */
  readonly versionProps: () => VersionProps;
  /** Settings → Connections, as it stands at each draw (presentation/connections.ts). */
  readonly connections: () => Pick<GanttAppProps, 'mcp' | 'onMcpSave'>;
  /** The workspace's settings and its owner's acts, as they stand at each draw (presentation/workspaceSetup.ts). */
  readonly workspace: () => ReturnType<ReturnType<typeof openSetup>['props']>;
  /** «Team and access», as it stands at each draw (presentation/members.ts). */
  readonly team: () => TeamState;
  readonly today: string;
  readonly clock: () => Date;
  readonly onRefresh: () => Promise<Refreshed>;
  /**
   * Hears every settings change, as the shared part the host keeps.
   *
   * @remarks
   * That is GanttSettings.shared without GanttApp's `dark`: none of the viewer's own (language, theme and the dark it
   * gives, widths), which stay this browser's. The save's promise goes back to GanttApp: a rejection whose `conflict` is true it says with «Reload», any other with «Try again».
   */
  readonly onSettings: (settings: SharedSettings) => Promise<void>;
  readonly onPaymentSave: NonNullable<GanttAppProps['onPaymentSave']>;
  readonly getRate: NonNullable<GanttAppProps['getRate']>;
  readonly onCostSave: NonNullable<GanttAppProps['onCostSave']>;
  /** The person signed in, or entered by name on the copy's own machine; null when the server names nobody. */
  readonly signedIn: SignedInHere | null;
}

/** What GanttApp's props are made from: the page's needs without the window, and the design system's share. */
export type PropDeps = Omit<PageDeps, 'window' | 'versionProps' | 'connections' | 'workspace' | 'team' | 'signedIn'> & {
  /** The design system's GanttSettings.shared. */
  readonly share: (settings: GanttSettingsShape) => SharedSettings;
};

/**
 * GanttApp's props for one state of the page.
 *
 * @remarks
 * `settings` is null when the server could not be reached: GanttApp then keeps them in this browser, reporting none.
 *
 * @knownIssue design - GanttApp names the task source «Jira» beside Refresh whatever the workspace's source is (the
 * demo's invented tracker too), and has no prop for the name (#307)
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
    rules: DOMAIN_RULES,
    dataState: state,
    strip,
    ...helpProps(opened, deps),
    mirrorAsOf: plan.asOf || null,
    paymentsAsOf: plan.paymentsAsOf ?? null,
    onRefresh: deps.onRefresh,
    onRetry: deps.onRefresh,
    ...(settings === null
      ? {}
      : {
          settings,
          onSettings: ({ dark: _dark, ...reported }) => deps.onSettings(deps.share(reported)),
        }),
    onPaymentSave: deps.onPaymentSave,
    getRate: deps.getRate,
    onCostSave: deps.onCostSave,
  };
}

/** Mount GanttApp into `#root`, and return the function that draws a state of the page. */
export function mountPage(
  deps: PageDeps,
): (opened: Opened | 'loading', settings: Partial<GanttSettingsShape> | null) => void {
  const { document, React, ReactDOM, Vikha } = deps.window;
  const host = document.getElementById('root');
  if (host === null) throw new Error('The page has no #root');
  const root = ReactDOM.createRoot(host);
  const kept = keepingPlan();
  const tracker = watchingTracker();
  const freshness = watchingFreshness(deps.clock);
  const onRefresh = tracker.refreshing(refreshing({ ...deps, onRefresh: freshness.refreshing(deps.onRefresh) }));
  const wired: PropDeps = { ...deps, onRefresh, share: (s) => Vikha.GanttSettings.shared(s) };
  return function draw(opened, settings) {
    const props: GanttAppProps = {
      ...appProps(opened, wired, settings),
      ...freshness.props(opened),
      ...deps.versionProps(),
      ...deps.connections(),
      ...tracker.props(opened, deps.workspace(), () => {
        draw(opened, settings);
      }),
      ...whoProps(deps.signedIn),
      support: SUPPORT,
    };
    root.render(React.createElement(Vikha.GanttApp, kept(opened, withMembers(props, deps.team()))));
  };
}
