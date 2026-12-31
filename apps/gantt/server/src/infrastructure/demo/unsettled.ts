// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The payments the studio has not settled yet: work a client asked for on the way, and what may follow its end. */
import type { DemoContent } from '../../application/ports.ts';
import { addDays } from '../../domain/days.ts';
import { projectsUntil } from './projects.ts';

/** How many days before the demo's day the client was asked for the amount, and how many after it the payment is due. */
const [ASKED, DUE] = [9, 45];

/** How many days after the project's end its support would be paid. */
const AFTER_END = 30;

/** On this day, of the project the studio began last: an amount the client works out, and support in question. */
export function studioUnsettled(day: string): ReturnType<DemoContent['unsettled']> {
  return projectsUntil(day)
    .slice(-1)
    .flatMap(({ name: project, currency, end }) => [
      {
        ...{ project, title: 'Changes asked for during the work', currency, dueByContract: addDays(day, DUE) },
        ...{ amount: null, amountWhy: 'client', awaitedSince: addDays(day, -ASKED) },
      },
      {
        ...{ project, title: 'Support after the launch', currency, dueByContract: addDays(end, AFTER_END) },
        ...{ amount: 1200, question: { on: 'the client’s budget for the next year' } },
      },
    ]);
}
