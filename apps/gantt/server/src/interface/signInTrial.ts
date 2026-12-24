// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The trial of the copy's own Google client over HTTP (#237): `GET /auth/trial?page=<page>` sends the browser to Google
 * with the client on trial, and `/auth/back` (`startAndBack.ts`) hands what comes back here.
 *
 * @remarks
 * 409 when no client whose secret opens is on trial; 403 and 404 as the routes that set the sign-in up
 * (`signInSetup.ts`). The browser ends on `page` (`domain/returnPage.ts`) whatever came of the trial, with nothing told
 * in its address: how the sign-in stands is read from `GET /api/copy/sign-in`. No session begins.
 *
 * On a copy on its own machine, the account passed by a person who entered by a name becomes the account of their
 * workspace's owner, also where its team names that address: whoever passes holds the account, and Settings says
 * before the trial whose it becomes. A pass is a line in the history, as each change is.
 *
 * @security the end of a trial - only in the browser that began it, for the person who began it, who may still set the
 * sign-in up; anything else changes nothing
 */
import type { Hono } from 'hono';
import type { SignInTrial, TrialAnswer } from '../application/signInTrial.ts';
import type { PassingAccount } from '../application/signInTrialPorts.ts';
import { ownersAccount } from '../domain/ownersAccount.ts';
import { returnPage, START } from '../domain/returnPage.ts';
import { json, siteOrigin, type Bound, type Ctx } from './answering.ts';
import { begunLine, NO_BEGUN, type BegunTrial, type TrialBegun } from './begunSignIn.ts';
import { cookieOf } from './cookies.ts';
import { isOwnerOfCopy } from './copyOwner.ts';
import { isLocalCopy } from './hosts.ts';
import { requestPerson, type Found } from './requestPerson.ts';
import { servicesIn } from './requestWorkspace.ts';
import type { Services, ServedWorkspaces } from './services.ts';
import { backHere, sentTo } from './signInAnswers.ts';
import { doorsOf, OPEN, renewedLines } from './signIns.ts';
import { forOwner, setupLine, unchanged } from './signInSetup.ts';

/** The answer where no trial can begin. */
const NOTHING_TO_TRY = 'There is no client to try: save its id and its secret first';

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

/** The trial begun at the address of this request; null when there is nothing to try. */
function beginning(c: Ctx, trial: SignInTrial): ReturnType<SignInTrial['begin']> {
  return trial.begin(backHere(c));
}

/** The account that passed the trial this browser began, by what it brought back; null when none did. */
function passing(c: Ctx, trial: SignInTrial, { found, begun }: Answering): ReturnType<SignInTrial['finish']> {
  const as = found.name === null ? found.person.email : null;
  return trial.finish({ attempt: begun.trial.attempt, proof: begun.proof }, answerIn(c), as);
}

/** `GET /auth/trial`, `first` the services of the copy's first workspace. */
export function signInTrialRoutes(app: Hono<Bound>, first: Services): void {
  app.get('/auth/trial', (c) =>
    forOwner(c, first, async ({ setup, person }) => {
      const begun = await beginning(c, setup.trial);
      if (begun === null) return json(c, 409, { error: NOTHING_TO_TRY });
      const { attempt, proof, url } = begun;
      const page = returnPage(c.req.query('page') ?? START, siteOrigin(c));
      const workspace = servicesIn(c).workspace.held()?.id ?? '';
      return sentTo(c, url, [
        begunLine({ proof, page, trial: { attempt, by: person.email.toLowerCase(), workspace } }),
      ]);
    }),
  );
}

/** Whether the person found began the trial, and may still set the copy's sign-in up. */
async function mayFinish(c: Ctx, served: ServedWorkspaces, { found, trial }: Finishing): Promise<boolean> {
  const { person } = found;
  if (person.email.toLowerCase() !== trial.by) return false;
  const membership = await served.switcher.memberIn(trial.workspace, person.email);
  return isOwnerOfCopy(c, served.first(), { email: person.email, isAllowedHere: membership?.role === 'owner' });
}

/** A trial that passed, and the account that came back. */
interface Passed extends Finishing {
  readonly account: PassingAccount;
}

/** The pass written into the history of the workspace it is of, the account kept as its owner's where they came by a name. */
async function switchedOn(c: Ctx, served: ServedWorkspaces, { found, trial, account }: Passed): Promise<void> {
  const { person, name } = found;
  const { workspace } = isLocalCopy(c) ? await served.forPerson(person.email, trial.workspace) : served.first();
  const edit = name === null ? unchanged : ownersAccount(account.email);
  await workspace.edit(edit, setupLine(person, 'switched on'));
}

/** What the browser brought back from the provider. */
function answerIn(c: Ctx): TrialAnswer {
  const [code, error] = [c.req.query('code'), c.req.query('error')];
  return { state: c.req.query('state') ?? '', code, error, description: c.req.query('error_description') };
}

/** The trial finished by this person, where they may; a pass written into the history. */
async function finished(c: Ctx, served: ServedWorkspaces, { found, begun }: Answering): Promise<void> {
  const { trial } = begun;
  const setup = served.first().signInSetup;
  if (setup === null || !(await mayFinish(c, served, { found, trial }))) return;
  const account = await passing(c, setup.trial, { found, begun });
  if (account !== null) await switchedOn(c, served, { found, trial, account });
}

/** The answer to the trial this browser began, wherever it leads: the browser ends on the page the trial began at. */
export async function trialAnswered(c: Ctx, served: ServedWorkspaces, begun: TrialBegun): Promise<Response> {
  const found = await requestPerson(c, doorsOf(c, served.first()), served);
  if (found === null) return sentTo(c, begun.page, [NO_BEGUN]);
  await finished(c, served, { found, begun });
  const { by, renewed } = found;
  const kept = renewed === null ? [] : renewedLines(by, renewed, cookieOf(c, OPEN));
  return sentTo(c, begun.page, [...kept, NO_BEGUN]);
}
