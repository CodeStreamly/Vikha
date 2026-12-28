// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The refusals of a sign-in that are about the account's address, as the copy and its providers give them. */
import type { NotSignedIn } from './signInPorts.ts';

/** Why someone the copy does not know may not come in, in words. */
function shutOut(who: string): string {
  return `${who} may not sign in to this copy; ask its owner to add you`;
}

/** The refusal of an account the sign-in server does not name. */
export const NOT_NAMED: NotSignedIn = { ok: false, reason: shutOut('This account') };

/** The refusal of the account of this address, which belongs nowhere in the copy. */
export function notAdmitted(stranger: string): NotSignedIn {
  return { ok: false, reason: shutOut(stranger), stranger };
}

/** The refusal of an account whose address nobody vouches for, in these words. */
export function unvouched(account: string, reason: string): NotSignedIn {
  return { ok: false, reason, why: 'address not vouched for', account };
}

/** The refusal of an account whose provider does not say that its address is its own. */
export function unproven(email: string): NotSignedIn {
  return unvouched(email, `This account does not prove that ${email} is its own; confirm it there, or use another`);
}
