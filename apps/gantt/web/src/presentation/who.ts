// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Entering a copy on its own machine: the person picks their name among the names the copy keeps, or types another,
 * or signs in with Google when the copy offers it, then the page opens on the chart.
 *
 * @remarks
 * The screen is the design system's SignIn in the viewer's language and theme, with its language switch
 * (`viewersLook.ts`): the `name` way with the copy's names, and the `google` way beside it when offered. SignIn lists the
 * names, or shows the field when there are none, and keeps the name typed, the busy state and the refusal itself. The
 * reason a sign-in with Google came back with is shown once and taken out of the address (`signIn.ts`).
 */
import type { PressHow } from '../../../design-system/index.d.ts';
import type { SignInRefusal } from '../application/signInPage.ts';
import type { Enter } from '../application/who.ts';
import { drawingSignIn, takeRefusal, waysOf, type Address, type SignInHost } from './signIn.ts';
import { signedOutProps } from './signedOut.ts';

/** The part of the window the first visit mounts into: `#root`, the viewer's look, React, SignIn and the address. */
type WhoHost = SignInHost & Address;

/** What the first visit needs: how to enter, what follows, the ways to sign in. */
interface WhoDeps {
  readonly enter: Enter;
  readonly entered: () => void;
  /** The ways of signing in the copy offers besides the name. */
  readonly ways: readonly string[];
  /** The names entered in this copy so far, the first entered first. */
  readonly names: readonly string[];
  /** Whether the copy has no workspace yet. */
  readonly isEmpty: boolean;
  /** Why whoever is in already is asked again: they are not in the workspace at the address; null when nobody is in. */
  readonly refusal: SignInRefusal | null;
  /** Who has just signed out here, by their account or their workspace; nothing when nobody has. */
  readonly signedOut?: string | null;
  /** Start signing in this way. */
  readonly start: (way: string) => void;
}

/** Enter under this name and go on, unless the person tried again meanwhile; a refusal is SignIn's to show under the name. */
async function enterAndGoOn({ enter, entered }: WhoDeps, name: string, how: PressHow): Promise<void> {
  await enter(name, how);
  if (!how.signal.aborted) entered();
}

/**
 * Mount the first visit into `#root`: the names the copy keeps, or the field for the first, with Google beside when
 * offered, under the reason the last sign-in failed if any.
 */
export function mountWho(window: WhoHost, deps: WhoDeps): void {
  const draw = drawingSignIn(window, deps.isEmpty);
  const error = takeRefusal(window) ?? deps.refusal;
  const { start, names } = deps;
  const ways = waysOf(deps.ways, { start, enter: { names, under: (name, how) => enterAndGoOn(deps, name, how) } });
  draw({ ways, ...(error !== null && { error }), ...signedOutProps(deps.signedOut) });
}
