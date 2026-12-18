// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings window: the copy's real values, with the parts the page keeps itself over them.
 *
 * @remarks
 * The server runs on the name, the tracker, its fields and statuses, the team, the calendar, the priorities page and
 * the time zone; the window shows them as they are. The page keeps for everyone, in the shared settings, the parts the
 * server does not run on: the currency, the holidays' country, how long the log keeps, whether people may connect a
 * transcript source. Any other change is not kept yet, and a save that makes one is refused with the parts named,
 * rather than shown as saved and lost.
 *
 * @knownIssue scope - the name, the tracker, its fields and statuses, the team, the calendar, the time zone, the AI,
 * the automations and the other connectors are shown and not saved from the window until each has its own task.
 */
import type { TaskStatus, WorkspaceView } from '@vikha/domain';
import type { GanttTask, WorkspaceSetup } from '../../../design-system/index.d.ts';
import { canonical } from '../domain/canonical.ts';

/** The parts of the setup the page keeps itself, in the shared settings. */
export type KeptSetup = Partial<Pick<WorkspaceSetup, 'currency' | 'holidays' | 'logKeep' | 'fireflies'>>;

/** How long the log may keep its entries. */
const LOG_KEEPS: readonly NonNullable<WorkspaceSetup['logKeep']>[] = ['90', '365', '1095', 'forever'];

/** The board's column each of the chart's statuses is shown in. */
const COLUMNS: Readonly<Record<TaskStatus, GanttTask['status']>> = {
  'To Do': 'todo',
  'In Progress': 'progress',
  'In Review': 'progress',
  Blocked: 'blocked',
  Done: 'done',
  Canceled: 'canceled',
};

/** The tracker's statuses as the board's columns; none when the tracker's usual ones are read. */
function columnsOf(statuses: WorkspaceView['tracker']['statuses']): WorkspaceSetup['statuses'] {
  return Object.fromEntries(Object.entries(statuses ?? {}).map(([name, status]) => [name, COLUMNS[status]]));
}

/** The setup the window shows: the copy's real values, the page's own parts kept over their defaults. */
export function setupOf(view: WorkspaceView, kept: KeptSetup | null): WorkspaceSetup {
  const { tracker } = view;
  return {
    name: view.name,
    source: 'jira',
    jira: {
      site: tracker.site,
      email: tracker.email,
      project: tracker.project === '' ? null : tracker.project,
      tokenSet: tracker.tokenSet,
    },
    fields: { ...tracker.fields },
    statuses: columnsOf(tracker.statuses),
    team: view.team.map(({ id, name, email }) => ({ id, name, email, on: true, accounts: null })),
    calendar: view.calendar,
    priorities: tracker.prioritiesPage,
    tz: view.timezone,
    currency: 'USD',
    holidays: 'none',
    github: { on: false, repos: [] },
    ai: { on: false, provider: 'anthropic' },
    ...kept,
  };
}

/** The parts of a saved setup the page keeps. */
export function keptOf(next: WorkspaceSetup): KeptSetup {
  return {
    currency: next.currency,
    holidays: next.holidays,
    ...(next.logKeep === undefined ? {} : { logKeep: next.logKeep }),
    ...(next.fireflies === undefined ? {} : { fireflies: { on: next.fireflies.on } }),
  };
}

/** The setup's parts as text, compared one by one: the tracker without a token left empty. */
function comparable(setup: WorkspaceSetup): Record<string, string> {
  const { token, ...jira } = setup.jira;
  const shown = { ...setup, jira: [undefined, ''].includes(token) ? jira : setup.jira };
  return Object.fromEntries(Object.entries(shown).map(([part, value]) => [part, canonical(value)]));
}

/** The parts of a saved setup whose change the page does not keep, in the window's order; none when it keeps all. */
export function unkeptParts(next: WorkspaceSetup, view: WorkspaceView): string[] {
  const [asked, kept] = [comparable(next), comparable(setupOf(view, keptOf(next)))];
  const parts = [...new Set([...Object.keys(kept), ...Object.keys(asked)])];
  return parts.filter((part) => asked[part] !== kept[part]);
}

/** A field of a value read back from the shared settings, or undefined when the value is no object. */
function partOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined;
}

/** The kept part as read back from the shared settings, each field only when it is what the page keeps; null: none. */
export function keptSetupOf(value: unknown): KeptSetup | null {
  if (typeof value !== 'object' || value === null) return null;
  const [currency, holidays, logKeep] = [
    partOf(value, 'currency'),
    partOf(value, 'holidays'),
    partOf(value, 'logKeep'),
  ];
  const on = partOf(partOf(value, 'fireflies'), 'on');
  const keep = LOG_KEEPS.find((one) => one === logKeep);
  return {
    ...(typeof currency === 'string' ? { currency } : {}),
    ...(typeof holidays === 'string' ? { holidays } : {}),
    ...(keep === undefined ? {} : { logKeep: keep }),
    ...(typeof on === 'boolean' ? { fireflies: { on } } : {}),
  };
}
