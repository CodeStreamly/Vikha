// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What an invitation's link shows whoever opens it: to somebody signed in with an account, the invitation to join or
 * why it does not let them in; to anybody else, the way to sign in.
 *
 * @remarks
 * A person joins by signing in from the page, which the server finishes, or at once when they are signed in with the
 * invited address already. Whether they may is the server's to say; the page only offers what can work. A refusal is a
 * kind the design system says in the viewer's language, with the server's sentence for one it has no words for.
 *
 * @security the token of an invitation - it is handed to the server once and kept nowhere on the page, in no report
 * either
 */
import { InvitationRefusedError, type InvitationPorts, type OpenInvitation } from './invitation.ts';
import type { ErrorReporter } from './ports.ts';
import { reportedUnless } from './reporting.ts';
import type { SignInRefusal } from './signInPage.ts';

/** The account a person is signed in with: its name, null when the page is not told it, and its address. */
export interface Account {
  readonly name: string | null;
  readonly email: string;
}

/**
 * A sign-in begun on the page and refused, as the address it came back to says it: why it came to nothing, why the
 * invitation did not let the person in (null: it was not the invitation), and the account refused (null: not told).
 */
interface RefusedSignIn {
  readonly told: SignInRefusal;
  readonly why: string | null;
  readonly account: string | null;
}

/** How a person opened the page: the token of the link, null for the one the browser keeps, and the refused sign-in. */
export interface Arrival {
  readonly token: string | null;
  readonly refused: RefusedSignIn | null;
}

/** What the link shows; `told` is why the sign-in the person came back from came to nothing, null for none. */
export type InvitationShown =
  /** The invitation, for somebody to sign in with its address. */
  | { readonly kind: 'signIn'; readonly invitation: OpenInvitation; readonly told: SignInRefusal | null }
  /** The invitation, for the person signed in with its address to join. */
  | {
      readonly kind: 'join';
      readonly invitation: OpenInvitation;
      readonly account: Account;
      readonly told: SignInRefusal | null;
    }
  /** Why the link does not let them in: its kind, and the sentence of one with no word (null: the word says it all). */
  | {
      readonly kind: 'refused';
      readonly why: string;
      readonly said: string | null;
      readonly account: Account | null;
      readonly told: SignInRefusal | null;
    };

/** The kind of a refusal the server gave no word for: the design system then says the sentence. */
const UNSAID = 'other';

/** What an open invitation shows this account, or nobody signed in with one. */
function shownTo(account: Account | null, invitation: OpenInvitation, told: SignInRefusal | null): InvitationShown {
  if (account === null) return { kind: 'signIn', invitation, told };
  const isInvited = account.email.toLowerCase() === invitation.email.toLowerCase();
  if (isInvited) return { kind: 'join', invitation, account, told };
  return { kind: 'refused', why: 'otherAddress', said: null, account, told };
}

/** The account a refusal is about: the one that tried to sign in, where the page is told it, else the one signed in. */
function triedBy({ account }: RefusedSignIn, signedIn: Account | null): Account | null {
  return account === null ? signedIn : { name: null, email: account };
}

/** Why the link was not read: the server's word, its sentence where it gave none, or, once reported, what to do. */
function unread(error: unknown, reporter: ErrorReporter): { readonly why: string; readonly said: string | null } {
  if (error instanceof InvitationRefusedError) {
    return error.why === null ? { why: UNSAID, said: error.message } : { why: error.why, said: null };
  }
  reporter.report(error, { action: 'read the invitation' });
  return { why: UNSAID, said: 'The invitation did not open; open its link again' };
}

/**
 * What the page shows this account, or nobody signed in with one, when they open it.
 *
 * @remarks
 * After a sign-in the invitation refused the server is not asked again: it keeps no link that is over, so reading it
 * would only say that it is unknown.
 */
export async function openInvitation(
  { server, reporter }: InvitationPorts,
  { token, refused }: Arrival,
  account: Account | null,
): Promise<InvitationShown> {
  if (refused !== null && refused.why !== null) {
    return { kind: 'refused', why: refused.why, said: null, account: triedBy(refused, account), told: null };
  }
  const told = refused === null ? null : refused.told;
  try {
    return shownTo(account, await server.read(token), told);
  } catch (error: unknown) {
    return { kind: 'refused', ...unread(error, reporter), account, told };
  }
}

/**
 * Join as the person signed in with this account (null: with none): null once they are in, else why the link does not
 * let them in.
 *
 * @remarks
 * Any other failure is reported and rejects, for the page to say beside the invitation, which may be tried again.
 */
export async function joinWith(
  { server, reporter }: InvitationPorts,
  account: Account | null,
): Promise<InvitationShown | null> {
  const expected = { kind: InvitationRefusedError, action: 'join by an invitation' };
  try {
    await reportedUnless(reporter, expected, () => server.accept());
    return null;
  } catch (error: unknown) {
    if (!(error instanceof InvitationRefusedError) || error.why === null) throw error;
    return { kind: 'refused', why: error.why, said: null, account, told: null };
  }
}
