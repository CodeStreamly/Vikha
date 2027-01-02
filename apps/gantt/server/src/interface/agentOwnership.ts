// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What an agent may touch of the whole copy, by the person it acts for (`copyOwner.ts`).
 *
 * @security what the whole copy shares and all of its data - asked of the store each time, for the person the agent's
 *   grant names, and never for more than that person may do themselves
 */
import type { CopyOwned } from '../application/copyOwner.ts';
import { isMet, OF_SETTINGS } from '../domain/needs.ts';
import type { Caller } from './agentAnswers.ts';
import type { StandingIn } from './agentReach.ts';
import type { Ctx } from './answering.ts';
import { isOwnerOfCopy, ownsAllData } from './copyOwner.ts';
import { isLocalCopy } from './hosts.ts';

/**
 * What of the whole copy is an agent's to touch, for the person it acts for in this workspace: what the copy shares, and
 * all of its data.
 *
 * @remarks
 * A key names nobody, and so does a grant from before grants carried a person. On a server such an agent is never the
 * copy's owner's; on the copy's own machine, where other workspaces may be other people's, it takes all of the data only
 * as the owner of the workspace it works in, or where that one names none.
 */
export function ownershipOf(
  c: Ctx,
  first: CopyOwned,
  { services, reach }: StandingIn,
): Pick<Caller, 'ownsCopy' | 'ownsAll'> {
  const email = reach.person?.email ?? null;
  const owner = isLocalCopy(c) ? (services.workspace.held()?.settings.owner ?? null) : null;
  return {
    ownsCopy: () => isOwnerOfCopy(c, first, { email, isAllowedHere: true }),
    ownsAll: async () => isMet(reach.rights, OF_SETTINGS.changed) && (await ownsAllData(c, first, email ?? owner)),
  };
}
