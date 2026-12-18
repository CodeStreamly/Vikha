// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * When releases came out, in the team's time zone: the moment the registry gives, kept, as a minute of the team's day.
 *
 * @remarks
 * A release's moment never changes, so one read is kept for good; a failure is kept a minute, as the list of
 * releases' is (`KEPT.failed`), so Settings does not ask the registry again on every look.
 */
import type { ReleaseTimes } from '../application/ports.ts';
import { KEPT } from './registry.ts';
import { minuteIn } from './zone.ts';

/** Where the moments come from: when a release's image was created (RFC 3339), null when it does not say. */
interface ReleaseMoments {
  createdAt(version: string): Promise<string | null>;
}

/** A moment asked, and until when it is kept (for good once read). */
interface Kept {
  readonly answer: Promise<string | null>;
  until: number;
}

/** The minute of the team's day a moment is (RFC 3339); null for none, or for a moment that is no moment. */
function minuteOf(moment: string | null, zone: string): string | null {
  const date = moment === null ? null : new Date(moment);
  return date === null || Number.isNaN(date.getTime()) ? null : minuteIn(date, zone);
}

/** When releases came out, read once each from the moments and said in the team's time zone. */
export class KeptReleaseTimes implements ReleaseTimes {
  readonly #moments: ReleaseMoments;
  readonly #zoned: { zone(): string };
  readonly #now: () => number;
  readonly #kept = new Map<string, Kept>();

  /** The moments of these releases, in the zone `zoned` says at each answer; `now` is the clock in milliseconds (Date.now by default). */
  constructor(moments: ReleaseMoments, zoned: { zone(): string }, now: () => number = Date.now) {
    this.#moments = moments;
    this.#zoned = zoned;
    this.#now = now;
  }

  /** When the release came out, to the minute in the team's zone; null when it is not said. */
  async releasedAt(version: string): Promise<string | null> {
    return minuteOf(await this.#moment(version), this.#zoned.zone());
  }

  /** The kept moment or failure while it is kept, else the moments asked again. */
  #moment(version: string): Promise<string | null> {
    const now = this.#now();
    const kept = this.#kept.get(version);
    if (kept !== undefined && now < kept.until) return kept.answer;
    const entry = { until: now + KEPT.failed };
    const answer = this.#moments.createdAt(version).then((moment) => {
      entry.until = Number.POSITIVE_INFINITY;
      return moment;
    });
    this.#kept.set(version, Object.assign(entry, { answer }));
    return answer;
  }
}
