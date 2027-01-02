// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The right each closed route takes, as the rights guard (`rights.ts`) judges it.
 *
 * @security a route that writes and is not named here asks only for a place in the workspace
 */
import {
  OF_COSTS,
  MONEY_SEEN,
  OF_PAYMENTS,
  OF_PEOPLE,
  OF_SETTINGS,
  OF_TASKS,
  ROLES_SAVED,
  type Need,
} from '../domain/needs.ts';
import type { Ctx } from './answering.ts';

/** A route that takes a right: its method, its path, the right. */
interface Closed {
  readonly method: string;
  readonly path: RegExp;
  readonly need: Need;
  /** What the page knows the refusal by; absent where the words say it all. */
  readonly kind?: 'elsewhere';
  /** What it does to the whole copy, as its refusal names it; absent for a route of one workspace. */
  readonly copys?: string;
  /** That it takes the data of every workspace, so the copy's owner is asked for on its own machine too. */
  readonly isAll?: true;
}

/** What each route needs; a closed route not named here needs only to be in the workspace, its answer narrowed to them. */
const NEEDS: readonly Closed[] = [
  { method: 'POST', path: /^\/api\/problems\/marks$/, need: OF_TASKS.changed },
  { method: 'POST', path: /^\/api\/people\/[^/]+\/card$/, need: OF_PEOPLE.carded },
  { method: 'PUT', path: /^\/api\/notes$/, need: OF_PEOPLE.seen },
  { method: 'PUT', path: /^\/api\/settings$/, need: OF_SETTINGS.changed },
  { method: 'GET', path: /^\/api\/workspace$/, need: OF_SETTINGS.seen },
  { method: 'PUT', path: /^\/api\/workspace$/, need: OF_SETTINGS.changed },
  { method: 'POST', path: /^\/api\/workspace\/tracker$/, need: OF_SETTINGS.changed },
  { method: 'POST', path: /^\/api\/workspace\/work$/, need: OF_SETTINGS.changed, kind: 'elsewhere' },
  { method: '*', path: /^\/api\/workspace\/calendar$/, need: OF_SETTINGS.changed },
  { method: 'GET', path: /^\/api\/rates$/, need: MONEY_SEEN },
  { method: 'POST', path: /^\/api\/payments$/, need: OF_PAYMENTS.added },
  { method: 'POST', path: /^\/api\/payments\//, need: OF_PAYMENTS.saved },
  { method: 'POST', path: /^\/api\/costs$/, need: OF_COSTS.saved },
  { method: 'POST', path: /^\/api\/tasks$/, need: OF_TASKS.added },
  { method: 'POST', path: /^\/api\/tasks\//, need: OF_TASKS.changed },
  { method: 'POST', path: /^\/api\/task-links(?:\/|$)/, need: OF_TASKS.changed },
  { method: 'POST', path: /^\/api\/updates$/, need: OF_SETTINGS.changed, copys: 'starts an update' },
  { method: 'POST', path: /^\/api\/updates\/check$/, need: OF_SETTINGS.changed, copys: 'asks for new releases' },
  { method: 'PUT', path: /^\/api\/updates\/channel$/, need: OF_SETTINGS.changed, copys: 'changes the update channel' },
  {
    ...{ method: 'PUT', path: /^\/api\/updates\/night$/, need: OF_SETTINGS.changed },
    copys: 'turns the night updates on or off',
  },
  ...['POST', 'PUT'].map((method) => ({
    ...{ method, path: /^\/api\/backup$/, need: OF_SETTINGS.changed },
    ...({ copys: 'saves all of its data', isAll: true } as const),
  })),
  { method: 'GET', path: /^\/api\/members$/, need: OF_PEOPLE.listed },
  { method: 'PUT', path: /^\/api\/members$/, need: OF_PEOPLE.roles },
  { method: 'POST', path: /^\/api\/invitations$/, need: OF_PEOPLE.added },
  { method: 'POST', path: /^\/api\/workspace\/roles$/, need: ROLES_SAVED },
];

/** The closed route the request is for, by its method and its path as the router matches it; none for one not named. */
export function closedFor(c: Ctx): Closed | undefined {
  return NEEDS.find((one) => (one.method === '*' || one.method === c.req.method) && one.path.test(c.req.path));
}
