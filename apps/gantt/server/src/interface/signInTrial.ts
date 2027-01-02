// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The trial of the copy's own Google client over HTTP (#237): `GET /auth/trial?page=<page>&client=<id>&set=<moment>`
 * sends the browser to Google with the client on trial, or the one in use while none is, and `/auth/back`
 * (`startAndBack.ts`) hands what comes back here.
 *
 * @remarks
 * `client` and `set` are the client the person saw as they asked, its `clientId` and `setAt`: when another is kept by
 * then none begins, since what the page told them before the trial was of that one. A browser is where a trial is asked
 * for, so one that cannot begin ends on `page` (`domain/returnPage.ts`) with `signIn=<reason>` in the query, for anybody
 * but the copy's owner too; 404 as the routes that set the sign-in up (`signInSetup.ts`). Once begun, the browser ends
 * on `page` whatever came of the trial, with nothing told in its address: how the sign-in stands is read from
 * `GET /api/copy/sign-in`. No session begins.
 *
 * On a copy on its own machine, the account passed by a person who entered by a name becomes the account of their
 * workspace's owner, also where its team names that address: whoever passes holds the account, and Settings says
 * before the trial whose it becomes. From then on that account alone opens the workspace, and a name given back to it by
 * hand (`openByNameCommand.ts`) does so no more. Each workspace there keeps its owner's pass (`domain/ownersPass.ts`), the client
 * naming only the last of all. A pass that changed something is a line in the history, as each change is.
 *
 * @security the end of a trial - only in the browser that began it, for the person who began it, who may still set the
 * sign-in up; anything else changes nothing
 */
import type { Hono } from 'hono';
import { afterKept } from '../application/afterSave.ts';
import type { NotBegun, SignInTrial, TrialAnswer, TrialPass } from '../application/signInTrial.ts';
import type { CopyWorkspace } from '../application/workspace.ts';
import { ownersAccount, passKept } from '../domain/ownersAccount.ts';
import { isSamePass, passOf } from '../domain/ownersPass.ts';
import { returnPage, START, toldOn } from '../domain/returnPage.ts';
import { roleIn, type Workspace } from '../domain/workspace.ts';
import { json, siteOrigin, type Bound, type Ctx } from './answering.ts';
import { begunLine, NO_BEGUN, type BegunTrial, type TrialBegun } from './begunSignIn.ts';
import { isOwnerOfCopy } from './copyOwner.ts';
import { isLocalCopy } from './hosts.ts';
import { requestPerson, type Found } from './requestPerson.ts';
import { servicesIn } from './requestWorkspace.ts';
import type { Services, ServedWorkspaces } from './services.ts';
import { backHere, sentTo } from './signInAnswers.ts';
import { doorsOf } from './signIns.ts';
import { ownerAsking, OWNERS_ONLY, setupLine, unchanged, type Setting } from './signInSetup.ts';

/** What the page is told where no trial began. */
const NOT_BEGUN = {
  none: 'There is no client to try: save its id and its secret first',
  another: 'What is saved here changed meanwhile: look at it, then test again',
} as const satisfies Record<NotBegun, string>;

/** A pass in the history when all it changed is whose account the workspace's owner enters with. */
const LINKED = "the owner's account is the one that passed the test";

/** A pass in the history when all it changed is that the workspace keeps it. */
const PASSED = "the owner's account passed the test";

/** A trial, and the person its answer comes from. */
interface Finishing {
  readonly found: Found;
  readonly trial: BegunTrial;
}

/** What the browser kept of the trial, and the person its answer comes from. */
interface Answering {
  readonly found: Found;
  readonly begun: TrialBegun;
}

/** The trial begun at the address of this request, of the client its page showed; else why none began. */
function beginning(c: Ctx, trial: SignInTrial): ReturnType<SignInTrial['begin']> {
  return trial.begin(backHere(c), { id: c.req.query('client'), setAt: c.req.query('set') });
}

/** The pass of the trial this browser began, by what it brought back; null when none passed. */
function passing(c: Ctx, trial: SignInTrial, { found, begun }: Answering): ReturnType<SignInTrial['finish']> {
  const as = found.name === null ? found.person.email : null;
  return trial.finish({ attempt: begun.trial.attempt, proof: begun.proof }, answerIn(c), as);
}

/** The page the trial was asked for from, which the browser ends on. */
function pageOf(c: Ctx): string {
  return returnPage(c.req.query('page') ?? START, siteOrigin(c));
}

/** The browser sent back to the page it asked from, told why no trial began, and that it was no sign-in. */
function notBegun(c: Ctx, reason: string): Response {
  return sentTo(c, toldOn(pageOf(c), `signIn=${encodeURIComponent(reason)}&signInWhy=trial`), []);
}

/** The browser sent to the provider with the trial it begins, or back with why none began. */
async function trialBegun(c: Ctx, { setup, person }: Setting): Promise<Response> {
  const begun = await beginning(c, setup.trial);
  if (typeof begun === 'string') return notBegun(c, NOT_BEGUN[begun]);
  const { attempt, proof, url } = begun;
  const workspace = servicesIn(c).workspace.held()?.id ?? '';
  const trial = { attempt, by: person.email.toLowerCase(), workspace };
  return sentTo(c, url, [begunLine({ proof, page: pageOf(c), trial })]);
}

/** `GET /auth/trial`, `first` the services of the copy's first workspace. */
export function signInTrialRoutes(app: Hono<Bound>, first: Services): void {
  app.get('/auth/trial', async (c) => {
    const setup = first.signInSetup;
    if (setup === null) return json(c, 404, { error: 'Not Found' });
    const person = await ownerAsking(c, first);
    return person === null ? notBegun(c, OWNERS_ONLY) : trialBegun(c, { setup, person });
  });
}

/** Whether the person found began the trial, and may still set the copy's sign-in up. */
async function mayFinish(c: Ctx, served: ServedWorkspaces, { found, trial }: Finishing): Promise<boolean> {
  const { person } = found;
  if (person.email.toLowerCase() !== trial.by) return false;
  const membership = await served.switcher.memberIn(trial.workspace, person.email);
  return isOwnerOfCopy(c, served.first(), { email: person.email, isAllowedHere: membership?.role === 'owner' });
}

/** A trial that passed, and what its pass changed. */
interface Passed extends Finishing {
  readonly pass: TrialPass;
}

/** What a pass changed of the client in use, as the history says it; null when nothing. */
function changeIn({ isAnother, movedTo }: TrialPass): string | null {
  const moved = movedTo === null ? null : `now for the accounts of ${movedTo}`;
  if (!isAnother) return moved;
  return moved === null ? 'switched on' : `switched on, ${moved}`;
}

/** What a pass that changed nothing of the client is to the workspace it is of, as its history says it; null when nothing. */
function newsIn(held: Workspace, { account, client }: TrialPass): string | null {
  if (roleIn(held.settings, account.email) !== 'owner') return LINKED;
  const { signInPass, ownerName } = held.settings;
  return ownerName === undefined && isSamePass(signInPass, passOf(account, client)) ? null : PASSED;
}

/**
 * On the copy's own machine: the pass kept in the workspace it is of, the account its owner's where they came by a name;
 * a line in its history says what that changed, and nothing is written where it changed nothing or the workspace was
 * deleted meanwhile.
 */
async function keptIn(workspace: CopyWorkspace, { found, pass }: Passed): Promise<void> {
  const { account, client } = pass;
  const held = await workspace.nameRead();
  const what = held === null ? null : (changeIn(pass) ?? newsIn(held, pass));
  if (what === null) return;
  const [linked, kept] = [ownersAccount(account.email), passKept(passOf(account, client))];
  await workspace.edit((from, fixed) => kept(linked(from, fixed), fixed), setupLine(found.person, what));
}

/**
 * What the pass changed written where it belongs: in the workspace it is of, on a server in the copy's first alone.
 *
 * @remarks
 * The workspace is found by itself, not by the person: once the client is in use, one who came by a name may be in it no
 * more.
 */
async function changeWritten(c: Ctx, served: ServedWorkspaces, passed: Passed): Promise<void> {
  const { found, trial, pass } = passed;
  if (isLocalCopy(c)) {
    const services = await served.of(trial.workspace);
    if (services !== null) await keptIn(services.workspace, passed);
    return;
  }
  const what = changeIn(pass);
  if (what !== null) await served.first().workspace.edit(unchanged, setupLine(found.person, what));
}

/** What the browser brought back from the provider. */
function answerIn(c: Ctx): TrialAnswer {
  const [code, error] = [c.req.query('code'), c.req.query('error')];
  return { state: c.req.query('state'), code, error, description: c.req.query('error_description') };
}

/** The trial finished by this person, where they may; what a pass changed written into the history. */
async function finished(c: Ctx, served: ServedWorkspaces, { found, begun }: Answering): Promise<void> {
  const { trial } = begun;
  const setup = served.first().signInSetup;
  if (setup === null || !(await mayFinish(c, served, { found, trial }))) return;
  const pass = await passing(c, setup.trial, { found, begun });
  if (pass !== null) await afterKept(() => changeWritten(c, served, { found, trial, pass }));
}

/** The answer to the trial this browser began, wherever it leads: the browser ends on the page the trial began at. */
export async function trialAnswered(c: Ctx, served: ServedWorkspaces, begun: TrialBegun): Promise<Response> {
  const found = await requestPerson(c, doorsOf(c, served.first()), served);
  if (found === null) return sentTo(c, begun.page, [NO_BEGUN]);
  await finished(c, served, { found, begun });
  return sentTo(c, begun.page, [NO_BEGUN]);
}
