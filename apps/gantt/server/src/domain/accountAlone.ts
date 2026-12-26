// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * When a workspace is entered by its owner's account alone, and no name opens it any more (#768).
 *
 * @remarks
 * A name is the way in only until there is an address. So on the copy's own machine a workspace is entered by the
 * account alone once its owner's account is known and the sign-in in use lets that account in, unless a name was given
 * back to it by hand. It is asked anew each time and kept nowhere: a sign-in taken away opens the names again by itself.
 */
import { mailboxOf } from './enteredNames.ts';
import type { WorkspaceSettings } from './workspace.ts';

/** Whose accounts a sign-in lets in: anyone's, or one company's, by its domain in lower case. */
type Audience = { readonly kind: 'anyone' } | { readonly kind: 'company'; readonly domain: string };

/** The copy's sign-in as it stands now. */
export interface SignInNow {
  /** Whether every host name the copy answers is its own machine's. */
  readonly isOnOwnMachine: boolean;
  /** Whom it lets in; null when nobody, or when that cannot be told. */
  readonly audience: Audience | null;
}

/** What a workspace's settings say of how its owner comes in. */
type OwnerKept = Pick<WorkspaceSettings, 'owner' | 'ownerAccount' | 'ownerName' | 'signInPass'>;

/** The addresses of the owner's accounts: their own when it is a mailbox, and the account beside a name. */
function accountsOf({ owner, ownerAccount }: OwnerKept): string[] {
  return [owner, ownerAccount].filter((email) => email !== undefined).filter((email) => mailboxOf(email) !== null);
}

/** The company the account at this address is of: as its pass of the sign-in's test told, else its address's domain. */
function companyOf(email: string, { signInPass }: OwnerKept): string | null {
  return signInPass?.email === email ? signInPass.domain : email.slice(email.lastIndexOf('@') + 1);
}

/** Whether a workspace with these settings is entered by its owner's account alone, by the sign-in as it stands now. */
export function isByAccountAlone(settings: OwnerKept, { isOnOwnMachine, audience }: SignInNow): boolean {
  if (!isOnOwnMachine || audience === null || settings.ownerName !== undefined) return false;
  const accounts = accountsOf(settings);
  if (audience.kind === 'anyone') return accounts.length > 0;
  return accounts.some((email) => companyOf(email, settings) === audience.domain);
}
