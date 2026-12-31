// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What leaves a workspace with the example it started from (`domain/example.ts`), and the line of its history that
 * says so.
 *
 * @remarks
 * The example's own records are told from a person's by what put them in, never by who: the owner sits in the seat the
 * example's changes are made from. A payment is the example's when the invented studio names its id; a payment added on
 * the page, a procurement and a decision about a problem, when it was recorded for one of the example's reasons; time
 * off, when it was asked for with one of them; a person's card, when it was first filled in with one, and a project
 * kept in Vikha alone, when it was made with one; a member, when the studio names their email; a status or a type, by a
 * mark its row has from the day the example added it until a person changes it. Such a type goes first, then such a
 * status, unless a type that is left names it or work could not start or finish without it. Its tasks and their
 * projects are kept nowhere: they go with the workspace's origin. A record of the example goes with whatever people
 * changed in it: it hangs on projects and people that are no more, and a payment kept could never be deleted. The page
 * says so before it asks. A record a person added stays as it is.
 */
import { dayNumber, isoDay } from '@vikha/domain';
import { EXAMPLE_REASON } from './exampleReasons.ts';
import type { DemoContent } from './demoPorts.ts';
import type { WorkspaceEntry } from './workspacePorts.ts';

/** Who deletes the example, today and the day it was caught up to, when it was, `YYYY-MM-DD`. */
interface Leaving {
  readonly by: string;
  readonly today: string;
  readonly caughtUpTo: string | undefined;
}

/** The example deleted, as the workspace's history keeps it, with the rows of its records that go. */
export function exampleLeaving(content: DemoContent, { by, today, caughtUpTo }: Leaving): WorkspaceEntry {
  const upTo = isoDay(Math.max(dayNumber(today), dayNumber(caughtUpTo ?? today)));
  const { payments } = content.events({ after: null, upTo }).payments;
  const gone = {
    payments: payments.map(({ id }) => id),
    members: content.members(upTo).map(({ email }) => email.toLowerCase()),
    recorded: { by: content.seat, reason: EXAMPLE_REASON },
  };
  const summary = 'Deleted the example the workspace started from, with the changes made to it';
  return { by: by.toLowerCase(), comment: '', summary, gone };
}
