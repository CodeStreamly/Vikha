// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The page's test data for the workspace's settings window, invented: Acme's workspace as the server answers it. */
import type {
  OfferedCalendars,
  TeamCalendar,
  TrackerSeen,
  WorkspaceChange,
  WorkspaceProblems,
  WorkspaceView,
} from '@vikha/domain';
import type { GanttAutomation } from '../../design-system/index.d.ts';
import type { ProblemsSource } from '../src/application/problems.ts';
import type { KeptSetup } from '../src/application/setupParts.ts';

/** The server's answers to where problems go, one per read: a choice, or the failure it rejects with. */
export function fakeProblems(...answers: (WorkspaceProblems | Error)[]): ProblemsSource {
  return {
    read: () => {
      const answer = answers.shift() ?? new Error('unused');
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
    },
  };
}

/**
 * Acme's workspace as the copy runs on it: its tracker at acme.example with a token set, a calendar, Kyiv's time and
 * Dana on the team, no AI or automation saved, problems going to Vikha's developers, nothing set by the environment, no
 * example in it; Poland's public holidays, Epiphany of 2027 worked on and the Saturday before it off for everyone;
 * `over` changes some of it.
 */
export function makeWorkspaceView(over: Partial<WorkspaceView> = {}): WorkspaceView {
  return {
    name: 'Acme',
    tracker: {
      site: 'https://acme.example',
      email: 'pm@acme.example',
      projects: ['ACME'],
      prioritiesPage: '42',
      tokenSet: true,
      fields: null,
      statuses: null,
    },
    ...{ calendar: 'time-off@acme.example', teamCalendar: null, connectsCalendar: false },
    timezone: 'Europe/Kyiv',
    holidays: { country: 'PL', off: ['2027-01-06'], own: [{ date: '2027-01-02', name: 'Bridge day' }] },
    team: [{ id: 'dev-1', name: 'Dana', email: 'dana@acme.example' }],
    ai: null,
    automations: [],
    problems: { to: 'github' },
    logo: null,
    address: 'acme',
    fixed: [],
    example: false,
    ...over,
  };
}

/** What a tracker says of Pat's account: Acme's website and Lumen Works's app are its projects. */
export function makeTrackerSeen(over: Partial<TrackerSeen> = {}): TrackerSeen {
  const projects = [
    { key: 'ACME', name: 'Acme Website' },
    { key: 'LUM', name: 'Lumen App' },
  ];
  return { who: 'Pat Lee', projects, ...over };
}

/** An icon as the settings page cuts it: a picture's address. */
export function makeIcon(): string {
  return 'data:image/png;base64,iVBORw0KGgo=';
}

/** The parts of the setup the page keeps, each set: euros, a year of log, Fireflies on. */
export function makeKeptSetup(over: KeptSetup = {}): KeptSetup {
  return { currency: 'EUR', logKeep: '365', fireflies: { on: true }, ...over };
}

/** A daily digest in the app for every project, switched on; `over` changes some of it. */
export function makeAutomation(over: Partial<GanttAutomation> = {}): GanttAutomation {
  return {
    id: null,
    template: null,
    on: true,
    trigger: 'daily',
    kind: null,
    project: null,
    action: 'digest',
    channel: 'inapp',
    ...over,
  };
}

/** A save that renames Acme's workspace to Lumen Works and moves it to Warsaw's time, the rest as it runs. */
export function makeWorkspaceChange(over: Partial<WorkspaceChange> = {}): WorkspaceChange {
  const { tracker: shown, holidays } = makeWorkspaceView();
  const { site, email, projects, prioritiesPage, fields, statuses } = shown;
  const tracker = { site, email, projects, prioritiesPage, fields, statuses };
  const calendars = { calendar: 'time-off@acme.example', teamCalendar: null };
  const kept = { ...calendars, ai: null, automations: [], problems: { to: 'github' } as const };
  return {
    name: 'Lumen Works',
    logo: null,
    address: null,
    tracker,
    token: null,
    timezone: 'Europe/Warsaw',
    holidays,
    ...kept,
    ...over,
  };
}

/** Dana's account connected, its calendar «Time off» chosen and read at 14:05 on 3 Dec; `over` changes some of it. */
export function makeTeamCalendar(over: Partial<TeamCalendar> = {}): TeamCalendar {
  const calendars = [
    { id: 'team-calendar', name: 'Time off', right: 'write' as const },
    { id: 'holidays', name: 'Holidays', right: 'read' as const },
  ];
  const read = { syncedAt: '2026-12-03T14:05', why: null, unwritten: 0 };
  return { account: 'dana@acme.example', id: 'team-calendar', calendars, ...read, ...over };
}

/** What Dana's account offers once it let Vikha in: both its calendars, with how much time off each would begin. */
export function makeOffered(): OfferedCalendars {
  const { account, calendars } = makeTeamCalendar();
  return { account, calendars: calendars.map((calendar) => ({ ...calendar, events: 4 })) };
}
