// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who has just signed out, carried over the page's own load onto the sign-in, which says it once.
 *
 * @remarks
 * Kept for this tab alone, and only until the next page of the copy opens in it, whatever that page shows.
 */
import type { SignInProps } from '../../../design-system/index.d.ts';

/** The name it is kept under. */
const KEY = 'vikha.signedOut';

/** The part of the window that carries it. */
interface SignedOutHost {
  readonly sessionStorage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
}

/** Load the page again onto the sign-in, `who` carried there; null: there is nothing to call them by. */
export function signingInAgain(window: SignedOutHost, reload: () => void): (who: string | null) => void {
  return (who) => {
    if (who !== null) window.sessionStorage.setItem(KEY, who);
    reload();
  };
}

/** Who has just signed out, taken so it is said once; null when nobody has. */
export function takeSignedOut({ sessionStorage }: SignedOutHost): string | null {
  const who = sessionStorage.getItem(KEY);
  sessionStorage.removeItem(KEY);
  return who;
}

/** SignIn's word of who has just signed out; nothing when nobody has. */
export function signedOutProps(who: string | null | undefined): Pick<SignInProps, 'signedOut'> {
  return typeof who === 'string' ? { signedOut: who } : {};
}
