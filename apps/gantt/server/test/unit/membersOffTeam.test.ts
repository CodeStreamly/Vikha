// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A member kept by their email with no card on the team: listed by the address, changed as anyone is, and one row with
 * the same person once a card with that address, in any letter case, is on the team or leaves it.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { TeamAccess } from '../../src/application/teamAccess.ts';
import type { TeamToml } from '../../src/domain/team.ts';
import { makeSeedTeam, openKeptCopy } from '../copying.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { makeEmail } from '../factories.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

/** Omar, off the team, finance over the site alone. */
function makeOmar(over: Partial<WorkspaceMember> = {}): WorkspaceMember {
  const access = { areas: { load: 'none' as const }, projects: ['site'] };
  return workspaceMember({ email: makeEmail('omar'), person: null, role: 'finance', access, ...over });
}

/** The fixtures' team with a card for Omar, his address written in capitals. */
function makeTeamWithOmar(): TeamToml {
  const { person = [], ...team } = makeSeedTeam();
  return { ...team, person: [...person, { name: 'Omar', account: 'dev-7', email: makeEmail('omar').toUpperCase() }] };
}

/** Nadia's workspace with this team, over members in memory, and its team put in place of the one it has. */
async function makeCopy(team = makeSeedTeam()) {
  const owner = makeEmail('nadia');
  const { copy } = await openKeptCopy({ settings: makeWorkspaceSettings({ team, owner }) });
  const store = new MemoryMembers();
  const put = async (next: TeamToml): Promise<void> => {
    const entry = { by: owner, comment: '', summary: 'Team' };
    await copy.edit((held) => ({ ...held, settings: { ...held.settings, team: next } }), entry);
  };
  return { access: new TeamAccess(copy, store), store, put };
}

/** The listed members with Omar's address, whatever its case. */
async function omarsRows(access: TeamAccess): Promise<WorkspaceMember[]> {
  return (await access.members()).filter(({ email }) => email.toLowerCase() === makeEmail('omar'));
}

test('AC1: a member with no card on the team is listed by their email, on no place of the team', async () => {
  const { access } = await makeCopy();
  await access.change(makeEmail('nadia'), makeOmar({ state: 'invited' }), 'books the invoices');
  assert.deepEqual(await omarsRows(access), [makeOmar({ state: 'invited' })]);
});

test('AC2: a change of one off the team is kept with who and why, and the new rights are theirs once they come in', async () => {
  const { access, store } = await makeCopy();
  await access.change(makeEmail('nadia'), makeOmar(), 'books the invoices');
  await access.change(makeEmail('Nadia'), makeOmar({ role: 'client', access: { projects: [] } }), 'only looks');
  assert.deepEqual(
    [store.changes.map(({ by, note }) => [by, note]), await access.memberOf(makeEmail('Omar'))],
    [
      [
        [makeEmail('nadia'), 'books the invoices'],
        [makeEmail('nadia'), 'only looks'],
      ],
      makeOmar({ role: 'client', access: { projects: [] }, state: 'invited' }),
    ],
  );
});

test('AC3: once a card has their address, in capitals too, the one row is that person’s, role and rights kept', async () => {
  const { access, put } = await makeCopy();
  await access.change(makeEmail('nadia'), makeOmar(), 'books the invoices');
  await put(makeTeamWithOmar());
  const onTeam = makeOmar({ person: 'dev-7', state: 'invited' });
  assert.deepEqual([await omarsRows(access), await access.memberOf(makeEmail('omar'))], [[onTeam], onTeam]);
});

test('AC3: when the card leaves the team, the one row is by the address again, role and rights kept', async () => {
  const { access, put } = await makeCopy(makeTeamWithOmar());
  await access.change(makeEmail('nadia'), makeOmar({ person: 'dev-7' }), 'books the invoices');
  await put(makeSeedTeam());
  assert.deepEqual([await omarsRows(access), await access.memberOf(makeEmail('omar'))], [[makeOmar()], makeOmar()]);
});

test('AC3: a card given another address leaves the kept row to the old one, so no person has two rows', async () => {
  const { access, put } = await makeCopy(makeTeamWithOmar());
  await access.change(makeEmail('nadia'), makeOmar({ person: 'dev-7' }), 'books the invoices');
  const { person = [], ...team } = makeTeamWithOmar();
  await put({
    ...team,
    person: person.map((one) => (one.account === 'dev-7' ? { ...one, email: makeEmail('o') } : one)),
  });
  assert.deepEqual(
    (await access.members()).map(({ email, person: id, role }) => [email, id, role]),
    [
      [makeEmail('nadia'), null, 'owner'],
      [makeEmail(), 'dev-1', 'member'],
      [makeEmail('o'), 'dev-7', 'member'],
      [makeEmail('omar'), null, 'finance'],
    ],
  );
});

test('AC3: the place on the team a change names is not taken from it: the team says whose address it is', async () => {
  const { access, store } = await makeCopy(makeTeamWithOmar());
  const kept = [
    await access.change(makeEmail('nadia'), makeOmar(), ''),
    await access.change(makeEmail('nadia'), makeOmar({ email: makeEmail('lina'), person: 'dev-1' }), ''),
  ];
  assert.deepEqual(
    [kept.map(({ person }) => person), store.changes.map(({ member }) => member.person)],
    [
      ['dev-7', null],
      ['dev-7', null],
    ],
  );
});
