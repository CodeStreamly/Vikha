// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the use cases of time off need from outside: the time off a workspace keeps. */
import type { KeptTimeOff } from '@vikha/domain';
import type { MovedTimeOff } from '../domain/keepingTimeOff.ts';
import type { Opened } from './paymentPorts.ts';

/** The time off of a workspace, each with its history; none is ever deleted by hand. */
export interface TimeOffStore {
  /** All of it, whatever it came to, by its first day and person. */
  all(): Promise<readonly KeptTimeOff[]>;
  /** Keep time off that begins, with the first line of its history; returns it with the id it is given. */
  add(begun: MovedTimeOff): Promise<KeptTimeOff>;
  /**
   * Keep the time off as `move` makes it of the one kept now, with the line at the end of its history.
   *
   * @throws ConflictError when it is no longer at the version it was opened on, or no longer kept; whatever `move`
   * throws. Then nothing is kept.
   */
  move(opened: Opened, move: (held: KeptTimeOff) => MovedTimeOff): Promise<KeptTimeOff>;
}
