// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The door people sign in through: the workspace served, and what is asked of the whole copy. */
import type { Door } from './signInPorts.ts';

/** What signing in asks of the whole copy: whether it holds none, who belongs to any of its workspaces, whom one invited. */
type CopyAsked = Pick<Door, 'holdsNone' | 'belongs' | 'isInvited'>;

/**
 * The copy's door as signing in meets it: the workspace served lets the person in, and who belongs anywhere is asked
 * of the whole copy, as its rights guard asks it, as is who is invited.
 */
export function doorOf(served: Omit<Door, keyof CopyAsked>, { holdsNone, belongs, isInvited }: CopyAsked): Door {
  return {
    ...{ held: () => served.held(), team: () => served.team() },
    ...{ holdsNone, belongs, isInvited },
    enter: (email) => served.enter(email),
    roleOf: (email) => served.roleOf(email),
  };
}
