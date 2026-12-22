// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The sign-ins that leave a browser when another one enters: one signed in again, or one left with no workspace, each
 * account's session ended at the server too.
 *
 * @security every session replaced or dropped - it opens nothing once the browser keeps it no more
 */
import type { ErrorReporter } from '../application/ports.ts';
import { enteredWith, type KeptSignIn } from '../application/switcher.ts';
import type { Entered } from '../application/workspacePorts.ts';
import { requestFields, type Ctx } from './answering.ts';
import { enteringLines, keptSignIns, signInOf } from './signIns.ts';

/** A sign-in just made, and the workspace it entered; null when it entered none. */
interface Entering {
  readonly signIn: KeptSignIn;
  readonly workspace: Entered | null;
}

/**
 * End at the server the sessions of these sign-ins, which the browser keeps no more.
 *
 * @remarks
 * One that cannot be ended is reported and stops nothing: the answer goes out with the browser's cookies as they
 * should be. A name has no session, and a copy without sign-in has ended its own already.
 */
async function endSessions(c: Ctx, reporter: ErrorReporter, left: readonly KeptSignIn[]): Promise<void> {
  const signIn = signInOf(c);
  if (signIn === null) return;
  const sessions = left.flatMap(({ way }) => (way.kind === 'account' ? [way.session] : []));
  const ending = sessions.map((session) =>
    signIn.endLeft(session).catch((error: unknown) => {
      reporter.report(error, requestFields(c));
    }),
  );
  await Promise.all(ending);
}

/** The Set-Cookie lines that keep this sign-in among the browser's own, the sessions it takes the place of ended. */
export async function entering(
  c: Ctx,
  reporter: ErrorReporter,
  { signIn, workspace }: Entering,
): Promise<readonly string[]> {
  const held = keptSignIns(c);
  const { dropped } = enteredWith(held, signIn, workspace);
  const left = held.filter(({ slot }) => slot === signIn.slot || dropped.includes(slot));
  await endSessions(c, reporter, left);
  return enteringLines(held, signIn, workspace);
}
