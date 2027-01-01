// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a route of the page and a tool of an agent take of whoever calls them, by the kinds of data and what is done
 * with them, and what one who lacks it is told.
 *
 * @security every route and tool - the same need for the same work, so an agent reaches what its person does
 */
import { MINE, type RoleAct, type RoleKind } from '@vikha/domain';
import type { Rights } from './rights.ts';

/** One kind of data and one thing done with it. */
type Right = readonly [kind: RoleKind, act: RoleAct];

/** What is needed: any one of these rights, on any project; and the words its refusal names it by. */
export interface Need {
  readonly by: readonly Right[];
  /** Whether it is about somebody else each time, so that a right to one's own record does not meet it. */
  readonly isOfOthers?: boolean;
  readonly told: string;
}

/** Any of these acts on the kind. */
function acts(kind: RoleKind, ...done: readonly RoleAct[]): Right[] {
  return done.map((act) => [kind, act]);
}

/**
 * Whether somebody has one of the rights needed.
 *
 * @remarks
 * What a role gives over one's own record alone meets a need, but for what everybody does with theirs: seeing one's own
 * card is no right to everybody's. One's own tasks are a right to ask, whose the task is being judged by the work.
 */
export function isMet(rights: Rights, { by, isOfOthers = false }: Need): boolean {
  const isEverybodys = ([kind, act]: Right): boolean => kind !== 'tasks' && MINE[kind]?.includes(act) === true;
  return by.some((right) => (isOfOthers || isEverybodys(right) ? rights.mayOthers(...right) : rights.may(...right)));
}

/** What is needed for one kind of money: reading it, and entering, changing, taking away or saving anything of it. */
function ofMoney(
  kind: 'payments' | 'costs',
): Readonly<Record<'seen' | 'added' | 'changed' | 'deleted' | 'saved', Need>> {
  const edited = (...done: readonly RoleAct[]): Need => ({ by: acts(kind, ...done), told: 'edit the money' });
  return {
    seen: { by: acts(kind, 'see'), told: 'view the money' },
    ...{ added: edited('create'), changed: edited('change'), deleted: edited('delete') },
    saved: edited('create', 'change', 'delete'),
  };
}

/** What is needed for payments: a receipt is entered, or brought back, changed and taken away, a payment is changed. */
export const OF_PAYMENTS = ofMoney('payments');

/** What is needed for procurements; one brought back is entered. */
export const OF_COSTS = ofMoney('costs');

/** Reading payments, procurements or what people cost. */
export const MONEY_SEEN: Need = {
  by: [...acts('payments', 'see'), ...acts('costs', 'see'), ...acts('contracts', 'see')],
  told: 'view the money',
};

/** What is needed for a task, or a milestone, which the right to change the plan makes and changes too. */
function ofTasks(act: RoleAct): Need {
  return { by: [...acts('tasks', act), ...acts('plan', 'change')], told: 'edit the tasks' };
}

/** What is needed for tasks: making one, and changing one, commenting on it and marking it for the checks. */
export const OF_TASKS = { added: ofTasks('create'), changed: ofTasks('change') } as const;

/** Changing what a project is called. */
export const PROJECT_NAMED: Need = {
  by: [...acts('plan', 'change'), ...acts('settings', 'change')],
  told: 'edit the chart',
};

/** Giving a project the priorities it works with; which project, is judged by the work. */
export const PRIORITIES_GIVEN: Need = { by: acts('plan', 'change'), told: 'change the priorities of a project' };

/** Reading which tasks have a status, a type or a priority, before it goes from the workspace or from a project. */
export const HAVING_SEEN: Need = {
  by: [...acts('settings', 'change'), ...acts('plan', 'change')],
  told: 'edit the statuses, types and priorities',
};

/** What is needed for people: reading everybody's cards, the list of who is in the workspace, inviting, changing a
 * card, any part of it or what the person agreed to alone, changing who has which role. */
export const OF_PEOPLE = {
  seen: { by: acts('people', 'see'), told: 'view the people' },
  listed: {
    by: (['people', 'roles', 'settings'] as const).flatMap((kind) => acts(kind, 'see')),
    told: 'view the people',
  },
  added: { by: acts('people', 'create'), told: 'edit the people', isOfOthers: true },
  changed: { by: acts('people', 'change'), told: 'edit the people' },
  carded: { by: [...acts('people', 'change'), ...acts('contracts', 'change')], told: 'edit the people' },
  agreed: { by: acts('contracts', 'change'), told: 'edit the contracts' },
  roles: { by: acts('roles', 'change'), told: 'edit the people' },
} as const satisfies Readonly<Record<string, Need>>;

/** Making, changing or removing a role of the workspace. */
export const ROLES_SAVED: Need = { by: acts('roles', 'create', 'change', 'delete'), told: 'edit the roles' };

/** What is needed for the workspace's settings. */
export const OF_SETTINGS = {
  seen: { by: acts('settings', 'see'), told: 'view the settings' },
  changed: { by: acts('settings', 'change'), told: 'edit the settings' },
} as const satisfies Readonly<Record<string, Need>>;

/** A right somebody lacks for what they asked: the page and an agent are told which, each in its own words. */
export class LackingRightError extends Error {
  /** The error's name, as reports show it. */
  override readonly name = 'LackingRightError';
  /** What they may not do: `edit the money`. */
  readonly does: string;

  /** The refusal of this need. */
  constructor({ told }: Pick<Need, 'told'>) {
    super(`You may not ${told} of this workspace`);
    this.does = told;
  }
}
