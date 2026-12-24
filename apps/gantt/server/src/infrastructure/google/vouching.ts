// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether the address of the account Google signs for is taken as its own: by a sign-in, and by the trial of a client.
 *
 * @security an address taken on Google's word - only a verified one that Google answers for (`claims.ts`), or the one
 * this very account is known here by; never one known here as another account's
 */
import type { SignInSessions } from '../../application/ports.ts';
import type { NotSignedIn } from '../../application/signInPorts.ts';
import { unvouched } from '../../application/signInRefusals.ts';
import { isAnsweredFor, type Claims } from './claims.ts';

/** The refusal of an address known as another account's. */
export function anothers(email: string): NotSignedIn {
  const reason = `${email} is known here as another Google account; ask the owner of this copy to allow this one`;
  return { ok: false, reason, why: 'address of another account' };
}

/** Why the address is not proven to be this account's, over the accounts known here; null when it is. */
export async function unprovenAddress(
  claims: Claims,
  sessions: Pick<SignInSessions, 'accountWith'>,
): Promise<NotSignedIn | null> {
  const { email } = claims;
  if (!claims.email_verified) return unvouched(email, `Google does not vouch for ${email}; verify it there first`);
  const known = await sessions.accountWith(email);
  if (known === claims.sub) return null;
  if (known !== null) return anothers(email);
  if (isAnsweredFor(claims)) return null;
  const reason = `Google answers only for Gmail and Google Workspace addresses, so it cannot say that ${email} is yours; sign in with one of those, or ask the owner of this copy to allow this account`;
  return unvouched(email, reason);
}
