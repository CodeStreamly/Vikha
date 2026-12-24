// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's owner as a request asks for them (`domain/copyOwner.ts`): the kind of the copy that answers it, and the
 * person it comes from.
 *
 * @security what the whole copy shares - on a server only the copy's owner changes it, from whichever workspace
 */
import { ownsCopy } from '../application/copyOwner.ts';
import type { Ctx } from './answering.ts';
import { isLocalCopy } from './hosts.ts';
import { servicesIn } from './requestWorkspace.ts';
import type { Services } from './services.ts';

/** Who asks: their email (null: nobody is named), and whether their rights where they are served from let them. */
interface Asking {
  readonly email: string | null;
  readonly isAllowedHere: boolean;
}

/** Whether the asker is the owner of the copy that answers the request, `first` its first workspace's services. */
export function isOwnerOfCopy(c: Ctx, first: Pick<Services, 'workspace'>, asking: Asking): Promise<boolean> {
  return ownsCopy(first.workspace, { ...asking, isOnOwnMachine: isLocalCopy(c) });
}

/**
 * What the session tells a person of the copy's owner: `copyOwner: false` on a server when they are not, nothing
 * otherwise, `first` being the copy's first workspace's services.
 *
 * @remarks
 * On the copy's own machine nobody is told anything: what they may do is their rights in the workspace they are in.
 */
export async function toldOfOwner(
  c: Ctx,
  first: Pick<Services, 'workspace'>,
  email: string,
): Promise<{ readonly copyOwner?: false }> {
  if (isLocalCopy(c)) return {};
  return (await isOwnerOfCopy(c, first, { email, isAllowedHere: false })) ? {} : { copyOwner: false };
}

/**
 * Whether one who may edit the settings of the workspace the request is served from may turn the copy's night updates
 * on or off there, `first` being the copy's first workspace's services.
 *
 * @remarks
 * They follow the switch of the first workspace alone, so in any other it is that workspace's own.
 */
export async function canSetNight(c: Ctx, first: Pick<Services, 'workspace'>): Promise<boolean> {
  const here = servicesIn(c);
  if (here.workspace.held()?.id !== first.workspace.held()?.id) return true;
  return isOwnerOfCopy(c, first, { email: c.get('signedIn')?.email ?? null, isAllowedHere: true });
}
