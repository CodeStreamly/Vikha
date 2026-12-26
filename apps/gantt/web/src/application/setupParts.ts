// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings window: the copy's real values, with the parts the page keeps itself over them.
 *
 * @remarks
 * The server keeps and runs on the name, the icon, the address, the tracker, its fields and statuses, the calendars, the priorities page, the
 * time zone, the public holidays, the AI's settings and the automations (`setupChange.ts`); the window shows them as they are, and a part
 * the copy's environment sets as the environment sets it, refused when a save sets it otherwise. The page keeps for
 * everyone, in the shared settings, the parts the server does not run on: the currency, how
 * long the log keeps, whether people may connect a transcript source. Any other change is not kept, and a save that
 * makes one is refused with the parts named, rather than shown as saved and lost.
 *
 * @knownIssue scope - the team's people and their accounts, the task source, the code connector, the other
 * connectors, the AI turned on with its key, a status in the backlog or waiting column, the due and estimate fields,
 * what a resolution means and the last day of its key are shown and not saved from the window: the server has no way to
 * keep them yet. (#306)
 * @knownIssue scope - where a workspace with no tracker keeps its tasks is offered and not saved: a save that sets it is
 * refused with its name, since the server has no way to keep it yet. (#729)
 */
import { askedOf, canonical, USUAL_AI, type FixedPart, type WorkspaceChange, type WorkspaceView } from '@vikha/domain';
import type { WorkspaceSetup } from '../../../design-system/index.d.ts';
import { calendarChosen, calendarShown } from './setupCalendar.ts';
import { changeOf, columnsOf, viewAfter } from './setupChange.ts';
import { problemsAsked, problemsShown } from './setupProblems.ts';

/** The parts of the setup the page keeps itself, in the shared settings. */
export type KeptSetup = Partial<Pick<WorkspaceSetup, 'currency' | 'logKeep' | 'fireflies'>>;

/** How long the log may keep its entries. */
const LOG_KEEPS: readonly NonNullable<WorkspaceSetup['logKeep']>[] = ['90', '365', '1095', 'forever'];

/**
 * Whether any part of a tracker account is kept: with none the window shows the tracker as not connected, with a part
 * it keeps the tracker's own steps, which name what is missing.
 */
function hasTrackerPart({ tracker }: WorkspaceView): boolean {
  return [tracker.site, tracker.email, tracker.projects.length > 0, tracker.tokenSet].some(Boolean);
}

/** The setup the window shows: the copy's real values, the page's own parts kept over their defaults. */
export function setupOf(view: WorkspaceView, kept: KeptSetup | null): WorkspaceSetup {
  const { tracker } = view;
  return {
    name: view.name,
    logo: view.logo,
    address: view.address,
    source: hasTrackerPart(view) ? 'jira' : 'vikha',
    jira: {
      site: tracker.site,
      email: tracker.email,
      projects: tracker.projects === 'all' ? 'all' : [...tracker.projects],
      tokenSet: tracker.tokenSet,
    },
    fields: { ...tracker.fields },
    statuses: columnsOf(tracker.statuses),
    resolutions: {},
    team: view.team.map(({ id, name, email }) => ({ id, name, email, on: true, accounts: null })),
    calendar: view.calendar,
    teamCalendar: calendarShown(view.teamCalendar),
    priorities: tracker.prioritiesPage,
    tz: view.timezone,
    currency: 'USD',
    holidays: view.holidays.country,
    daysOff: { off: [...view.holidays.off], own: [...view.holidays.own] },
    github: { on: false, repos: [] },
    ai: view.ai ?? USUAL_AI,
    automations: [...view.automations],
    problems: problemsShown(view.problems),
    ...kept,
  };
}

/** The parts of a saved setup the page keeps. */
export function keptOf(next: WorkspaceSetup): KeptSetup {
  return {
    currency: next.currency,
    ...(next.logKeep === undefined ? {} : { logKeep: next.logKeep }),
    ...(next.fireflies === undefined ? {} : { fireflies: { on: next.fireflies.on } }),
  };
}

/**
 * The setup's parts as text, compared one by one: the tracker without its token, which is never shown back, and
 * without the single project the settings empty when they list the projects; the team's calendar by which it is; where
 * problems go as the server keeps it.
 */
function comparable(setup: WorkspaceSetup): Record<string, string> {
  const { token: _token, project: _project, ...jira } = setup.jira;
  const teamCalendar = calendarChosen(setup.teamCalendar);
  const parts = { ...setup, jira, teamCalendar, problems: problemsAsked(setup.problems) };
  return Object.fromEntries(Object.entries(parts).map(([part, value]) => [part, canonical(value)]));
}

/**
 * The parts of a saved setup whose change Vikha does not keep, in the window's order; none when it keeps all.
 *
 * @remarks
 * What is kept is what the window would show after the save: the server's parts as it takes them, the page's own.
 */
export function unkeptParts(next: WorkspaceSetup, view: WorkspaceView): string[] {
  const after = setupOf(viewAfter(view, changeOf(next, view)), keptOf(next));
  const [asked, kept] = [comparable(next), comparable(after)];
  const parts = [...new Set([...Object.keys(kept), ...Object.keys(asked)])];
  return parts.filter((part) => asked[part] !== kept[part]);
}

/** The parts the copy's environment sets that the change asks to set otherwise, in the window's order. */
export function fixedTouched(change: WorkspaceChange, view: WorkspaceView): FixedPart[] {
  const running = changeOf(setupOf(view, null), view);
  return view.fixed.filter((part) => askedOf(change, part) !== askedOf(running, part));
}

/** A field of a value read back from the shared settings, or undefined when the value is no object. */
function partOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined;
}

/** The kept part as read back from the shared settings, each field only when it is what the page keeps; null: none. */
export function keptSetupOf(value: unknown): KeptSetup | null {
  if (typeof value !== 'object' || value === null) return null;
  const [currency, logKeep] = [partOf(value, 'currency'), partOf(value, 'logKeep')];
  const on = partOf(partOf(value, 'fireflies'), 'on');
  const keep = LOG_KEEPS.find((one) => one === logKeep);
  return {
    ...(typeof currency === 'string' ? { currency } : {}),
    ...(keep === undefined ? {} : { logKeep: keep }),
    ...(typeof on === 'boolean' ? { fireflies: { on } } : {}),
  };
}
