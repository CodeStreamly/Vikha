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

/** GanttApp's save of time off. */
type OnTimeOffSave = NonNullable<GanttAppProps['onTimeOffSave']>;

/**
 * Time off as the window hands it back, with the history it was opened with.
 *
 * @remarks
 * The design system's contract types that history as a payment's, whose actions are others, so it is counted here and
 * read by nobody.
 */
type WindowTimeOff = Omit<Parameters<OnTimeOffSave>[0], 'log'> & { readonly log?: readonly unknown[] };

/** Time off as kept; its history comes with it, untyped for the same reason. */
export type SavedTimeOff = Omit<KeptTimeOff, 'log'>;

/** The change as the window sends it: who, why and in words what. */
export type WindowTimeOffChange = Parameters<OnTimeOffSave>[1];

/** Where time off is kept. */
export interface TimeOffStore {
  /** Keep what the change makes of the time off; resolves to it as kept, rejects with the reason to show. */
  save(off: WindowTimeOff, change: WindowTimeOffChange): Promise<SavedTimeOff>;
}
