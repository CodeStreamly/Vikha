// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's own sign-in with Google as GanttApp's `googleSignIn` (#430): how it stands and its acts, for whoever the
 * server lets set it up.
 *
 * @remarks
 * The state `testing` is GanttApp's own: it compares what it is handed after the browser is back with what stood when it
 * left, so a trial Google answered nothing to is handed exactly as before.
 */
import type { CopySignIn, SignInAudience } from '@vikha/domain';
import type {
  GanttAppProps,
  GoogleClientInUse,
  GoogleClientState,
  GoogleSignIn,
} from '../../../design-system/index.d.ts';
import { CopySignInKeeper, type CopySignInStore, type SeenClient } from '../application/copySignIn.ts';
import type { ErrorReporter } from '../application/ports.ts';

/** Who may sign in, in GanttApp's words. */
const SHOWN = { company: 'workspace', anyone: 'any' } as const satisfies Record<SignInAudience, string>;

/** Who may sign in, in the server's words. */
const KEPT = { workspace: 'company', any: 'anyone' } as const satisfies Record<string, SignInAudience>;

/** The part of the settings the trial is run from, where the browser ends whatever came of it. */
const PART = '/#/portfolio?setup=workspace:sso';

/** Where the browser leaves for Google with this client: the server tries no other. */
function trialOf({ clientId, setAt }: SeenClient): string {
  return `/auth/trial?${new URLSearchParams({ page: PART, client: clientId, set: setAt }).toString()}`;
}

/** The client people sign in with, when it is beside the one shown: another, or the same one on trial again. */
function besideOf({ state, inUse }: CopySignIn): GoogleClientInUse | null {
  const isOnTrial = state === 'saved' || state === 'failed';
  if (!isOnTrial || inUse === null) return null;
  return {
    clientId: inUse.clientId,
    audience: SHOWN[inUse.audience],
    same: inUse.isOnTrial,
    unreadable: inUse.isUnreadable,
  };
}

/** How the client stands, in GanttApp's words. */
function clientOf(signIn: CopySignIn): GoogleClientState {
  const { state, clientId, audience, setBy, setAt, tested, failure } = signIn;
  return {
    ...{ state, clientId, tested, inUse: besideOf(signIn) },
    audience: audience === null ? null : SHOWN[audience],
    set: setBy === null || setAt === null ? null : { by: setBy, at: setAt },
    failed: failure === null ? null : { kind: failure.kind, why: failure.reason, at: failure.at },
  };
}

/** What the page needs: where failures go, the browser sent to another address, the page drawn again. */
interface Around {
  readonly reporter: ErrorReporter;
  readonly go: (url: string) => void;
  readonly redraw: () => void;
}

/** GanttApp's acts over the sign-in, the page drawn again after each: a refused one may have found another client there. */
function actsOver(
  keeper: CopySignInKeeper,
  { go, redraw }: Around,
): Pick<GoogleSignIn, 'onSave' | 'onTest' | 'onCancel' | 'onRemove'> {
  const redrawnOnRefusal = <T>(act: Promise<T>): Promise<T> =>
    act.catch((refusal: unknown) => {
      redraw();
      throw refusal;
    });
  const drawn = async (change: Promise<CopySignIn>): Promise<GoogleClientState> => {
    const now = await redrawnOnRefusal(change);
    redraw();
    return clientOf(now);
  };
  return {
    onSave: ({ clientId, audience, secret }) =>
      drawn(keeper.save({ clientId, secret: secret ?? null, audience: KEPT[audience] })),
    onTest: async () => {
      go(trialOf(await redrawnOnRefusal(keeper.toTry())));
      return new Promise(() => undefined);
    },
    onCancel: () => drawn(keeper.drop()),
    onRemove: () => drawn(keeper.remove()),
  };
}

/** The sign-in of an open page: when it is first read, its props at each draw, and reading it again. */
interface SignInHere {
  readonly opened: Promise<void>;
  readonly props: () => Pick<GanttAppProps, 'googleSignIn'>;
  readonly again: () => Promise<() => void>;
}

/** The copy's sign-in for this page: no props where the server does not let this person set it up. */
export function openGoogleSignIn(store: CopySignInStore, around: Around): SignInHere {
  const keeper = new CopySignInKeeper(store, around.reporter);
  const acts = actsOver(keeper, around);
  return {
    opened: keeper.open(),
    props: () => {
      const signIn = keeper.shown();
      if (signIn === null) return {};
      const { redirect, otherWays, willLinkOwner } = signIn;
      return { googleSignIn: { ...clientOf(signIn), redirect, otherWays, becomesOwner: willLinkOwner, ...acts } };
    },
    again: () => keeper.again(),
  };
}
