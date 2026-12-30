// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Leaving a page to sign in to one more workspace for an AI client, and coming back to it with what was chosen there
 * (`application/awayChoice.ts`).
 *
 * @remarks
 * The page loads again where the choice was made when the sign-in ended elsewhere: on the copy's start, or in another
 * workspace, which is left for the one open before. A workspace that does not open again is reported, and the person
 * stays where they arrived, the choice let go.
 */
import {
  landingOf,
  markedPage,
  unmarked,
  wayFrom,
  type Arrival,
  type AwayChoice,
  type AwayStore,
} from '../application/awayChoice.ts';
import type { ErrorReporter } from '../application/ports.ts';
import { orReported } from '../application/fallback.ts';
import type { PageSession, WaitingAccount } from '../application/session.ts';
import { pageOf, strangerIn, type PageAddress, type SignInRefusal } from '../application/signInPage.ts';
import { openIn, type WorkspaceRow, type WorkspaceSource } from '../application/workspaces.ts';
import { startOf } from './signIn.ts';

/** The part of the window that is left and come back to. */
interface AwayHost {
  readonly location: PageAddress & { assign(url: string): void; reload(): void };
  readonly history: { replaceState(state: null, unused: string, url: string): void };
}

/** Where the choice waits, the workspaces at the server, and where a failure goes. */
interface AwayDeps {
  readonly store: AwayStore;
  readonly source: Pick<WorkspaceSource, 'open'>;
  readonly reporter: ErrorReporter;
}

/** The page the person arrived at: whether it is left for the one before, and the choice taken up when it is not. */
interface Landed {
  readonly isLeaving: boolean;
  readonly left: AwayChoice | null;
}

/** Signing in from the page a person opened to one more workspace, and the choice such a sign-in brought back. */
export interface SigningAway {
  /** The way in from the page as it is now; null where there is none. */
  readonly way: () => string | null;
  /** The page and the workspace they are on. */
  readonly here: () => Pick<AwayChoice, 'page' | 'workspace'>;
  /** Leave for a sign-in this way, with this choice kept. */
  readonly leave: (way: string, left: AwayChoice) => void;
  /** The choice brought back, how the sign-in ended told in it; null for none. */
  readonly left: AwayChoice | null;
}

/** The choice let go, or none that waited. */
const NOTHING: Landed = { isLeaving: false, left: null };

/** Keep the choice in this tab and start this way to sign in, to end on the page it was made on. */
export function leaveToSignIn(
  { location }: { readonly location: Pick<AwayHost['location'], 'assign'> },
  store: Pick<AwayStore, 'keep'>,
): (way: string, left: AwayChoice) => void {
  return (way, left) => {
    store.keep(left);
    location.assign(startOf(way, markedPage(left.page)));
  };
}

/** Open the workspace the choice was made in, then load its page again, how the sign-in ended kept with the choice. */
async function goBack({ location, history }: AwayHost, deps: AwayDeps, away: AwayChoice): Promise<Landed> {
  const { store, source, reporter } = deps;
  if (away.workspace !== null) {
    const { workspace } = away;
    const opening = (): Promise<true> => source.open(workspace).then(() => true);
    if ((await orReported(opening, reporter, { action: 'open the workspace signed in from' })) === null) return NOTHING;
  }
  store.keep(away);
  history.replaceState(null, '', away.page);
  location.reload();
  return { isLeaving: true, left: null };
}

/** Coming back to the page of the plan, by who is there. */
interface ComingBack {
  /** An account in no workspace: the page left for the one the choice was made on, else shown as it is. */
  readonly outside: (waiting: Pick<WaitingAccount, 'email'>, show: () => Promise<void>) => Promise<void>;
  /** Whoever the plan opens for, these workspaces of theirs read, with why their sign-in was refused; null: it was not. */
  readonly entered: (
    session: Pick<PageSession, 'person' | 'ways' | 'copyAddress'>,
    rows: readonly WorkspaceRow[] | null,
    refusal: SignInRefusal | null,
  ) => Promise<SigningAway & Pick<Landed, 'isLeaving'>>;
}

/** The account in no team that a sign-in from this page came back with; null when none did. */
function strangerBack(location: PageAddress): string | null {
  return unmarked(pageOf(location)).isMarked ? strangerIn(location.search) : null;
}

/** Whose account has the page, so whose sign-in ended on it; null at a workspace's own address, where it may be another's. */
function accountIn({ person, copyAddress }: Pick<PageSession, 'person' | 'copyAddress'>): string | null {
  return copyAddress === undefined ? (person?.email ?? null) : null;
}

/**
 * Coming back in this window to the choice that waits in it; what the sign-in told in the address is read at once, before
 * the page takes it out.
 *
 * @remarks
 * At a workspace's own address the page stays its person's, whichever account signed in from it, so that account is not
 * named.
 */
export function comingBack(window: AwayHost, deps: AwayDeps): ComingBack {
  const stranger = strangerBack(window.location);
  const land = async (who: Omit<Arrival, 'page' | 'stranger'>): Promise<Landed> => {
    const { page, isMarked } = unmarked(pageOf(window.location));
    if (isMarked) window.history.replaceState(null, '', page);
    const away = deps.store.take();
    const back = { hasSignedIn: who.hasSignedIn && (isMarked || who.isInNone), stranger };
    const landing = away && landingOf(away, { ...who, ...back, page });
    if (away === null || landing === null) return NOTHING;
    const left = { ...away, came: landing.came };
    return landing.isBack ? { isLeaving: false, left } : goBack(window, deps, left);
  };
  return {
    outside: async ({ email }, show) => {
      const { isLeaving } = await land({ email, workspace: null, isInNone: true, hasSignedIn: true });
      if (!isLeaving) await show();
    },
    entered: async (session, rows, refusal) => {
      const [workspace, email] = [openIn(rows ?? []) ?? null, accountIn(session)];
      const landed = await land({ email, workspace, isInNone: false, hasSignedIn: refusal === null });
      return {
        ...landed,
        way: () => wayFrom(session, pageOf(window.location)),
        here: () => ({ page: pageOf(window.location), workspace }),
        leave: leaveToSignIn(window, deps.store),
      };
    },
  };
}
