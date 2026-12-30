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
import { TeamAccess } from '../../src/application/teamAccess.ts';
import { NotAllowedError } from '../../src/domain/members.ts';
import { makeSeedTeam, openCopy, openKeptCopy } from '../copying.ts';
import { copyOver, MemoryMembers } from '../memoryMembers.ts';
import { GIVING } from '../rights.ts';
import { KeptReports } from '../serving.ts';
import { makeEmail } from '../factories.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

/** The kept copy owned by Nadia, its team Dana and Pat, over members kept in memory. */
async function makeTeamAccess(): Promise<{ access: TeamAccess; store: MemoryMembers }> {
  const { copy } = await openKeptCopy({
    settings: makeWorkspaceSettings({ team: makeSeedTeam(), owner: makeEmail('nadia') }),
  });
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
  assert.deepEqual([await access.memberOf(makeEmail('nadia')), await access.members()], [null, []]);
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
