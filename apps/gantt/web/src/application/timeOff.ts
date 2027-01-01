// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Keeping time off: the save of its window (GanttApp's onTimeOffSave), for a person asking for their own and for one who
 * may edit time off.
 *
 * @remarks
 * Where the time off stands, who decided and when are the server's to say: the window works them out for itself, and
 * the record that comes back takes the place of its own.
 */
import type { KeptTimeOff } from '@vikha/domain';
import type { GanttAppProps } from '../../../design-system/index.d.ts';
import { ComingLaterError } from './comingLater.ts';

/** GanttApp's save of time off. */
type OnTimeOffSave = NonNullable<GanttAppProps['onTimeOffSave']>;

/**
 * Time off as the window hands it back, with the history it was opened with.
 *
 * @remarks
 * The design system's contract types that history as a payment's, whose actions are others, so it is counted here and
 * read by nobody.
 */
export type WindowTimeOff = Omit<Parameters<OnTimeOffSave>[0], 'log'> & { readonly log?: readonly unknown[] };

/** Time off as kept; its history comes with it, untyped for the same reason. */
export type SavedTimeOff = Omit<KeptTimeOff, 'log'>;

/** The change as the window sends it: who, why and in words what. */
export type WindowTimeOffChange = Parameters<OnTimeOffSave>[1];

/** Time off whose last day is named: no other is kept. */
type DatedTimeOff = WindowTimeOff & { readonly to: string };

/** Where time off is kept. */
export interface TimeOffStore {
  /** Keep what the change makes of the time off; resolves to it as kept, rejects with the reason to show. */
  save(off: DatedTimeOff, change: WindowTimeOffChange): Promise<SavedTimeOff>;
}

/** Time off sent with no last day; by its `field` the window says so at that day. */
class NoLastDayError extends Error {
  override readonly name = 'NoLastDayError';
  readonly field = 'to';
}

/** Why time off with no last day is not kept. */
const NO_LAST_DAY = 'Name the last day: Vikha keeps no time off without one yet';

/** Why a person's own approved leave is not changed. */
const NO_OWN_CHANGE = 'Vikha cannot change approved leave of your own yet: withdraw it and ask again';

/** Whether the last day of the time off is named. */
function isDated(off: WindowTimeOff): off is DatedTimeOff {
  return off.to !== null;
}

/** Whether the change is a person's own of leave that was approved when they read it. */
function changesOwnApproved({ person }: WindowTimeOff, { action, by, seen }: WindowTimeOffChange): boolean {
  return action === 'timeOff.edit' && person === by && seen?.state === 'approved';
}

/**
 * Keep time off as its window hands it back; resolves to it as kept.
 *
 * @remarks
 * What Vikha cannot keep yet is refused before the store is asked, a person's own approved leave first: what they would
 * be told of its days is of no use to them.
 *
 * @throws ComingLaterError when a person changes their own approved leave
 * @throws NoLastDayError when no last day is named
 *
 * @knownIssue scope - a person cannot change their own approved leave, nor leave its last day open (VH-794)
 */
export async function saveTimeOff(
  store: TimeOffStore,
  off: WindowTimeOff,
  change: WindowTimeOffChange,
): Promise<SavedTimeOff> {
  if (changesOwnApproved(off, change)) throw new ComingLaterError(NO_OWN_CHANGE);
  if (!isDated(off)) throw new NoLastDayError(NO_LAST_DAY);
  return await store.save(off, change);
}
