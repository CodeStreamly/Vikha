// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Connecting the team's calendar (#427): a person sends their browser to the calendar service, the account they choose
 * there lets Vikha in, and what it gave waits for them to save the settings.
 *
 * @remarks
 * Everything here is held in memory: a connecting begun waits ten minutes for its answer and what an account gave half
 * an hour for the save, so a restart costs the person one more click and an unsaved key is never written anywhere.
 *
 * @security the account's key - held for whoever began, in the workspace they began in; nobody else is told of it or
 *   saves with it
 */
import type { OfferedCalendar, OfferedCalendars } from '@vikha/domain';
import type { CalendarGrant } from '../domain/connectedCalendar.ts';
import type { CalendarAccounts, CalendarRefused, CalendarsGiven, ErrorReporter, Moment, Secrets } from './ports.ts';
import type { SignInProof } from './signInPorts.ts';
import { WAITS } from './signInReturns.ts';
import type { TimeOffCalendar } from './timeOffPorts.ts';

/** How long what an account gave waits for the settings to be saved, in seconds. */
const HELD = 30 * 60;

/** Who connects a calendar: the workspace it is for (undefined: the copy holds none), and the person by their email in lower case. */
export interface Connector {
  readonly workspace: string | undefined;
  readonly email: string;
}

/** A connecting begun: whose, with which service, what proves its answer, and the second it was begun at. */
interface Begun {
  readonly who: Connector;
  readonly accounts: CalendarAccounts;
  readonly proof: SignInProof;
  readonly at: number;
}

/** What came of a connecting, held until this second. */
interface Held {
  readonly accounts: CalendarAccounts;
  readonly given: CalendarsGiven;
  readonly until: number;
}

/** What the browser brought back: the code, or why there is none. */
export interface CameBack {
  readonly code?: string | undefined;
  readonly error?: string | undefined;
}

/** What it is told by: the secrets the proofs are made of, now, and where a failure goes. */
interface ConnectingDeps {
  readonly secrets: Secrets;
  readonly moment: Moment;
  readonly reporter: ErrorReporter;
}

/** How a calendar offered is looked into: the time zone of its days, and how much time off its first reading begins. */
interface Counting {
  readonly zone: string;
  readonly begins: (calendar: TimeOffCalendar) => Promise<number>;
}

/** What is offered to the person who let the account in, or why nothing is. */
export type Offered = { readonly ok: true; readonly offered: OfferedCalendars } | CalendarRefused;

/** The account closed the door, or there was no answer to read. */
const CANCELLED: CalendarRefused = { ok: false, why: 'cancelled', reason: 'The account did not let Vikha in' };

/** The service could not be asked; why is reported. */
const FAILED: CalendarRefused = {
  ok: false,
  why: 'failed',
  reason: 'The calendar service did not answer; connect the calendar again',
};

/** The account has nothing Vikha could read. */
export const NO_CALENDARS: CalendarRefused = {
  ok: false,
  why: 'noCalendars',
  reason: 'This account has no calendar whose events Vikha may read; choose another account',
};

/** The one a connecting is held for, as a key. */
function keyOf({ workspace, email }: Connector): string {
  return JSON.stringify([workspace, email]);
}

/** The calendars being connected on this copy, in all its workspaces. */
export class CalendarConnecting {
  readonly #deps: ConnectingDeps;
  readonly #begun = new Map<string, Begun>();
  readonly #held = new Map<string, Held>();

  /** Nothing begun yet. */
  constructor(deps: ConnectingDeps) {
    this.#deps = deps;
  }

  /** Begin: where the browser goes, and the state it brings back to the address `back`; what waited before is dropped. */
  begin(who: Connector, accounts: CalendarAccounts, back: string): { readonly url: string; readonly state: string } {
    const { secrets, moment } = this.#deps;
    this.forget(who);
    const [verifier, secret, nonce] = [secrets.secret(), secrets.secret(), secrets.secret()];
    const state = accounts.returns.state(secret, back);
    this.#begun.set(state, { who, accounts, proof: { verifier, state, nonce }, at: moment.seconds() });
    return { url: accounts.startUrl({ challenge: secrets.challenge(verifier), state, nonce }), state };
  }

  /** What was begun too long ago, and what waited for a save too long, forgotten. */
  #sweep(): void {
    const now = this.#deps.moment.seconds();
    for (const [state, { at }] of this.#begun) if (now - at > WAITS) this.#begun.delete(state);
    for (const [who, { until }] of this.#held) if (now > until) this.#held.delete(who);
  }

  /** The answer that came for this state: what the account gave, or why nothing, held for whoever began; once only. */
  async finish(state: string, came: CameBack): Promise<void> {
    this.#sweep();
    const begun = this.#begun.get(state);
    if (begun === undefined) return;
    this.#begun.delete(state);
    const given = await this.#given(begun, came);
    const until = this.#deps.moment.seconds() + HELD;
    this.#held.set(keyOf(begun.who), { accounts: begun.accounts, given, until });
  }

  /** What the account gave for the answer; a service that cannot be asked is reported and refuses. */
  async #given({ accounts, proof }: Begun, { code, error }: CameBack): Promise<CalendarsGiven> {
    if (code === undefined || error !== undefined) return CANCELLED;
    try {
      return await accounts.given({ code, state: proof.state, back: accounts.returns.registered() }, proof);
    } catch (failure: unknown) {
      this.#deps.reporter.report(failure, { action: "connect the team's calendar" });
      return FAILED;
    }
  }

  /** What is held for this person; undefined when nothing is, or it waited too long. */
  #heldFor(who: Connector): Held | undefined {
    this.#sweep();
    return this.#held.get(keyOf(who));
  }

  /** The account's calendars Vikha can read, each with what its first reading begins; null when nothing is held. */
  async offered(who: Connector, { zone, begins }: Counting): Promise<Offered | null> {
    const held = this.#heldFor(who);
    if (held === undefined) return null;
    if (!held.given.ok) return held.given;
    const { account, key, calendars } = held.given.grant;
    const counted = calendars.map(async (calendar): Promise<OfferedCalendar[]> => {
      try {
        return [{ ...calendar, events: await begins(held.accounts.opened(key, calendar.id, zone)) }];
      } catch (failure: unknown) {
        this.#deps.reporter.report(failure, { action: 'look into a calendar offered' });
        return [];
      }
    });
    const readable = (await Promise.all(counted)).flat();
    return readable.length === 0 ? NO_CALENDARS : { ok: true, offered: { account, calendars: readable } };
  }

  /** What the account gave this person, for their save of the settings; null when nothing waits for it. */
  given(who: Connector): CalendarGrant | null {
    const held = this.#heldFor(who);
    return held?.given.ok === true ? held.given.grant : null;
  }

  /** Hold nothing for this person any more: the settings were saved. */
  forget(who: Connector): void {
    this.#held.delete(keyOf(who));
  }
}
