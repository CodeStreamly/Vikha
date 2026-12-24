// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether a person is the copy's owner (`domain/copyOwner.ts`), asked of the store each time, so another owner of the
 * copy's first workspace is the copy's from the next question on.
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

/**
 * The person's role in the copy's first workspace as its store has it now: its owner, or a member for anybody else,
 * since only the owner's role is asked for; null for nobody, or without one.
 */
async function roleInFirst(first: Pick<CopyWorkspace, 'stored'>, email: string | null): Promise<WorkspaceRole | null> {
  if (email === null) return null;
  const workspace = await first.stored();
  return workspace === null ? null : roleIn(workspace.settings, email);
}

/** Whether the asker is the copy's owner, `first` being the copy's first workspace, whichever one they are served from. */
export async function ownsCopy(first: Pick<CopyWorkspace, 'stored'>, asker: OwnerAsker): Promise<boolean> {
  const { email, isOnOwnMachine, isAllowedHere } = asker;
  const role = isOnOwnMachine ? null : await roleInFirst(first, email);
  return isCopyOwner({ isOnOwnMachine, roleInFirst: role, isAllowedHere });
}
