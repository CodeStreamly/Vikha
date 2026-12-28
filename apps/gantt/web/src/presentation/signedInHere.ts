// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The person who entered, put together from what the page read of them: their way out, their workspaces. */
import type { EnteredWorkspaces } from '../application/enteredWorkspaces.ts';
import type { PageSession } from '../application/session.ts';
import type { SignInRefusal } from '../application/signInPage.ts';
import { SignOut } from '../application/signOut.ts';
import type { SignedInHere } from './signedIn.ts';
import { switcherOf } from './switcher.ts';
import type { LookHost } from './viewersLook.ts';

/** What the page shows of the person who entered: their workspaces, and why a sign-in of theirs was refused. */
export interface Entered {
  readonly workspaces: EnteredWorkspaces;
  /** Null when none was. */
  readonly refusal: SignInRefusal | null;
}

/** The part of the design system that says why a sign-in came to nothing, in the viewer's language. */
type RefusalWords = Pick<LookHost['Vikha'], 'GanttSettings' | 'GanttI18n'> & Pick<Window['Vikha'], 'signInNotice'>;

/** What their acts go through: the host they are at, the design system's words, signing out, the switcher's own. */
interface Wiring extends Pick<SignedInHere, 'place'> {
  readonly words: RefusalWords;
  readonly leaving: ConstructorParameters<typeof SignOut>[0];
  readonly switcher: Omit<Parameters<typeof switcherOf>[1], 'session'>;
}

/**
 * Why what ended on this page came to nothing, in the viewer's language; null when nothing did.
 *
 * @remarks
 * A test of the Google set-up that did not begin is no sign-in with another account: the server's sentence alone says it.
 */
function refusalSaid(refusal: SignInRefusal | null, words: RefusalWords): string | null {
  if (refusal?.kind === 'trial') return refusal.message;
  return words.signInNotice(words.GanttI18n.make(words.GanttSettings.load().lang), { error: refusal });
}

/** The person who entered, as the page shows them; null when nobody did. */
export function signedInHere(session: PageSession, entered: Entered, wiring: Wiring): SignedInHere | null {
  const [{ person }, { words }] = [session, wiring];
  if (person === null) return null;
  const rows = (): ReturnType<EnteredWorkspaces['rows']> => entered.workspaces.rows();
  const out = new SignOut(wiring.leaving, { ...session, person }, rows);
  return {
    ...person,
    place: wiring.place,
    onSignOut: (how) => out.leave(how),
    switcher: switcherOf(rows, { ...wiring.switcher, session }),
    refusal: () => refusalSaid(entered.refusal, words),
  };
}
