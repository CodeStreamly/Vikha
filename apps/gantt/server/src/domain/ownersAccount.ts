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
import type { OwnersPass } from './ownersPass.ts';
import { roleIn } from './workspace.ts';
import type { WorkspaceEdit } from './workspaceChange.ts';

/** The account with this address, any case, kept as the owner's; the workspace as held when it is the owner already. */
export function ownersAccount(email: string): WorkspaceEdit {
  return (held) => {
    if (roleIn(held.settings, email) === 'owner') return held;
    return { ...held, settings: { ...held.settings, ownerAccount: email.toLowerCase() } };
  };
}

/** The owner's pass of the test of the copy's sign-in kept in the workspace, in place of the one before. */
export function passKept(pass: OwnersPass): WorkspaceEdit {
  return (held) => ({ ...held, settings: { ...held.settings, signInPass: pass } });
}
