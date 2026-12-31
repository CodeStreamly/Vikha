// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whoever joined by an invitation is on the team over HTTP (#827): once they open the page they are among the people of
 * the plan, by the name they chose, are given tasks and make what their role lets them, and their role stays as given.
 *
 * @remarks
 * Called without a socket, as the router answers, over the copy in memory of `test/waiting.ts`: Dana made Acme, with no
 * tracker, and invited Omar.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { z } from 'zod';
import type { SignedIn } from '../../src/application/signInPorts.ts';
import type { WorkspaceEdit } from '../../src/domain/workspaceChange.ts';
import { makeEmail } from '../factories.ts';
import { HostBrowser, type AnswerAt } from '../hostBrowser.ts';
import { makeSentInvitation } from '../inviting.ts';
import { makeAdding, makeAsked } from '../ownProjects.ts';
import { makeTaskAdding } from '../ownTasks.ts';
import { dataAddress, makePicture } from '../profiles.ts';
import { makeSignedIn } from '../signingIn.ts';
import { makeEntered } from '../switching.ts';
import { makeSentTimeOff, makeTimeOffChange } from '../timeOff.ts';
import { signInAt } from '../visiting.ts';
import { heldAs, holding, makeOmar, NET, waitingCopy } from '../waiting.ts';
import { makeWorkspaceSecrets, makeWorkspaceSettings } from '../workspaces.ts';

/** Acme's id, and where it is opened. */
const [ACME_ID, ACME] = ['workspace-2', 'https://acme.vikha.acme.example'];

/** Omar's address, and his id at the sign-in server, which his card has. */
const [OMAR, OMARS_ID] = [makeEmail('omar'), 'person-2'];

/** The copy, Omar's browser on it. */
type Copy = Awaited<ReturnType<typeof waitingCopy>>;

/** Omar's place in Acme: as finance unless a test says. */
function makePlace(over: Partial<WorkspaceMember> = {}): WorkspaceMember {
  return workspaceMember({ email: OMAR, person: null, role: 'finance', ...over });
}

/** The copy on which Dana has just made Acme, connected to nothing; Omar's account is the one that signs in. */
async function danasAcme(account = makeOmar()): Promise<Copy> {
  const copy = await waitingCopy({ account, isEmpty: true });
  const { id, email, name } = makeSignedIn();
  await copy.named.workspaces.make({ id, email, name }, { name: 'Acme', address: null, start: 'empty' });
  return copy;
}

/** The same, Omar invited to this place, signed in and in Acme since a moment ago, its page not opened yet. */
async function omarJoined(place = makePlace(), account?: SignedIn): Promise<Copy> {
  const copy = await danasAcme(account);
  const sent = makeSentInvitation('token');
  const judge = (): WorkspaceMember => ({ ...place, state: 'invited' });
  await copy.store.send(ACME_ID, { ...sent, change: { ...sent.change, judge } });
  await signInAt(copy.browser, NET);
  const body = { workspace: ACME_ID, email: OMAR };
  await copy.browser.ask(`${NET}/api/invitations/accept-open`, { method: 'POST', body });
  return copy;
}

/** The session, as far as these tests read its person. */
const SESSION = z.object({
  person: z.object({
    member: z.string().nullable(),
    rights: z.object({ role: z.string(), access: z.unknown(), state: z.string() }),
  }),
});

/** Acme as one browser has it open: the browser, and the address it opens Acme at. */
interface Page {
  readonly browser: HostBrowser;
  readonly at: string;
}

/** Omar's browser at Acme's address. */
function omarsPage({ browser }: Copy): Page {
  return { browser, at: ACME };
}

/** What Acme answers this page, a body sent with the POST unless another method is said. */
function asked({ browser, at }: Page, path: string, body?: object, method = 'POST'): Promise<AnswerAt> {
  return browser.ask(`${at}${path}`, body === undefined ? {} : { method, body });
}

/** Acme's page opened by Omar: who the session says he is on the team, and what he may do there. */
async function opened(copy: Copy): Promise<z.infer<typeof SESSION>['person']> {
  return SESSION.parse((await asked(omarsPage(copy), '/api/session')).body).person;
}

/** Dana's browser, Acme the one workspace it is in, so the copy's own address opens it. */
function danasBrowser(copy: Copy): Page {
  const browser = new HostBrowser(copy.app);
  holding({ ...copy, browser }, NET, [heldAs(copy, makeSignedIn(), { entered: [makeEntered({ id: ACME_ID })] })]);
  return { browser, at: NET };
}

/** A plan, as far as these tests read it. */
const PLAN = z.object({
  plan: z.object({
    people: z.array(z.object({ id: z.string(), name: z.string(), picture: z.string().nullish() })),
    items: z.array(z.object({ title: z.string(), assignee: z.string().nullish() })),
  }),
});

/** The plan of Acme as this page is sent it. */
async function planIn(page: Page): Promise<z.infer<typeof PLAN>['plan']> {
  return PLAN.parse((await asked(page, '/api/plan')).body).plan;
}

/** The people of Acme as Dana is sent them, each with their name. */
async function danaSees(copy: Copy): Promise<string[][]> {
  return (await planIn(danasBrowser(copy))).people.map(({ id, name }) => [id, name]);
}

/** Dana, as Acme's plan names her. */
const DANA = ['person-1', 'Dana'];

test('AC1: whoever joined is on the team by the address they signed in with, and among the plan’s people', async () => {
  const copy = await omarJoined();
  const before = await danaSees(copy);
  const { member } = await opened(copy);
  const { settings } = copy.named.first.copy.held() ?? {};
  assert.deepEqual([before, member, await danaSees(copy)], [[DANA], OMARS_ID, [DANA, [OMARS_ID, 'Omar']]]);
  assert.deepEqual(settings?.team?.person?.[1], { name: 'Omar', account: OMARS_ID, email: OMAR });
});

test('AC2: they change their name and photo, and a teammate sees both', async () => {
  const copy = await omarJoined();
  const { member } = await opened(copy);
  const face = { person: member, name: 'Omar Haddad', picture: dataAddress(makePicture('a')) };
  const { status } = await asked(omarsPage(copy), '/api/profile', face, 'PUT');
  const { people } = await planIn(danasBrowser(copy));
  const picture = `/api/people/${OMARS_ID}/picture?v=a`;
  const shown = people.map((person) => [person.id, person.name, person.picture]);
  const photo = await asked(danasBrowser(copy), picture);
  assert.deepEqual([status, shown[1], photo.status], [200, [OMARS_ID, 'Omar Haddad', picture], 200]);
});

test('AC3: the name given on the first visit is shown, not the address an account with no name goes by', async () => {
  const copy = await omarJoined(makePlace(), makeOmar({ name: OMAR }));
  const { member } = await opened(copy);
  await asked(omarsPage(copy), '/api/profile', { person: member, name: 'Omar Haddad' }, 'PUT');
  assert.deepEqual(await danaSees(copy), [DANA, [OMARS_ID, 'Omar Haddad']]);
});

test('AC3: before they give one, nobody is sent the address of an account with no name', async () => {
  const copy = await omarJoined(makePlace({ role: 'observer' }), makeOmar({ name: OMAR }));
  const { member } = await opened(copy);
  const { body } = await asked(omarsPage(copy), '/api/plan');
  assert.deepEqual([member, JSON.stringify(body).includes(OMAR)], [OMARS_ID, false]);
  assert.deepEqual(await danaSees(copy), [DANA, [OMARS_ID, OMAR.slice(0, OMAR.indexOf('@'))]]);
});

/** Dana makes «Harbor» and gives Omar a task of it: the status of each. */
async function givenByDana(copy: Copy): Promise<number[]> {
  const dana = danasBrowser(copy);
  const made = await asked(dana, '/api/projects', { project: makeAsked(), change: makeAdding() });
  const given = await asked(dana, '/api/tasks', makeTaskAdding({ assignee: OMARS_ID }));
  return [made.status, given.status];
}

test('AC4: a task is given to them', async () => {
  const copy = await omarJoined();
  await opened(copy);
  const statuses = await givenByDana(copy);
  const { items } = await planIn(danasBrowser(copy));
  assert.deepEqual([statuses, items], [[200, 200], [{ title: 'Checkout', assignee: OMARS_ID }]]);
});

test('AC5: one who joined before is put on the team the next time they come in, once, their name kept', async () => {
  const copy = await danasAcme();
  const { members, profiles, store } = copy.named.first;
  await members.keep(ACME_ID, { member: makePlace(), by: OMAR, note: 'Joined' });
  await profiles.keep(OMAR, { name: 'Omar Haddad' });
  await signInAt(copy.browser, NET);
  const came = [(await opened(copy)).member, (await opened(copy)).member];
  assert.deepEqual(
    [came, await danaSees(copy)],
    [
      [OMARS_ID, OMARS_ID],
      [DANA, [OMARS_ID, 'Omar Haddad']],
    ],
  );
  assert.deepEqual(store.log, [{ by: OMAR, comment: '', summary: 'Omar, invited, is on the team' }]);
});

test('AC6: their role and rights stay as the invitation gave them', async () => {
  const place = makePlace({ access: { projects: ['harbor'], areas: { load: 'none' } } });
  const copy = await omarJoined(place);
  const { members } = copy.named.first;
  const changes = members.changes.length;
  const { member, rights } = await opened(copy);
  const { role, access, state } = rights;
  assert.deepEqual(
    [member, { role, access, state }, await members.kept(ACME_ID), members.changes.length],
    [
      OMARS_ID,
      { role: 'finance', access: { projects: ['harbor'], areas: { load: 'none' } }, state: 'active' },
      [place],
      changes,
    ],
  );
});

test('a client who joined is on no team: the plan names them nowhere, and nothing is kept of it', async () => {
  const copy = await omarJoined(makePlace({ role: 'client' }));
  const { member } = await opened(copy);
  assert.deepEqual([member, await danaSees(copy), copy.named.first.store.log], [null, [DANA], []]);
});

test('somebody on the team who left the workspace is let into it no more, though their card stays', async () => {
  const copy = await omarJoined();
  await opened(copy);
  await copy.named.first.members.keep(ACME_ID, { member: makePlace({ state: 'left' }), by: makeEmail(), note: 'Left' });
  const answers = [await asked(omarsPage(copy), '/api/session'), await asked(omarsPage(copy), '/api/plan')];
  assert.deepEqual([answers.map(({ status }) => status), (await danaSees(copy)).length], [[401, 401], 2]);
});

/** Acme's tasks pulled from a tracker. */
const connected: WorkspaceEdit = (held) => {
  const { tracker } = makeWorkspaceSettings();
  return { ...held, settings: { ...held.settings, tracker }, secrets: makeWorkspaceSecrets() };
};

test('whoever joins a workspace that pulls its tasks from a tracker gets no place of their own on its team', async () => {
  const copy = await omarJoined();
  await copy.named.first.copy.edit(connected, { by: makeEmail(), comment: '', summary: 'Tracker' });
  const { member } = await opened(copy);
  assert.deepEqual([member, copy.named.first.store.log.length], [null, 1]);
});

test('an invited manager makes a project where no tracker is connected, signed by them', async () => {
  const copy = await omarJoined(makePlace({ role: 'manager' }));
  await opened(copy);
  const answer = await asked(omarsPage(copy), '/api/projects', { project: makeAsked(), change: makeAdding() });
  const made = z.object({ project: z.object({ log: z.array(z.object({ by: z.string() })) }) });
  assert.deepEqual([answer.status, made.parse(answer.body).project.log], [200, [{ by: OMARS_ID }]]);
});

test('an invited member asks for time off where no tracker is connected', async () => {
  const copy = await omarJoined(makePlace({ role: 'member' }));
  const { member } = await opened(copy);
  const [off, change] = [makeSentTimeOff({ person: member ?? 'nobody' }), makeTimeOffChange('timeOff.ask')];
  const { status, body } = await asked(omarsPage(copy), '/api/time-off', { id: null, seen: 0, off, change });
  const kept = z.object({ timeOff: z.object({ person: z.string(), state: z.string() }) });
  assert.deepEqual([status, kept.parse(body).timeOff], [200, { person: OMARS_ID, state: 'asked' }]);
});
