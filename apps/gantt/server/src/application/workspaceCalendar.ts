// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Connecting the calendar of the workspace the copy's workspace holds at each call (#427): begun by a person who may
 * edit its settings, offered to them, and handed to their save.
 */
import type { CalendarGrant } from '../domain/connectedCalendar.ts';
import type { CalendarConnecting, CameBack, Connector, Offered } from './calendarConnecting.ts';
import { begunBy } from './calendarReading.ts';
import type { CopyWorkspace } from './workspace.ts';

/** The calendars people connect to one of the copy's workspaces. */
export class WorkspaceCalendar {
  readonly #copy: Pick<CopyWorkspace, 'held' | 'parts'>;
  readonly #connecting: CalendarConnecting;

  /** Over this workspace of the copy, among the connectings of the whole copy. */
  constructor(copy: Pick<CopyWorkspace, 'held' | 'parts'>, connecting: CalendarConnecting) {
    this.#copy = copy;
    this.#connecting = connecting;
  }

  /** The person with this email, connecting for the workspace held now. */
  #who(email: string): Connector {
    return { workspace: this.#copy.held()?.id ?? '', email: email.toLowerCase() };
  }

  /** Begin: where the person's browser goes and the state it brings back to `back`; null when nothing can be connected here. */
  begin(email: string, back: string): { readonly url: string; readonly state: string } | null {
    const accounts = this.#copy.parts().calendars.accounts();
    return accounts === null ? null : this.#connecting.begin(this.#who(email), accounts, back);
  }

  /** The answer a browser brought for this state, whichever workspace of the copy it was begun in. */
  finish(state: string, came: CameBack): Promise<void> {
    return this.#connecting.finish(state, came);
  }

  /** What the account the person let in offers, or why nothing; null when none waits. */
  async offered(email: string): Promise<Offered | null> {
    const { plans, team, timeOff, zone, clock, calendars } = this.#copy.parts();
    const reading = { team: await team.read(), people: await plans.namedPeople(), clock };
    return this.#connecting.offered(this.#who(email), {
      zone,
      begins: (calendar) => begunBy({ calendar, taken: calendars.taken, timeOff }, reading),
    });
  }

  /** What the account the person let in gave, for their save; null when none waits. */
  given(email: string): CalendarGrant | null {
    return this.#connecting.given(this.#who(email));
  }

  /** The person's save took what was given: it waits no more. */
  saved(email: string): void {
    this.#connecting.forget(this.#who(email));
  }
}
