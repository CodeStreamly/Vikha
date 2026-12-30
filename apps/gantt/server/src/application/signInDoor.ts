// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The door people sign in through: the workspace served, and what is asked of the whole copy. */
import { isNamedOwner, type CopyOwned } from './copyOwner.ts';
import type { Door } from './signInPorts.ts';

/**
 * What signing in asks of the whole copy: whether its sign-up is open, whom its environment names as its owner, whether
 * it holds no workspace, who belongs to any of them, whom one invited.
 */
interface CopyAsked extends Pick<Door, 'belongs' | 'isInvited'>, Pick<CopyOwned, 'namedOwner'> {
  readonly isSignUpOpen: boolean;
  readonly holdsNone: () => Promise<boolean>;
}

/**
 * The copy's door as signing in meets it: the workspace served lets the person in, and who belongs anywhere is asked
 * of the whole copy, as its rights guard asks it, as is who is invited.
 *
 * @remarks
 * Whom the environment names as the copy's owner is invited by it. A copy with no workspace is open to anybody only
 * where nobody is named: whoever makes the first then owns it.
 */
export function doorOf(served: Omit<Door, keyof CopyAsked | 'isOpen'>, copy: CopyAsked): Door {
  const { isSignUpOpen, namedOwner, holdsNone, belongs, isInvited } = copy;
  return {
    ...{ held: () => served.held(), team: () => served.team() },
    isOpen: async () => isSignUpOpen || (namedOwner === null && (await holdsNone())),
    belongs,
    isInvited: async (email) => isNamedOwner(copy, email) === true || (await isInvited(email)),
    enter: (email) => served.enter(email),
    roleOf: (email) => served.roleOf(email),
  };
}
