// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a person who just signed in, by an account or a name, arrives at (#388): a workspace opened for them, or none
 * where they are to choose one.
 *
 * @remarks
 * A person in no workspace or in more than one, or whom an invitation waits for, chooses when the sign-in ends on the
 * start of the copy's own address: no workspace is entered or open then and no day is kept, so the page shows the list
 * of theirs, or the steps of making one. A workspace's own address and any other page have chosen already.
 */
import type { ErrorReporter } from '../application/ports.ts';
import type { KeptSignIn } from '../application/switcher.ts';
import type { Entered } from '../application/workspacePorts.ts';
import type { Ctx } from './answering.ts';
import { choosing, entering } from './leftSignIns.ts';
import type { ServedWorkspaces } from './services.ts';
import { cameInto } from './visits.ts';

/**
 * A sign-in just made: whose, as the browser is to keep it, the workspace it would open, whether it ends on the start.
 */
interface Arrival {
  readonly email: string;
  readonly signIn: KeptSignIn;
  readonly workspace: Entered | null;
  readonly isAtStart: boolean;
}

/** Whether the person who signed in is to choose: a name proves no address, so no invitation waits for it. */
async function isToChoose(served: ServedWorkspaces, { email, signIn }: Arrival): Promise<boolean> {
  const isInvited = signIn.way.kind === 'account' && (await served.first().invitations.hasOpen(email));
  return served.switcher.shouldChoose(email, isInvited);
}

/**
 * The Set-Cookie lines that keep the sign-in: with its workspace open and the day kept, or for its person to choose
 * one.
 */
export async function arriving(
  c: Ctx,
  { served, reporter }: { readonly served: ServedWorkspaces; readonly reporter: ErrorReporter },
  arrival: Arrival,
): Promise<readonly string[]> {
  const { email, signIn, workspace, isAtStart } = arrival;
  const isUndecided = isAtStart && c.get('at') === undefined;
  if (isUndecided && (await isToChoose(served, arrival))) return choosing(c, reporter, signIn);
  await cameInto(served, workspace, email);
  return entering(c, reporter, { signIn, workspace });
}
