// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The account of a workspace's owner who entered it by a name (#237): from then on the workspace is entered by that name
 * and by that account, each as its owner.
 *
 * @remarks
 * One account, the last the owner proved, kept beside the owner's address in the settings (`workspace.ts`) and read
 * wherever the owner is asked for, through `knownAs`.
 */
import type { OwnedWorkspace } from './ownerAddresses.ts';
import type { OwnersPass } from './ownersPass.ts';
import { roleIn, type Workspace } from './workspace.ts';
import type { WorkspaceEdit } from './workspaceChange.ts';

/** The account with this address, any case, kept as the owner's; the workspace as held when it is the owner already. */
export function ownersAccount(email: string): WorkspaceEdit {
  return (held) => {
    if (roleIn(held.settings, email) === 'owner') return held;
    return { ...held, settings: { ...held.settings, ownerAccount: email.toLowerCase() } };
  };
}

/**
 * The owner's pass of the test of the copy's sign-in kept in the workspace, in place of the one before.
 *
 * @remarks
 * They get in with their account again, so a name given back to them by hand opens the workspace no more.
 */
export function passKept(pass: OwnersPass): WorkspaceEdit {
  return (held) => ({ ...held, settings: { ...held.settings, signInPass: pass, ownerName: undefined } });
}

/**
 * The name with this address given back to the workspace's owner by hand (#768): a way in as its owner, whomever the
 * copy's sign-in lets in, until they pass its test again.
 */
export function nameGivenBack(email: string): WorkspaceEdit {
  return (held) => ({ ...held, settings: { ...held.settings, ownerName: email } });
}

/** The workspace held with the name given back to its owner as its store has it; the very one held when that is so. */
export function nameAsStored(held: Workspace, stored: Pick<OwnedWorkspace, 'settings'> | null): Workspace {
  if (stored === null || stored.settings.ownerName === held.settings.ownerName) return held;
  return { ...held, settings: { ...held.settings, ownerName: stored.settings.ownerName } };
}
