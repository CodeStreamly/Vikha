// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The team's access as the copy keeps it: the person signing in is found as owner, kept member or member of the team,
 * «Team and access» lists everyone, a change by someone who may edit the team is kept with who and why, and a copy
 * with no workspace has nobody and refuses a change.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { LostAnswerError, StoreAwayError } from '../../src/application/ports.ts';
import { TeamAccess } from '../../src/application/teamAccess.ts';
import type { CopyWorkspace } from '../../src/application/workspace.ts';
import type { RoleAsked } from '../../src/domain/changingRoles.ts';
import { NotAllowedError } from '../../src/domain/members.ts';
import { RefusedError } from '../../src/domain/recording.ts';
import type { PlanGround } from '../../src/domain/rights.ts';
import { makeAdded, makeOwnRole, makeRemoved, makeSeat } from '../changingRoles.ts';
import { makeSeedTeam, openCopy, openKeptCopy } from '../copying.ts';
import { copyOver, MemoryMembers } from '../memoryMembers.ts';
import { GIVING } from '../rights.ts';
import { KeptReports } from '../serving.ts';
import { makeEmail } from '../factories.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

/** The kept copy owned by Nadia, its team Dana and Pat. */
async function openNadias(): Promise<CopyWorkspace> {
  const settings = makeWorkspaceSettings({ team: makeSeedTeam(), owner: makeEmail('nadia') });
  return (await openKeptCopy({ settings })).copy;
}

/** That copy over members kept in memory. */
async function makeTeamAccess(): Promise<{ access: TeamAccess; store: MemoryMembers }> {
  const copy = await openNadias();
  const store = new MemoryMembers();
  return { access: new TeamAccess(copy, store), store };
}

/** Dana as finance. */
function makeDanaAsFinance(): WorkspaceMember {
  return workspaceMember({ email: makeEmail('Dana'), person: 'dev-1', role: 'finance' });
}

test('the owner changes Dana to finance: kept by her lower-case email, with who and why, and she signs in as it', async () => {
  const { access, store } = await makeTeamAccess();
  const kept = await access.change(makeEmail('Nadia'), makeDanaAsFinance(), 'books the invoices');
  assert.deepEqual(
    [kept.email, store.changes.map(({ by, note }) => [by, note]), (await access.memberOf(makeEmail('dana')))?.role],
    [makeEmail('dana'), [[makeEmail('nadia'), 'books the invoices']], 'finance'],
  );
});

test('«Team and access» lists the owner first, then the team who can sign in', async () => {
  const { access } = await makeTeamAccess();
  assert.deepEqual(
    (await access.members()).map((member) => [member.email, member.role]),
    [
      [makeEmail('nadia'), 'owner'],
      [makeEmail('dana'), 'member'],
    ],
  );
});

test('a member may not change anyone, and nothing is kept', async () => {
  const { access, store } = await makeTeamAccess();
  await assert.rejects(access.change(makeEmail('dana'), makeDanaAsFinance(), ''), NotAllowedError);
  assert.deepEqual(store.changes, []);
});

/** The access of a team whose Omar is a manager who gives roles, and his seat. */
async function withOmarGiving(): Promise<{ readonly access: TeamAccess; readonly omar: WorkspaceMember }> {
  const { access, store } = await makeTeamAccess();
  const omar = workspaceMember({ email: makeEmail('omar'), person: null, role: 'manager' });
  store.held.push(GIVING);
  await store.keep('workspace-1', { member: omar, by: makeEmail('nadia'), note: '' });
  return { access, omar };
}

test('of two changes at once the second is judged on what the first left, whoever makes it', async () => {
  const { access } = await withOmarGiving();
  const told = await Promise.allSettled([
    access.change(
      makeEmail('nadia'),
      { ...makeDanaAsFinance(), access: { areas: { settings: 'edit' } } },
      'keeps the books',
    ),
    access.change(makeEmail('omar'), { ...makeDanaAsFinance(), role: 'member' }, 'on the team'),
  ]);
  assert.deepEqual(
    [told.map(({ status }) => status), (await access.memberOf(makeEmail('dana')))?.role],
    [['fulfilled', 'rejected'], 'finance'],
  );
});

test('what a member may do goes by what the workspace lets their role do', async () => {
  const { access, omar } = await withOmarGiving();
  const plain = new TeamAccess((await openKeptCopy()).copy, new MemoryMembers());
  const may = [await access.rightsOf(omar, omar.email), await plain.rightsOf(omar, omar.email)];
  assert.deepEqual(
    may.map((rights) => rights.may('roles', 'change')),
    [true, false],
  );
});

test('one whose right to change people is taken away meanwhile changes nobody', async () => {
  const { access, omar } = await withOmarGiving();
  const told = await Promise.allSettled([
    access.change(makeEmail('nadia'), { ...omar, role: 'member' }, 'only works now'),
    access.change(makeEmail('omar'), { ...makeDanaAsFinance(), role: 'member' }, ''),
  ]);
  assert.deepEqual(
    told.map(({ status }) => status),
    ['fulfilled', 'rejected'],
  );
});

test('a copy with no workspace has nobody in it and refuses a change', async () => {
  const access = new TeamAccess((await openCopy()).copy, new MemoryMembers());
  const everybody = [await access.memberOf(makeEmail('nadia')), await access.members(), await access.projectMakers()];
  assert.deepEqual(everybody, [null, [], []]);
  await assert.rejects(access.change(makeEmail('nadia'), makeDanaAsFinance(), ''), {
    name: 'RefusedError',
    message: 'The copy holds no workspace',
  });
});

test('a plan that cannot be read leaves no project to somebody on one, and why is reported', async () => {
  const { copy } = await openKeptCopy();
  const [reports, away] = [new KeptReports(), new Error('The tracker is away')];
  const held = copyOver(copy, { ground: () => Promise.reject(away) });
  const access = new TeamAccess(held, new MemoryMembers(), { reporter: reports });
  const pat = workspaceMember({
    email: makeEmail(),
    person: null,
    role: 'manager',
    access: { projects: ['site'] },
  });
  const rights = await access.rightsOf(pat, pat.email);
  const { projects, people } = await access.space();
  assert.deepEqual(
    [rights.seen, projects, people, reports.reports.slice(0, 1)],
    [[], [], [], [[away, { action: 'read the plan the rights are of' }]]],
  );
});

/** What the database leaves unsaid of a save. */
const NO_ANSWER = new LostAnswerError('No answer');

/** Why a plan is not read though nothing is wrong with it, each with what it says it was caused by. */
const UNREAD: readonly (readonly [string, Error, Error | undefined])[] = [
  ['a busy database', new StoreAwayError('The database is busy'), undefined],
  ['a database that never said whether it kept a project the plan brought', NO_ANSWER, NO_ANSWER],
];

test.each(UNREAD)(
  '%s is told as away to whoever asks what a person may do, never taken for a plan with no project',
  async (_what, error, cause) => {
    const { copy } = await openKeptCopy();
    const reporter = new KeptReports();
    const held = copyOver(copy, { ground: () => Promise.reject(error) });
    const access = new TeamAccess(held, new MemoryMembers(), { reporter });
    const told: unknown = await access.space().catch((failure: unknown) => failure);
    assert.ok(told instanceof StoreAwayError);
    assert.deepEqual([told.message, told.cause, reporter.reports], [error.message, cause, []]);
  },
);

/** Dana's place while the plan is pulled. */
const FINANCE = { person: 'dev-1', role: 'finance' } as const;

/** The access of a copy whose plan is being pulled, Dana finance there; the pull's end, which her place changes before. */
async function whilePulled(change: (store: MemoryMembers) => Promise<void>): Promise<TeamAccess> {
  const { copy } = await openKeptCopy();
  const store = new MemoryMembers();
  await store.keep('workspace-1', { member: makeSeat('dana', FINANCE), by: makeEmail('nadia'), note: '' });
  const ground = async (): Promise<PlanGround> => {
    await change(store);
    return { projects: [{ id: 'site', team: ['dev-1'] }], people: [{ id: 'dev-1' }] };
  };
  return new TeamAccess(copyOver(copy, { ground }), store);
}

test('one who left while the plan was pulled has no rights once it has come, nor has a client they let in', async () => {
  const left = { member: makeSeat('dana', { ...FINANCE, state: 'left' }), by: makeEmail('nadia'), note: '' };
  const access = await whilePulled((store) => store.keep('workspace-1', left));
  const again = await whilePulled((store) => store.keep('workspace-1', left));
  assert.deepEqual(
    [await access.rightsNow(makeEmail()), await again.rightsNow(makeEmail(), undefined, 'grantedAs')],
    [null, null],
  );
});

test('a role changed while the plan was pulled gives the rights it has once the plan has come', async () => {
  const seesPayments = async (meanwhile: (store: MemoryMembers) => void): Promise<boolean | undefined> => {
    const access = await whilePulled((store) => {
      meanwhile(store);
      return Promise.resolve();
    });
    return (await access.rightsNow(makeEmail()))?.may('payments', 'see', 'site');
  };
  const isStillSeen = await seesPayments((store) => store.held.push({ id: 'finance', name: null, can: {} }));
  assert.deepEqual([await seesPayments(() => undefined), isStillSeen], [true, false]);
});

test('a role made is kept with who made it, and a member with it is told by its mark', async () => {
  const { access, store } = await makeTeamAccess();
  const making = { by: makeEmail('Nadia'), asked: makeAdded({ from: 'client', can: {} }), fresh: (): string => 'R-1' };
  const role = await access.changeRole(making, { agent: null, summary: 'Made a role', comment: '' });
  const word = async (id: string): Promise<string> => access.wordOf(makeSeat('omar', { role: id }));
  assert.deepEqual(
    [role.client, await access.roles(), store.roleChanges.map(({ by, action }) => [by, action])],
    [true, [role], [[makeEmail('nadia'), 'role.add']]],
  );
  assert.deepEqual([await word('R-1'), await word('finance'), await word('office')], ['client', 'finance', 'member']);
});

test('a copy with no workspace keeps no role and refuses to make one', async () => {
  const { copy } = await openCopy();
  const access = new TeamAccess(copy, new MemoryMembers());
  const making = { by: makeEmail('nadia'), asked: makeAdded(), fresh: (): string => 'R-1' };
  const refused = new RefusedError('The copy holds no workspace');
  await assert.rejects(access.changeRole(making, { agent: null, summary: 'Made', comment: '' }), refused);
  assert.deepEqual(await access.roles(), []);
});

test('a member and a role are judged on the roles kept at that moment, not on those read before it', async () => {
  const { access, store } = await makeTeamAccess();
  store.held.push(makeOwnRole());
  const by = makeEmail('nadia');
  const changeRole = (asked: RoleAsked, id = ''): Promise<unknown> =>
    access.changeRole({ by, asked, fresh: () => id }, { agent: null, summary: 'Changed a role', comment: '' });
  const change = store.change.bind(store);
  store.change = async (...asked) => {
    await changeRole(makeRemoved(makeOwnRole()));
    return change(...asked);
  };
  await assert.rejects(access.change(by, { ...makeDanaAsFinance(), role: 'R-1' }, ''), NotAllowedError);
  const crew = makeAdded({ name: 'Crew' });
  const told = await Promise.allSettled([changeRole(crew, 'R-2'), changeRole(crew, 'R-3')]);
  assert.deepEqual(
    [told.map(({ status }) => status), store.held.map(({ id }) => id), store.changes],
    [['fulfilled', 'rejected'], ['R-2'], []],
  );
});

test('each of the team who makes projects is named, and nobody who does not', async () => {
  const { access, store } = await makeTeamAccess();
  const seat = { person: 'dev-1', role: 'manager' as const };
  const before = await access.projectMakers();
  await store.keep('workspace-1', { member: makeSeat('dana', seat), by: makeEmail('nadia'), note: '' });
  await store.keep('workspace-1', { member: makeSeat('omar', { role: 'manager' }), by: makeEmail('nadia'), note: '' });
  assert.deepEqual([before, await access.projectMakers()], [[], ['dev-1']]);
});

test('one who had come in comes back at once, their address sent in any letters', async () => {
  const { access } = await makeTeamAccess();
  const seat = { ...makeDanaAsFinance(), role: 'member' as const };
  const states: string[] = [];
  for (const state of ['left', 'active'] as const)
    states.push((await access.change(makeEmail('nadia'), { ...seat, state }, '')).state);
  assert.deepEqual(states, ['left', 'active']);
});

test('the owner’s rights rest on no plan: one that cannot be read is not even asked for', async () => {
  const reports = new KeptReports();
  const held = copyOver(await openNadias(), { ground: () => Promise.reject(new Error('The tracker is away')) });
  const access = new TeamAccess(held, new MemoryMembers(), { reporter: reports });
  const [unnamed, now] = [await access.ownersRights(), await access.rightsNow(makeEmail('nadia'))];
  assert.deepEqual(
    [unnamed, now].map((rights) => [rights?.isOwner, rights?.email]),
    [
      [true, ''],
      [true, makeEmail('nadia')],
    ],
  );
  assert.deepEqual(reports.reports, []);
});
