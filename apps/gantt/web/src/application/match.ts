// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who the person who entered is among the tracker's people (#274): asked once right after entering, changed or undone
 * later from their own menu.
 *
 * @remarks
 * A match, not a sign-in: it proves nothing and opens nothing. The server offers it only to the person who entered the
 * copy by name, and only when the copy pulls a tracker; anyone else is offered nothing.
 */
import type { TrackerPerson } from '../../../design-system/index.d.ts';
import { orReported } from './fallback.ts';
import type { ErrorReporter } from './ports.ts';

/** The tracker's people offered: its name, who the person is now, and whether to ask them right after entering. */
export interface MatchOffer {
  readonly tracker: string;
  readonly people: readonly TrackerPerson[];
  /** The tracker person the chart names them as now; null: nobody. */
  readonly current: string | null;
  /** They never said, and the team names nobody by their email. */
  readonly asks: boolean;
}

/** The server's match (`/api/match`). */
export interface MatchSource {
  /** The offer; null when there is nothing to offer this person; rejects when the server cannot be read. */
  read(): Promise<MatchOffer | null>;
  /**
   * Keep the match (null: nobody) and resolve with the offer after it; rejects with the server's refusal, or as the
   * request failed, aborted by `signal` too.
   */
  keep(person: string | null, signal?: AbortSignal): Promise<MatchOffer>;
}

/** The offer, or nothing to offer once a failure to read it is reported: the page then opens on the chart. */
export function readMatch(source: MatchSource, reporter: ErrorReporter): Promise<MatchOffer | null> {
  return orReported(() => source.read(), reporter, { action: 'read who you are in the tracker' });
}

/** Whether the page asks right after entering: there is an offer and the person was never asked. */
export function mustMatch(offer: MatchOffer | null): offer is MatchOffer {
  return offer?.asks === true;
}

/** How the person chose: the signal is aborted once they try again. */
interface Choosing {
  readonly signal: AbortSignal;
}

/**
 * The keeping of who the person is (null: nobody), then what follows; a choice taken back meanwhile is followed by
 * nothing.
 */
export function keepingMatch(
  source: Pick<MatchSource, 'keep'>,
  then: () => void,
): (person: string | null, how?: Choosing) => Promise<void> {
  return async (person, how) => {
    await source.keep(person, how?.signal);
    if (how?.signal.aborted !== true) then();
  };
}

/** «Skip for now»: keep nobody, so the person is not asked again, then go on; a failure is reported, and it goes on. */
export async function skipMatch(source: MatchSource, reporter: ErrorReporter, then: () => void): Promise<void> {
  await orReported(() => source.keep(null), reporter, { action: 'skip who you are in the tracker' });
  then();
}
