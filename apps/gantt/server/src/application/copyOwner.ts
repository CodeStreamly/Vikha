// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether a person is the copy's owner (`domain/copyOwner.ts`), asked of the store each time where the environment names
 * nobody, so another owner of the copy's first workspace is the copy's from the next question on.
 *
 * @security every person and agent - what the whole copy shares is changed on a server by the copy's owner alone
 */
import { isCopyOwner, type OwnerFacts } from '../domain/copyOwner.ts';
import { roleIn, type WorkspaceRole } from '../domain/workspace.ts';
import type { CopyWorkspace } from './workspace.ts';

/** Who asks to manage what the copy shares: their email (null: nobody is named), and the facts their request brings. */
interface OwnerAsker extends Pick<OwnerFacts, 'isOnOwnMachine' | 'isAllowedHere'> {
  readonly email: string | null;
}

/** Whose the copy is. */
export interface CopyOwned {
  /** The copy's first workspace, whose owner has the copy where nobody is named. */
  readonly workspace: Pick<CopyWorkspace, 'stored'>;
  /** The account the environment names as the copy's owner, in lower case; null when it names nobody. */
  readonly namedOwner: string | null;
}

/**
 * The person's role in the copy's first workspace as its store has it now: its owner, or a member for anybody else,
 * since only the owner's role is asked for; null for nobody, or without one.
 */
async function roleInFirst(first: Pick<CopyWorkspace, 'stored'>, email: string | null): Promise<WorkspaceRole | null> {
  if (email === null) return null;
  const workspace = await first.stored();
  return workspace === null ? null : roleIn(workspace.settings, email);
}

/** Whether this address (null: nobody's) is the account named as the copy's owner, in any case; null when none is. */
export function isNamedOwner({ namedOwner }: Pick<CopyOwned, 'namedOwner'>, email: string | null): boolean | null {
  return namedOwner === null ? null : email?.toLowerCase() === namedOwner;
}

/** Whether the asker is the copy's owner, whichever workspace they are served from. */
export async function ownsCopy(copy: CopyOwned, asker: OwnerAsker): Promise<boolean> {
  const { email, isOnOwnMachine, isAllowedHere } = asker;
  const isNamed = isNamedOwner(copy, email);
  const isTold = isOnOwnMachine || isNamed !== null;
  const role = await (isTold ? null : roleInFirst(copy.workspace, email));
  return isCopyOwner({ isOnOwnMachine, isNamed, roleInFirst: role, isAllowedHere });
}
