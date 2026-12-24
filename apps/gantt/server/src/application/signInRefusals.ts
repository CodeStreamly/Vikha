// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The refusals of a sign-in that are about the account's address, as the copy and its providers give them. */
import type { NotSignedIn } from './signInPorts.ts';

/** The refusal of someone, by their address, who belongs nowhere in the copy. */
export function notAdmitted(who: string): NotSignedIn {
  return { ok: false, reason: `${who} may not sign in to this copy; ask its owner to add you` };
}

/** The refusal of an account whose address nobody vouches for, in these words. */
export function unvouched(account: string, reason: string): NotSignedIn {
  return { ok: false, reason, why: 'address not vouched for', account };
}

/** The refusal of an account whose provider does not say that its address is its own. */
export function unproven(email: string): NotSignedIn {
  return unvouched(email, `This account does not prove that ${email} is its own; confirm it there, or use another`);
}
