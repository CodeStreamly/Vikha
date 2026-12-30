// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page: the design system's GanttApp, mounted with the plan.
 *
 * @remarks
 * It draws nothing of its own: every element, token and style comes from `window.Vikha` and its stylesheets.
 * GanttApp is mounted once and given each new plan as its `data` (it keeps the route, the open panel, filters and
 * zoom). Settings come from the server (application/settings.ts) and every change goes back to it; whatever else is
 * saved goes through presentation/savingProps.ts. The author is the person signed in, or entered by name on the copy's
 * own machine, found in the team by the server; for a person the team does not list, GanttApp asks once and keeps the
 * answer in this browser, while there is anybody to choose (presentation/entering.ts). «Help and feedback» comes from
 * presentation/helpProps.ts, rules from application/rules.ts.
 */
import { SUPPORT } from '../domain/support.ts';
import type { GanttAppProps, GanttSettingsShape } from '../../../design-system/index.d.ts';
import { refreshing, withMembers, type TeamState } from './members.ts';
import { watchingEntering } from './entering.ts';
import { heardBy, keepingPlan, type HearingPlans } from './keptPlan.ts';
import { whoProps, type SignedInHere } from './signedIn.ts';
import type { OwnNotes } from '../application/notes.ts';
import type { SharedSettings } from '../application/ports.ts';
import type { Opened, Refreshed } from '../application/loadPlan.ts';
import { DOMAIN_RULES } from '../application/rules.ts';
import { emptyPlan, prepare } from '../domain/plan.ts';
import { watchingFreshness } from './freshness.ts';
import { watchingTracker } from './tracker.ts';
import type { CopyProps } from './backup.ts';
import type { openConnectionsPart } from './connections.ts';
import type { openSetup } from './workspaceSetup.ts';
import type { Host } from './host.ts';
import { helpProps, type HelpDeps } from './helpProps.ts';
import { momentsIn } from './moments.ts';
import { savedThrough, type SavingProps } from './savingProps.ts';

/** What the page needs from the composition root: the window it lives in, today, and the use cases it calls. */
interface PageDeps extends HelpDeps, SavingProps, HearingPlans {
  readonly window: Host;
  /** The version, the update button, the reload offer and saving the copy's data, as they stand at each draw. */
  readonly versionProps: () => CopyProps;
  /** The AI clients and the workspace's agent key, as they stand at each draw (presentation/connections.ts). */
  readonly connections: ReturnType<typeof openConnectionsPart>['props'];
  /** The workspace's settings and its owner's acts, as they stand at each draw (presentation/workspaceSetup.ts). */
  readonly workspace: () => ReturnType<ReturnType<typeof openSetup>['props']>;
  /** The copy's own sign-in, as it stands at each draw, for whoever may set it up (presentation/googleSignIn.ts). */
  readonly copySignIn: () => Pick<GanttAppProps, 'googleSignIn'>;
  /** «Team and access», as it stands at each draw (presentation/members.ts). */
  readonly team: () => TeamState;
  /** The viewer's own notes on people, read before the first draw (application/notes.ts). */
  readonly notes: () => ReturnType<OwnNotes['props']>;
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
  /** The person signed in, or entered by name on the copy's own machine; null when the server names nobody. */
  readonly signedIn: SignedInHere | null;
}

/** What GanttApp's props are made from: the page's needs without the window, and the design system's share. */
export type PropDeps = Omit<
  PageDeps,
  'window' | 'versionProps' | 'connections' | 'workspace' | 'copySignIn' | 'team' | 'notes' | 'signedIn' | 'hearing'
> & {
  /** The design system's GanttSettings.shared. */
  readonly share: (settings: GanttSettingsShape) => SharedSettings;
};

/**
 * GanttApp's props for one state of the page.
 *
 * @remarks
 * `settings` is null when the server could not be reached: GanttApp then keeps them in this browser, reporting none.
 *
 * @knownIssue design - GanttApp's lists of people to choose, «Add time off» among them, still offer one the plan sends
 * with `nameOnly`, and the save for them is refused (#711)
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
    mirrorAsOf: plan.asOf === '' ? null : plan.asOf,
    paymentsAsOf: plan.paymentsAsOf ?? null,
    onRefresh: deps.onRefresh,
    onRetry: deps.onRefresh,
    ...(settings === null
      ? {}
      : {
          settings,
          onSettings: ({ dark: _dark, ...reported }) => deps.onSettings(deps.share(reported)),
        }),
    ...savedThrough(deps),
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
  const kept = keepingPlan(deps.hearing);
  const tracker = watchingTracker();
  const freshness = watchingFreshness(deps.clock);
  const entering = watchingEntering();
  const onRefresh = tracker.refreshing(
    refreshing({
      ...deps,
      onRefresh: entering.refreshing(freshness.refreshing(heardBy(deps.hearing, deps.onRefresh))),
    }),
  );
  const wired: PropDeps = { ...deps, onRefresh, share: (s) => Vikha.GanttSettings.shared(s) };
  return function draw(opened, settings) {
    const redraw = (): void => {
      draw(opened, settings);
    };
    const props: GanttAppProps = {
      ...appProps(opened, wired, settings),
      ...freshness.props(opened),
      ...deps.versionProps(),
      ...deps.connections(),
      ...deps.copySignIn(),
      ...deps.notes(),
      ...tracker.props(opened, deps.workspace(), redraw),
      ...whoProps(deps.signedIn),
      ...entering.props({ opened, signedIn: deps.signedIn, redraw }),
      support: SUPPORT,
    };
    const told = { ...props, ...momentsIn(props) };
    root.render(React.createElement(Vikha.GanttApp, kept(opened, withMembers(told, deps.team()))));
  };
}
