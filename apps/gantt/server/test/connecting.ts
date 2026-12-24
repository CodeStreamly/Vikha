// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Connecting the team's calendar in memory (#427): the accounts let in with the copy's client `client-1`, their
 * calendars and events, and a copy's workspace reading the one it keeps connected.
 *
 * @remarks
 * Dana lets her account in: it may write «Team time off» (`team-calendar`) and only read «Holidays» (`holidays`), and
 * neither holds an event. Pinned by `test/smoke/connectingFactories.test.ts`.
 */
import type { AccountCalendar } from '@vikha/domain';
import { CalendarConnecting } from '../src/application/calendarConnecting.ts';
import type { CalendarSources } from '../src/application/calendarReading.ts';
import { connectedCalendar } from '../src/application/connectedCalendar.ts';
import type { CalendarParts } from '../src/application/copyParts.ts';
import type { CalendarAccounts, CalendarsGiven, ErrorReporter, TimeOffCalendar } from '../src/application/ports.ts';
import type { SignInAnswer, SignInAsked, SignInProof } from '../src/application/signInPorts.ts';
import type { CopyWorkspace } from '../src/application/workspace.ts';
import { WorkspaceCalendar } from '../src/application/workspaceCalendar.ts';
import { keptCalendar, type CalendarGrant } from '../src/domain/connectedCalendar.ts';
import type { EventChange } from '../src/domain/shownTimeOff.ts';
import type { TimeOff } from '../src/domain/timeOff.ts';
import type { ConnectedCalendar, Workspace } from '../src/domain/workspace.ts';
import { CountingSecrets, StoppedMoment } from './access.ts';
import { makeCalendarSources, MemoryTakenEvents } from './calendars.ts';
import { makeEmail } from './factories.ts';
import { makeReturns, NOW } from './ownSignIn.ts';
import type { MemoryTimeOff } from './timeOff.ts';

/** The calendar the team's time off is in, which its account may write. */
export function makeAccountCalendar(over: Partial<AccountCalendar> = {}): AccountCalendar {
  return { id: 'team-calendar', name: 'Team time off', right: 'write', ...over };
}

/** What Dana's account gave: its two calendars, and its key. */
export function makeCalendarGrant(over: Partial<CalendarGrant> = {}): CalendarGrant {
  const holidays = makeAccountCalendar({ id: 'holidays', name: 'Holidays', right: 'read' });
  return {
    account: makeEmail(),
    client: 'client-1',
    key: 'key-1',
    calendars: [makeAccountCalendar(), holidays],
    ...over,
  };
}

/** The team's calendar as Dana connected it. */
export function makeConnected(over: Partial<ConnectedCalendar> = {}): ConnectedCalendar {
  const { account, client, calendars } = makeCalendarGrant();
  return { account, client, calendars, id: 'team-calendar', by: makeEmail(), ...over };
}

/** The calendar service in memory. */
export class MemoryAccounts implements CalendarAccounts {
  readonly client: string;
  readonly returns = makeReturns();
  /** What each connecting was begun with. */
  readonly begun: SignInAsked[] = [];
  /** Each answer brought back, and what proved it. */
  readonly answered: (readonly [SignInAnswer, SignInProof])[] = [];
  /** What the account gives; an error: the service does not answer. */
  gives: CalendarsGiven | Error = { ok: true, grant: makeCalendarGrant() };
  /** The events of each calendar, by its id; one that is not here does not answer. */
  readonly holds = new Map<string, readonly TimeOff[]>([
    ['team-calendar', []],
    ['holidays', []],
  ]);
  /** The key, the calendar and the zone of each calendar opened. */
  readonly opens: (readonly [string, string, string])[] = [];
  /** Each change asked for, with the calendar it was asked of; all are made, and none is seen in the events. */
  readonly changes: (readonly [string, EventChange])[] = [];

  /** Asked with the client of this id. */
  constructor(client = 'client-1') {
    this.client = client;
  }

  /** The service's page, carrying the state. */
  startUrl(asked: SignInAsked): string {
    this.begun.push(asked);
    return `https://calendars.acme.example/let-in?${new URLSearchParams({ client: this.client, state: asked.state }).toString()}`;
  }

  /** What the account gives. */
  given(answer: SignInAnswer, proof: SignInProof): Promise<CalendarsGiven> {
    this.answered.push([answer, proof]);
    return this.gives instanceof Error ? Promise.reject(this.gives) : Promise.resolve(this.gives);
  }

  /** The calendar with this id. */
  opened(key: string, id: string, zone: string): Required<TimeOffCalendar> {
    this.opens.push([key, id, zone]);
    const events = this.holds.get(id);
    const answered = (): Promise<readonly TimeOff[]> =>
      events === undefined ? Promise.reject(new Error(`${id} did not answer`)) : Promise.resolve(events);
    const change = (asked: EventChange): Promise<boolean> => {
      this.changes.push([id, asked]);
      return Promise.resolve(true);
    };
    return { key: id, events: answered, change };
  }
}

/** The calendar parts of a copy in memory: the service it asks, none unless a test gives one, and what was taken in. */
export class MemoryConnecting implements CalendarParts {
  /** The service the copy asks now. */
  accounts: () => CalendarAccounts | null = () => null;
  readonly taken: MemoryTakenEvents;
  readonly #timeOff: MemoryTimeOff;

  /** Over this time off. */
  constructor(timeOff: MemoryTimeOff) {
    this.taken = new MemoryTakenEvents(timeOff);
    this.#timeOff = timeOff;
  }

  /** The calendar this workspace keeps connected, read in this zone; null without one. */
  sourcesOf(workspace: Workspace | null, zone: string): CalendarSources | null {
    const kept = workspace === null ? null : keptCalendar(workspace);
    if (kept === null) return null;
    const calendar = connectedCalendar(kept, () => this.accounts(), zone);
    return { ...makeCalendarSources(calendar, this.#timeOff), taken: this.taken };
  }
}

/** Connecting calendars to this workspace of a copy, timed by this clock. */
export function calendarOver(
  copy: CopyWorkspace,
  reporter: ErrorReporter,
  moment = new StoppedMoment(NOW),
): WorkspaceCalendar {
  return new WorkspaceCalendar(copy, new CalendarConnecting({ secrets: new CountingSecrets(), moment, reporter }));
}
