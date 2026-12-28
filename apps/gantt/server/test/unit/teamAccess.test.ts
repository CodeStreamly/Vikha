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
import { makeSeedTeam, MemoryMembers, openCopy, openKeptCopy } from '../copying.ts';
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

test('a copy with no workspace has nobody in it and refuses a change', async () => {
  const access = new TeamAccess((await openCopy()).copy, new MemoryMembers());
  const everybody = [await access.memberOf(makeEmail('nadia')), await access.members(), await access.projectMakers()];
  assert.deepEqual(everybody, [null, [], []]);
  await assert.rejects(access.change(makeEmail('nadia'), makeDanaAsFinance(), ''), {
    name: 'RefusedError',
    message: 'The copy holds no workspace',
  });
});
