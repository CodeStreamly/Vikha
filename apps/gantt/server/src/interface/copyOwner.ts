// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's owner as a request asks for them (`domain/copyOwner.ts`): the kind of the copy that answers it, and the
 * person it comes from.
 *
 * @security what the whole copy shares - on a server only the copy's owner changes it, from whichever workspace
 */
import { ownsCopy, type CopyOwned } from '../application/copyOwner.ts';
import type { Ctx } from './answering.ts';
import { isLocalCopy } from './hosts.ts';
import type { Services } from './services.ts';

/** Who asks: their email (null: nobody is named), and whether their rights where they are served from let them. */
interface Asking {
  readonly email: string | null;
  readonly isAllowedHere: boolean;
}

/** Whether the asker is the owner of the copy that answers the request, `first` its first workspace's services. */
export function isOwnerOfCopy(c: Ctx, first: CopyOwned, asking: Asking): Promise<boolean> {
  return ownsCopy(first, { ...asking, isOnOwnMachine: isLocalCopy(c) });
}

/**
 * Whether the asker may take all of the copy's data away, `first` being its first workspace's services: whom the
 * environment names, else the owner of that workspace, wherever the copy lives.
 *
 * @remarks
 * On the copy's own machine other workspaces may be other people's, so whoever is named there is asked for the same;
 * one the copy names by nothing is whoever is at the machine, where the data lies.
 */
export function ownsAllData(c: Ctx, first: CopyOwned, email: string | null): Promise<boolean> {
  return ownsCopy(first, { email, isAllowedHere: true, isOnOwnMachine: isLocalCopy(c) && email === null });
}

/**
 * What the session tells a person of the copy's owner: `copyOwner: false` on a server when they are not, with
 * `add: true` where they make workspaces all the same (#394); nothing otherwise, `first` being the copy's first
 * workspace's services.
 *
 * @remarks
 * On the copy's own machine nobody is told anything: what they may do is their rights in the workspace they are in.
 */
export async function toldOfOwner(
  c: Ctx,
  first: CopyOwned & Pick<Services, 'isSignUpOpen'>,
  email: string,
): Promise<{ readonly copyOwner?: false; readonly add?: true }> {
  if (await isOwnerOfCopy(c, first, { email, isAllowedHere: true })) return {};
  return { copyOwner: false, ...(first.isSignUpOpen && { add: true }) };
}
