// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Two people saving the same record (optimistic locking).
 *
 * @remarks
 * A save carries the version of the record it was opened on. A payment's and a procurement's version is the length
 * of its log, which only grows; the shared settings carry a number raised on every save. A save on any other version
 * is refused with what changed since, so nobody's change is overwritten without a word.
 */
import type { LogEntry, Settings } from '@vikha/domain';

/** A save sent on a version the record no longer has; the message says what changed and is shown to the person. */
export class ConflictError extends Error {
  /** The error's name, as reports show it. */
  override readonly name = 'ConflictError';
}

/** The settings as kept, with their version. */
export interface KeptSettings {
  readonly settings: Settings;
  readonly version: number;
}

/** What to do after a refusal. */
const AGAIN = 'Reload the page and enter your change again.';

/**
 * Refuse a save opened on version `seen` of a record whose log is `log`.
 *
 * @remarks
 * What changed is told only of money received: any other line may name a project the person saving does not see, and
 * the history they reload tells what they may know.
 *
 * @throws ConflictError naming each change made since (when and who, for money received also what), oldest first.
 */
export function unchangedSince(log: readonly LogEntry<string>[], seen: number, noun: string): void {
  if (log.length === seen) return;
  const since = log.slice(seen).map(({ at, by, action, summary }) => {
    return action.startsWith('receipt.') ? `${at} ${by} - ${summary}` : `${at} ${by}`;
  });
  const what = since.length === 0 ? '' : `: ${since.join('; ')}`;
  throw new ConflictError(`This ${noun} changed since you opened it${what}. ${AGAIN}`);
}

/**
 * Refuse settings sent on version `seen` (null: read before anyone saved any) when the kept ones are at another.
 *
 * @throws ConflictError naming the fields whose kept value differs from the one sent.
 */
export function settingsUnchanged(kept: KeptSettings | null, seen: number | null, sent: Settings): void {
  if ((kept?.version ?? null) === seen) return;
  const stored = kept?.settings ?? {};
  const fields = [...new Set([...Object.keys(stored), ...Object.keys(sent)])]
    .filter((key) => JSON.stringify(stored[key]) !== JSON.stringify(sent[key]))
    .sort();
  const what = kept === null || fields.length === 0 ? '' : `; these differ now: ${fields.join(', ')}`;
  throw new ConflictError(
    `The settings changed since this page read them${what}. Reload the page and set yours again.`,
  );
}
