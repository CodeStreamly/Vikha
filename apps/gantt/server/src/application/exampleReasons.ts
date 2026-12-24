// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** Why the changes of the example a workspace starts from were made, as its history says: what tells its records. */
import type { KeptTimeOff } from '@vikha/domain';
import type { DemoSpan } from './workspacePorts.ts';

/** Why the example's first changes were made. */
export const SET_UP = 'Set up with the demo';

/** Why its later changes were made, before the day it was caught up to. */
const MOVED_ON = 'The demo moved on to ';

/** Matches every reason the example's changes are made for ({@link reasonOf}), as PostgreSQL and JavaScript read it. */
export const EXAMPLE_REASON = `^(${SET_UP}|${MOVED_ON}[0-9]{4}-[0-9]{2}-[0-9]{2})$`;

/** Why the changes over this span were made. */
export function reasonOf(span: DemoSpan): string {
  return span.after === null ? SET_UP : `${MOVED_ON}${span.upTo}`;
}

/** Whether the time off is the example's: asked for with it, whatever was made of it since. */
export function isOfExample({ log }: KeptTimeOff): boolean {
  return new RegExp(EXAMPLE_REASON, 'u').test(log[0]?.comment ?? '');
}
