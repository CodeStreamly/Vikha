// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The start and the answer of a sign-in over HTTP: `/auth/start/<way>` sends the browser to the provider or the sign-in
 * server, `/auth/back` takes the answer and keeps the session in the browser's cookies.
 *
 * @remarks
 * With the copy's own client the provider answers at one address (`application/signInReturns.ts`), which sends the
 * answer on, as it came, to the one the sign-in began at, where the browser's cookie is. A sign-in ends on the page of
 * the copy it started from, which the start names (`?page=/workspace/delete`) and the cookie keeps; on the copy's start
 * when it names none, or one it may not end on (`domain/returnPage.ts`). A refused or cancelled one goes back there
 * with `signIn=<reason>` in the query and, beside the sentence, the fixed kind the page has words of its own for:
 * `signInWhy=cancelled`, `expired`, or `AccessDenied` for an account in no workspace, with its address in
 * `signInAccount`. An answer to no sign-in the browser keeps ends so on the start, also before the copy's first client is
 * in use, when only its trial is answered here. The tokens never reach the page, a log line or an error report.
 *
 * It opens the workspace at the address, else the one the browser had open, else the person's first. A person in more
 * than one, or whom an invitation waits for, whose sign-in ends on the start of the copy's own address, has none
 * opened: the page lists theirs to pick from (#388, `arriving.ts`). Nor has a person who is in none, new to the copy or
 * let in by an invitation alone: their sign-in ends on that start, whatever page it began on, and on the copy's own
 * machine on the start of the address it began at (#766).
 *
 * On a copy on its own machine anyone's account comes in, as by a name (`who.ts`), and on a server anyone's while the
 * copy holds no workspace; nothing is made for either before they ask for it (#386).
 *
 * One begun on an invitation's page lets its person in by the invitation the browser keeps (`invitations.ts`), and ends
 * where its workspace asks them for their name and photo; a refused one goes back to that page, beside the sentence
 * `reason=<why>` when it is the invitation that refused (`unproven`: nobody vouches for the account's address), and
 * `account=<address>` when another account is what mends it.
 */
import type { Hono } from 'hono';
import { afterKept } from '../application/afterSave.ts';
import type { InvitationService } from '../application/invitations.ts';
import type { SignInService } from '../application/signIn.ts';
import type { Entrance, Finished, NotSignedIn, Session, SignedIn } from '../application/signInPorts.ts';
import type { KeptSignIn } from '../application/switcher.ts';
import { FIRST_VISIT, INVITE_PAGE, type InvitationRefusal } from '../domain/invitation.ts';
import { returnPage, START, toldOn } from '../domain/returnPage.ts';
import { json, siteOrigin, type Bound, type Ctx } from './answering.ts';
import { arriving } from './arriving.ts';
import { begunLine, begunOf, begunSignIn, isTrial, NO_BEGUN } from './begunSignIn.ts';
import { cookieOf } from './cookies.ts';
import { isLocalCopy } from './hosts.ts';
import { inviteKept, NO_INVITE } from './inviteCookie.ts';
import { homeStart } from './places.ts';
import type { ServedWorkspaces, Services } from './services.ts';
import { backHere, sentTo } from './signInAnswers.ts';
import { nowOf, OPEN, signInOf, slotFor } from './signIns.ts';
import { trialAnswered } from './signInTrial.ts';

/** Told to a person who cancelled at a provider that gives no words of its own. */
const CANCELLED = 'The sign-in was cancelled';

/** Told to a person whose invitation the browser keeps no more. */
const OPEN_AGAIN = 'Open the invitation link again, then sign in';

/** What a provider's answer carries: the code and the state, or why there is none. */
const ANSWERED: readonly string[] = ['code', 'state', 'error', 'error_description'];

/** The answer where there is nothing. */
function notFound(c: Ctx): Response {
  return json(c, 404, { error: 'Not Found' });
}

/** The page the browser's sign-in ends on: the copy's start when it began none. */
function endOf(c: Ctx): string {
  return begunSignIn(c)?.page ?? START;
}

/**
 * What the page is told beside the sentence: an invitation's, why it did not let its person in, and the account refused;
 * any other, the fixed kind of the sign-in's end, and whose account it was.
 */
interface Told {
  readonly reason?: InvitationRefusal | 'unproven';
  readonly account?: string;
  readonly signInWhy?: 'cancelled' | 'expired' | 'AccessDenied';
  readonly signInAccount?: string;
}

/** The page the sign-in started from, told why it did not happen. */
function refused(c: Ctx, reason: string, beside: Told = {}): Response {
  const told = Object.entries({ signIn: reason, ...beside }).map(
    ([name, value]) => `${name}=${encodeURIComponent(value)}`,
  );
  return sentTo(c, toldOn(endOf(c), told.join('&')), [NO_BEGUN]);
}

/** The page told that the sign-in ran out, or is not one this copy or browser began. */
function ranOut(c: Ctx): Response {
  return refused(c, 'The sign-in expired; start it again', { signInWhy: 'expired' });
}

/** The invitation's page told why it did not let its person in: an address nobody vouches for proves nobody. */
function notJoined(c: Ctx, { reason, why, invitation, account }: NotSignedIn): Response {
  const kind = why === 'address not vouched for' ? 'unproven' : invitation;
  if (kind === undefined) return refused(c, reason);
  return refused(c, reason, { reason: kind, ...(account === undefined ? {} : { account }) });
}

/** The page told that nobody came in: the account in no workspace by its kind, any other end by its sentence alone. */
function notIn(c: Ctx, { reason, stranger }: NotSignedIn): Response {
  if (stranger === undefined) return refused(c, reason);
  return refused(c, reason, { signInWhy: 'AccessDenied', signInAccount: stranger });
}

/** The start an account in no workspace ends on: on the copy's own machine of the address it began at (#766), else of the copy's. */
function ownStart(c: Ctx): string {
  return isLocalCopy(c) ? START : homeStart(c);
}

/** A sign-in the copy let in, and where it ends: the workspace asked for, the page, and the cookies dropped there. */
interface Coming {
  readonly person: SignedIn;
  readonly session: Session;
  readonly asked: string | null;
  readonly page: string;
  readonly dropped: readonly string[];
}

/**
 * The account's session kept, the workspace it is served entered with it and opened, on the page it ends on.
 *
 * @remarks
 * Where the workspace at the address is asked for, that one is entered, or none when the person is not in it: the
 * page is then told so. A person who is to choose their workspace has none opened (`arriving.ts`). An account in no
 * workspace enters none, and ends on a start that lists what is its own (`ownStart`).
 */
async function signedInto(c: Ctx, served: ServedWorkspaces, coming: Coming): Promise<Response> {
  const { person, session, asked, page, dropped } = coming;
  const { workspace: copy, reporter } = await served.forPerson(person.email, asked);
  const at = c.get('at');
  const id = at?.id === asked ? at.id : copy.held()?.id;
  const workspace = id === undefined ? null : await served.switcher.memberIn(id, person.email);
  const way = { kind: 'account', session, email: person.email } as const;
  const signIn: KeptSignIn = { slot: slotFor('account', person.id), at: nowOf(c), way, entered: [] };
  const { entered, isInNone } =
    workspace === null
      ? { entered: null, isInNone: (await served.switcher.memberships(person.email)).length === 0 }
      : { entered: { id: workspace.id, name: workspace.name }, isInNone: false };
  const arrival = { email: person.email, signIn, workspace: entered, isAtStart: isInNone || page === START };
  const cookies = [...(await arriving(c, { served, reporter }, arrival)), ...dropped];
  return sentTo(c, isInNone ? ownStart(c) : page, cookies);
}

/** The browser's sign-in finished by this entrance; by the copy's own admission without one. */
type Finish = (entrance: Entrance | null) => Promise<Finished>;

/** Whether the sign-in began on an invitation's page, whatever its query. */
function isInvitePage(page: string): boolean {
  return page.split('?')[0] === INVITE_PAGE;
}

/** The way in the invitation with this token is, or why it is none. */
function entranceBy(invitations: InvitationService, token: string): ReturnType<InvitationService['entrance']> {
  return invitations.entrance(token);
}

/** The sign-in finished by the invitation the browser keeps: its workspace opened on their first visit, or why not. */
async function joined(c: Ctx, served: ServedWorkspaces, finish: Finish): Promise<Response> {
  const token = inviteKept(c);
  if (token === null) return refused(c, OPEN_AGAIN);
  const entrance = await entranceBy(served.first().invitations, token);
  if (!entrance.ok) return notJoined(c, entrance);
  const finished = await finish(entrance);
  if (!finished.ok) return notJoined(c, finished);
  const dropped = [NO_BEGUN, NO_INVITE];
  return afterKept(() => signedInto(c, served, { ...finished, asked: entrance.workspace, page: FIRST_VISIT, dropped }));
}

/**
 * The way in for an account on the copy's own machine: anyone's, as entering by a name is (#379).
 *
 * @security an account nobody added - none on a copy that answers a public name, nor at a workspace's own address,
 * where only the copy's people come in
 */
function ownMachine(c: Ctx, services: Services): Entrance | null {
  return isLocalCopy(c) && c.get('at') === undefined ? services.entry.entrance() : null;
}

/** The sign-in finished on the copy: the workspace asked for opened on the page it started from, or why not. */
async function cameIn(c: Ctx, served: ServedWorkspaces, finish: Finish): Promise<Response> {
  const finished = await finish(ownMachine(c, served.first()));
  if (!finished.ok) return notIn(c, finished);
  const asked = c.get('at')?.id ?? cookieOf(c, OPEN) ?? null;
  return signedInto(c, served, { ...finished, asked, page: endOf(c), dropped: [NO_BEGUN] });
}

/**
 * The page told why the provider signed nobody in, by its words or its code; null when it signed somebody in.
 *
 * @remarks
 * `access_denied` alone is a person who cancelled there. The sign-in server calls some refusals of its own so too, and
 * names each by an `error_code` beside it.
 */
function nobodyIn(c: Ctx): Response | null {
  const [error, words] = [c.req.query('error') ?? '', c.req.query('error_description') ?? ''];
  if (error === 'access_denied' && c.req.query('error_code') === undefined) {
    return refused(c, words === '' ? CANCELLED : words, { signInWhy: 'cancelled' });
  }
  const why = words === '' ? error : words;
  return why === '' ? null : refused(c, why);
}

/** The answer that came to this address, for the sign-in this browser began here: its session kept, or why not. */
async function answered(c: Ctx, signIn: SignInService, served: ServedWorkspaces): Promise<Response> {
  const [code, begun] = [c.req.query('code'), begunOf(c)];
  const nobody = nobodyIn(c);
  if (nobody !== null) return nobody;
  if (code === undefined || begun === null) return ranOut(c);
  const answer = { code, state: c.req.query('state') ?? '', back: backHere(c) };
  const finish: Finish = (entrance) => signIn.finish(answer, begun.proof, entrance);
  return isInvitePage(begun.page) ? joined(c, served, finish) : cameIn(c, served, finish);
}

/** The answer sent on, as the provider gave it, to the address its sign-in began at. */
function sentOn(c: Ctx, to: string): Response {
  const given = [...new URL(c.req.url).searchParams].filter(([name]) => ANSWERED.includes(name));
  return sentTo(c, `${to}?${new URLSearchParams(given).toString()}`, []);
}

/** The address the request's answer belongs at, a trial's too, which a copy without sign-in has; null when at none. */
function belongsAt(c: Ctx, signIn: SignInService | null, served: ServedWorkspaces): string | null {
  const state = c.req.query('state');
  if (signIn !== null) return signIn.belongsAt(state, backHere(c));
  return served.first().signInSetup?.trial.belongsAt(state) ?? null;
}

/**
 * The start and the answer of a sign-in: no start is found while the copy has none, and an answer then is one that
 * expired; the answer to the trial of a client is finished apart (`signInTrial.ts`).
 *
 * @security the address the provider answers at, open to anyone - the copy says where an answer belongs, and one that
 * belongs nowhere of its own goes nowhere but to the page's refusal
 */
export function startAndBack(app: Hono<Bound>, served: ServedWorkspaces): void {
  app.get('/auth/start/:way{[a-z_]{1,32}}', (c) => {
    const begun = signInOf(c)?.begin(c.req.param('way'), backHere(c)) ?? null;
    if (begun === null) return notFound(c);
    const page = returnPage(c.req.query('page') ?? START, siteOrigin(c));
    return sentTo(c, begun.url, [begunLine({ proof: begun.proof, page })]);
  });
  app.get('/auth/back', (c) => {
    const [signIn, begun] = [signInOf(c), begunSignIn(c)];
    const to = belongsAt(c, signIn, served);
    if (to !== null && to !== backHere(c)) return sentOn(c, to);
    if (begun !== null && isTrial(begun)) return trialAnswered(c, served, begun);
    return signIn === null || to === null ? ranOut(c) : answered(c, signIn, served);
  });
}
