// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who says what a project is called: whoever may change its plan, or the workspace's settings.
 *
 * @security whoever calls a project anew - the one right to it, asked of the project itself, or of any for one who
 * picks it later
 */
import type { Rights } from './rights.ts';

/** Whether somebody may change what this project is called; of none, what every one is. */
export function mayName(rights: Rights, project: string | null): boolean {
  return rights.may('plan', 'change', project) || (rights.may('settings', 'change') && rights.sees(project));
}

/** Whether somebody may change what some project of theirs is called. */
export function mayNameAny(rights: Rights): boolean {
  return rights.may('plan', 'change') || rights.may('settings', 'change');
}

/** Why a project is not called anew by one who may not. */
const NOT_NAMED = 'You may not change what the projects are called';

/** Why an assignment that remembers the name is refused to one who may not name the project. */
export const NOT_REMEMBERED =
  'Only one who may change what the project is called may remember this name: ' +
  'assign the payment without remembering it';

/** A project made, or a change of what one is called, by one who may not: refused, saying why. */
export class NamingRefusedError extends Error {
  /** The error's name, as reports show it. */
  override readonly name = 'NamingRefusedError';

  /** The refusal for this reason. */
  constructor(why = NOT_NAMED) {
    super(why);
  }
}
