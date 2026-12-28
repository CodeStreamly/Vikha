// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspaces chosen for an AI client, left behind while the person signs in to one more, and what that sign-in
 * brought back: the consent window's choice, or Settings → Connections'.
 *
 * @remarks
 * The choice waits in this tab and is taken by the next page of the copy that opens in it. The address a sign-in ends
 * on carries only a mark that one ended there: without it the person came back by themselves. An account in no workspace
 * ends on the copy's start whatever page it left, and one that is not in the workspace open opens another; the page then
 * goes back to where the choice was made, in the workspace open then.
 */
import type { ClientBack, ClientSpace } from '../../../design-system/index.d.ts';
import { isPageKept } from '@vikha/domain';
import type { ClientRights } from './ports.ts';
import type { PageSession } from './session.ts';
import { signInWays } from './who.ts';

/** A workspace chosen for a client, and what the client may do there. */
export interface ChosenPlace {
  readonly id: string;
  readonly rights: ClientRights;
}

/**
 * How a sign-in ended: whether an account came back from it, let in or not, which one (null: not known), and the
 * workspace it opened.
 */
export interface Came {
  readonly hasSignedIn: boolean;
  readonly email: string | null;
  readonly workspace: string | null;
}

/** A choice left behind by a person who went to sign in. */
export interface AwayChoice {
  /** The page it was made on, which the sign-in ends on. */
  readonly page: string;
  /** The workspace open then. */
  readonly workspace: string | null;
  /** The workspace the person signs in to; null: one this browser does not know. */
  readonly asked: string | null;
  /** The client, in Settings; null in the consent window, whose page names it. */
  readonly client: string | null;
  /** The workspaces this browser was signed in to. */
  readonly live: readonly string[];
  readonly chosen: readonly ChosenPlace[];
  /** How the sign-in ended, once it brought the person to another page than this one; null until then. */
  readonly came: Came | null;
}

/** Where a choice waits: this tab, over its loads. */
export interface AwayStore {
  /** Keep the choice, in place of the one before; throws when this browser keeps nothing. */
  keep(choice: AwayChoice): void;
  /** The choice, which waits no more; null when none does. */
  take(): AwayChoice | null;
}

/** How long a choice waits for the person to sign in: an hour. */
const LONGEST_WAIT = 3_600_000;

/** Whether a choice kept at one moment waited too long by another, both in milliseconds since the epoch. */
export function isWaitOver(keptAt: number, now: number): boolean {
  return now - keptAt > LONGEST_WAIT;
}

/** What the address of a page tells that a sign-in from it ended there. */
const MARK = 'came=1';

/** The page for a sign-in to end on, marked. */
export function markedPage(page: string): string {
  return `${page}${page.includes('?') ? '&' : '?'}${MARK}`;
}

/**
 * The way in by an account from this page to one more workspace; null where no account signs anybody in on the copy, and
 * for a page too long to come back to.
 */
export function wayFrom(session: Pick<PageSession, 'ways'>, page: string): string | null {
  return isPageKept(markedPage(page)) ? (signInWays(session)[0] ?? null) : null;
}

/** The page without the mark, and whether it had one. */
export function unmarked(marked: string): { readonly page: string; readonly isMarked: boolean } {
  const isMarked = marked.endsWith(`?${MARK}`) || marked.endsWith(`&${MARK}`);
  return { page: isMarked ? marked.slice(0, -MARK.length - 1) : marked, isMarked };
}

/** How a sign-in came back to its page: whether one was made, and the account refused as in no team; null: none was. */
export interface CameBack {
  readonly hasSignedIn: boolean;
  readonly stranger: string | null;
}

/** How the sign-in ended on the page this account has open in this workspace; an account that was refused is itself. */
export function cameBy({ hasSignedIn, stranger }: CameBack, { email, workspace }: Omit<Came, 'hasSignedIn'>): Came {
  if (stranger !== null) return { hasSignedIn: true, email: stranger, workspace: null };
  return { hasSignedIn, email, workspace };
}

/** The page a person is on with a choice waiting: which, the workspace open there, and how they came. */
export interface Arrival extends Came, CameBack {
  readonly page: string;
  /** Whether the account signed in is in no workspace. */
  readonly isInNone: boolean;
}

/** The copy's start, where a sign-in ends that could not end on its page. */
const START = '/';

/**
 * What the choice waiting for a page of the plan comes to there: how the sign-in ended when it is to be taken up, `isBack`
 * false when the page must go back to where it was made first; null when it waits for another page and is let go.
 */
export function landingOf(away: AwayChoice, at: Arrival): { readonly came: Came; readonly isBack: boolean } | null {
  if (away.came !== null) return at.page === away.page ? { came: away.came, isBack: true } : null;
  const [{ workspace }, came] = [at, cameBy(at, at)];
  if (at.isInNone) return { came, isBack: false };
  if (away.client === null) return null;
  if (at.page === away.page) return { came, isBack: workspace === null || workspace === away.workspace };
  return at.page === START ? { came: { hasSignedIn: false, email: null, workspace: null }, isBack: false } : null;
}

/** The workspace a sign-in to one not known then added: the one it opened, else the first that may be chosen. */
function addedTo(rows: readonly ClientSpace[], { live }: AwayChoice, opened: string | null): ClientSpace | undefined {
  const added = rows.filter(({ id, expired }) => expired !== true && !live.includes(id));
  return added.find(({ id }) => id === opened) ?? added.find(({ off }) => off === undefined) ?? added[0];
}

/** How the sign-in ended, over the workspaces as they are now. */
export function backOf(away: AwayChoice, came: Came, rows: readonly ClientSpace[]): ClientBack {
  const asked = rows.find(({ id, expired }) => id === away.asked && expired !== true);
  const found = away.asked === null ? addedTo(rows, away, came.workspace) : asked;
  if (found !== undefined) return { id: found.id, ok: true };
  if (!came.hasSignedIn) return { id: away.asked, ok: false };
  return { id: away.asked, ok: false, email: came.email, why: 'not-a-member' };
}

/** The ids of the workspaces this browser is signed in to. */
export function liveIn(rows: readonly ClientSpace[]): string[] {
  return rows.filter(({ expired }) => expired !== true).map(({ id }) => id);
}

/** The workspaces chosen, each with nothing but its rights. */
export function chosenIn(workspaces: readonly ChosenPlace[]): ChosenPlace[] {
  return Array.from(workspaces, ({ id, rights }) => ({ id, rights }));
}
