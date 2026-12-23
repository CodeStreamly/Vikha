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
 * when it names none, or one it may not end on (`domain/returnPage.ts`). A refused or cancelled one goes back there with
 * `signIn=<reason>` in the query, which the page shows on its sign-in screen. The tokens never reach the page, a log
 * line or an error report.
 */
import type { Hono } from 'hono';
import type { SignInService } from '../application/signIn.ts';
import type { Session, SignedIn } from '../application/signInPorts.ts';
import type { KeptSignIn } from '../application/switcher.ts';
import { returnPage, START } from '../domain/returnPage.ts';
import { json, siteOrigin, type Bound, type Ctx } from './answering.ts';
import { begunLine, begunSignIn, NO_BEGUN } from './begunSignIn.ts';
import { bare, cookieOf } from './cookies.ts';
import { entering } from './leftSignIns.ts';
import type { ServedWorkspaces } from './services.ts';
import { nowOf, OPEN, signInOf, slotFor } from './signIns.ts';

/** Told to a person whose sign-in ran out, or is not one this copy or browser began. */
const EXPIRED = 'The sign-in expired; start it again';

/** What a provider's answer carries: the code and the state, or why there is none. */
const ANSWERED: readonly string[] = ['code', 'state', 'error', 'error_description'];

/** The answer where there is nothing. */
function notFound(c: Ctx): Response {
  return json(c, 404, { error: 'Not Found' });
}

/** An answer sending the browser elsewhere, with these cookies set. */
function sentTo(c: Ctx, location: string, cookies: readonly string[]): Response {
  return bare(c, { status: 302, cookies, location });
}

/** The page the browser's sign-in ends on: the copy's start when it began none. */
function endOf(c: Ctx): string {
  return begunSignIn(c)?.page ?? START;
}

/** The page the sign-in started from, told why it did not happen. */
function refused(c: Ctx, reason: string): Response {
  const page = endOf(c);
  return sentTo(c, `${page}${page.includes('?') ? '&' : '?'}signIn=${encodeURIComponent(reason)}`, [NO_BEGUN]);
}

/**
 * The account's session kept, the workspace it is served entered with it and opened, back on the page it started from.
 *
 * @remarks
 * At a workspace's address that workspace is entered, or none when the person is not in it: the page is then told so.
 */
async function signedInto(
  c: Ctx,
  served: ServedWorkspaces,
  finished: { readonly person: SignedIn; readonly session: Session },
): Promise<Response> {
  const { person, session } = finished;
  const at = c.get('at');
  const { workspace: copy, reporter } = await served.forPerson(person.email, at?.id ?? cookieOf(c, OPEN) ?? null);
  const workspace = at === undefined ? copy.held() : await served.switcher.memberIn(at.id, person.email);
  const way = { kind: 'account', session, email: person.email } as const;
  const signIn: KeptSignIn = { slot: slotFor('account', person.id), at: nowOf(c), way, entered: [] };
  const entered = workspace === null ? null : { id: workspace.id, name: workspace.name };
  return sentTo(c, endOf(c), [...(await entering(c, reporter, { signIn, workspace: entered })), NO_BEGUN]);
}

/** The address the request's sign-in is answered at. */
function backHere(c: Ctx): string {
  return `${siteOrigin(c)}/auth/back`;
}

/** The answer that came to this address, for the sign-in this browser began here: its session kept, or why not. */
async function answered(c: Ctx, signIn: SignInService, served: ServedWorkspaces): Promise<Response> {
  const [code, begun] = [c.req.query('code'), begunSignIn(c)];
  const error = c.req.query('error_description') ?? c.req.query('error');
  if (error !== undefined) return refused(c, error);
  if (code === undefined || begun === null) return refused(c, EXPIRED);
  const finished = await signIn.finish({ code, state: c.req.query('state') ?? '', back: backHere(c) }, begun.proof);
  return finished.ok ? signedInto(c, served, finished) : refused(c, finished.reason);
}

/** The answer sent on, as the provider gave it, to the address its sign-in began at. */
function sentOn(c: Ctx, to: string): Response {
  const given = [...new URL(c.req.url).searchParams].filter(([name]) => ANSWERED.includes(name));
  return sentTo(c, `${to}?${new URLSearchParams(given).toString()}`, []);
}

/**
 * The start and the answer of a sign-in, not found while the copy has none.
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
    const signIn = signInOf(c);
    if (signIn === null) return notFound(c);
    const to = signIn.belongsAt(c.req.query('state'), backHere(c));
    if (to === null) return refused(c, EXPIRED);
    return to === backHere(c) ? answered(c, signIn, served) : sentOn(c, to);
  });
}
