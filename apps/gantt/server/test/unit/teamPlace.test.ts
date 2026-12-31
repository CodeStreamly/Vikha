// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whoever works in a workspace a person made is on its team: put there when they come in, once, its owner by the address
 * that owns it; not a client, nor who left, nor one who has a place or is still to say which of a tracker's people they
 * are, nor anybody of a workspace whose people come from elsewhere.
 *
 * @remarks
 * Pat (`makeNewcomer`) owns the workspace, made with nobody on its team, unless a test says otherwise; Omar joined it.
 */
import assert from 'node:assert/strict';
import { workspaceMember, type MemberState, type Role, type WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { placeOnTeam } from '../../src/application/placingOnTeam.ts';
import { TeamAccess } from '../../src/application/teamAccess.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import type { Newcomer } from '../../src/domain/newcomers.ts';
import { isOffTeam, placedOnTeam, worksIn } from '../../src/domain/teamPlace.ts';
import type { Workspace, WorkspaceSettings } from '../../src/domain/workspace.ts';
import { makeOwnRole } from '../changingRoles.ts';
import { makeKeptWorkspace, makeNewcomer, makeSeedTeam, openCopy, openKeptCopy, type MemoryCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { MemoryMembers } from '../memoryMembers.ts';
import { makeWorkspaceSecrets, makeWorkspaceSettings } from '../workspaces.ts';

/** Pat's workspace, its settings otherwise as given. */
function makePats(over: Partial<WorkspaceSettings> = {}): Workspace {
  const settings = makeWorkspaceSettings({ origin: 'made', owner: makeNewcomer().email, ...over });
  return makeKeptWorkspace({ settings });
}

/** Omar, who joined Pat's workspace, coming into it. */
function makeJoined(over: Partial<Newcomer> = {}): Newcomer {
  return makeNewcomer({ id: 'person-2', email: makeEmail('omar'), name: 'Omar Haddad', ...over });
}

/** Omar's place in Pat's workspace. */
function makePlace(over: Partial<WorkspaceMember> = {}): WorkspaceMember {
  return workspaceMember({ email: makeEmail('omar'), person: null, role: 'member', ...over });
}

/** Pat's card on the team, and Omar's. */
const [CARD, OMARS] = [
  { name: 'Pat Lee', account: 'person-7', email: makeEmail('pat') },
  { name: 'Omar Haddad', account: 'person-2', email: makeEmail('omar') },
];

/** A tracker whose tasks are pulled. */
const { tracker: PULLED } = makeWorkspaceSettings();

/** The settings of a workspace whose tasks are pulled from a tracker, and of one that has none. */
const [TRACKED, UNTRACKED] = [{ tracker: PULLED }, { tracker: { ...PULLED, site: '' } }] as const;

/** A workspace with these settings, and whether Pat, its owner, and Omar, coming in, are named nowhere on its chart. */
type Case = readonly [workspace: string, over: Partial<WorkspaceSettings>, isPatOff: boolean, isOmarOff: boolean];

/** The workspaces asked about, each with no tracker unless it says. */
const CASES: readonly Case[] = [
  ['made with nobody on its team', {}, true, true],
  ['whose team holds a time zone alone', { team: { timezone: 'Europe/Lisbon' } }, true, true],
  ['whose team names others alone', { team: { person: [{ name: 'Dana', account: 'dev-1' }] } }, true, true],
  ['whose team has the owner', { team: { person: [CARD] } }, false, true],
  ['whose team has who joined', { team: { person: [OMARS] } }, true, false],
  ['with a tracker neither was asked about', { ...TRACKED }, true, false],
  ['in whose tracker the owner is nobody', { ...TRACKED, matches: { [makeEmail('pat')]: null } }, true, false],
  ['in whose tracker who joined is nobody', { ...TRACKED, matches: { [makeEmail('omar')]: null } }, true, true],
  ['in whose tracker the owner is somebody', { ...TRACKED, matches: { [makeEmail('pat')]: 'pm-1' } }, false, false],
  ['whose tracker has an address and no account', { tracker: { ...PULLED, email: '' } }, true, true],
  ['whose tracker has no project chosen', { tracker: { ...PULLED, projects: [] } }, true, true],
  ['in whose tracker who joined is somebody', { ...TRACKED, matches: { [makeEmail('omar')]: 'pm-1' } }, true, false],
  ['drafted from the environment', { origin: 'environment' }, false, false],
  ['that is the example', { origin: 'demo' }, false, false],
];

for (const [workspace, over, isPatOff, isOmarOff] of CASES) {
  test(`a place is wanted in a workspace ${workspace}: ${String(isPatOff)} for the owner, ${String(isOmarOff)} for who joined`, () => {
    const held = makePats({ ...UNTRACKED, ...over });
    assert.deepEqual([isOffTeam(held, makeNewcomer()), isOffTeam(held, makeJoined())], [isPatOff, isOmarOff]);
  });
}

test('a place is wanted for who joined a workspace whose tracker has no token, since no tasks are pulled', () => {
  const secrets = makeWorkspaceSecrets({ trackerToken: '' });
  assert.equal(isOffTeam({ ...makePats(TRACKED), secrets }, makeJoined()), true);
});

/** Whether somebody with this place, in a workspace that keeps these roles, is one of its team. */
const PLACES: readonly (readonly [string, Partial<WorkspaceMember>, readonly Role[], boolean])[] = [
  ['the owner', { role: 'owner' }, [], true],
  ['a member', {}, [], true],
  ['an observer', { role: 'observer' }, [], true],
  ['a client', { role: 'client' }, [], false],
  ['one of a role kept for clients', { role: 'R-1' }, [makeOwnRole({ client: true })], false],
  ['one of a role of its own', { role: 'R-1' }, [makeOwnRole()], true],
  ...(['invited', 'left'] satisfies MemberState[]).map((state) => [state, { state }, [], false] as const),
];

for (const [who, place, roles, isOne] of PLACES) {
  test(`${who} ${isOne ? 'works' : 'does not work'} in the workspace`, () => {
    assert.equal(worksIn(roles, makePlace(place)), isOne);
  });
}

test('a card is added after the others, the time zone and all else of the workspace as they were', () => {
  const held = makePats({ team: makeSeedTeam() });
  const placed = placedOnTeam(makeNewcomer({ email: 'Pat@Acme.example' }))(held, {});
  const team = { ...makeSeedTeam(), person: [...(makeSeedTeam().person ?? []), CARD] };
  assert.deepEqual(placed, { ...held, settings: { ...held.settings, team } });
});

test('the owner’s card holds the address that owns the workspace, whichever of theirs they came in by', () => {
  const held = makePats({ owner: nameEmail('Pat'), ownerAccount: makeNewcomer().email });
  const placed = placedOnTeam(makeNewcomer())(held, {});
  assert.deepEqual(
    [isOffTeam(held, makeNewcomer()), placed?.settings.team?.person, placedOnTeam(makeNewcomer())(placed ?? held, {})],
    [true, [{ name: 'Pat Lee', account: 'pat-77ca70195676c8da', email: nameEmail('Pat') }], null],
  );
});

/** Pat's workspace held by a copy, its role `R-1` kept for clients, Omar in it with this place (null: a stranger to it). */
async function patsCopy(place: Partial<WorkspaceMember> | null = {}): Promise<MemoryCopy & { team: TeamAccess }> {
  const memory = await openKeptCopy({ settings: makePats({ ...UNTRACKED }).settings });
  const members = new MemoryMembers();
  members.held.push(makeOwnRole({ client: true }));
  if (place !== null) await members.keep('workspace-1', { member: makePlace(place), by: makeEmail(), note: '' });
  return { ...memory, team: new TeamAccess(memory.copy, members) };
}

/** Everybody who comes in at the same moment, each twice, and what each one's place is kept with. */
const COMERS: readonly (readonly [string, Newcomer, typeof CARD, string])[] = [
  ['the owner', makeNewcomer(), CARD, 'The owner, Pat Lee, is on the team'],
  ['who joined', makeJoined(), OMARS, 'Omar Haddad, invited, is on the team'],
];

for (const [who, comer, card, summary] of COMERS) {
  test(`${who} coming in is on the team and on the plan at once, with a line of history, and is put there once`, async () => {
    const { copy, store, team } = await patsCopy();
    const coming = { workspace: copy, team };
    await Promise.all([placeOnTeam(coming, comer), placeOnTeam(coming, comer)]);
    const { plan } = await copy.parts().plans.last();
    assert.deepEqual(
      [store.kept?.settings.team, plan.people.map(({ id, name }) => [id, name]), store.log],
      [{ person: [card] }, [[card.account, card.name]], [{ by: card.email, comment: '', summary }]],
    );
  });
}

test('one whose account has another address now keeps their one card, moved to it, with all it says of them', async () => {
  const { copy, store, team } = await patsCopy({ email: makeEmail('omar.haddad') });
  const kept = { ...OMARS, name: 'Omar', week_hours: 20 };
  const { settings } = makePats({ ...UNTRACKED, team: { person: [CARD, kept] } });
  await copy.edit((held) => ({ ...held, settings }), { by: makeEmail(), comment: '', summary: 'The team' });
  await placeOnTeam({ workspace: copy, team }, makeJoined({ email: makeEmail('omar.haddad') }));
  const { plan } = await copy.parts().plans.last();
  assert.deepEqual(
    [store.kept?.settings.team?.person, plan.people.map(({ id }) => id), store.log.at(-1)?.summary],
    [
      [CARD, { ...kept, email: makeEmail('omar.haddad') }],
      ['person-7', 'person-2'],
      'Omar Haddad signs in with another address now',
    ],
  );
});

test('an account that gives its address for a name is called by the part before its «@», in the history too', async () => {
  const { copy, store, team } = await patsCopy();
  await placeOnTeam({ workspace: copy, team }, makeJoined({ name: makeEmail('omar').toUpperCase() }));
  assert.deepEqual(
    [store.kept?.settings.team?.person?.map(({ name }) => name), store.log.map(({ summary }) => summary)],
    [['OMAR'], ['OMAR, invited, is on the team']],
  );
});

test('one who has a place already costs the workspace no save and no reading of its members', async () => {
  const unused = (): Promise<never> => Promise.reject(new Error('unused'));
  const workspace = { held: () => makePats({ team: { person: [CARD] } }), edit: unused };
  const team = { memberOf: unused, roles: unused };
  await assert.doesNotReject(placeOnTeam({ workspace, team }, makeNewcomer()));
});

/** Whoever comes into Pat's workspace and is not of its team, by their place in it. */
const OTHERS: readonly (readonly [string, Partial<WorkspaceMember> | null])[] = [
  ['a client', { role: 'client' }],
  ['a client by a role of the workspace’s own', { role: 'R-1' }],
  ['somebody who left', { state: 'left' }],
  ['a stranger', null],
];

for (const [who, place] of OTHERS) {
  test(`${who} is not put on the team`, async () => {
    const { copy, store, team } = await patsCopy(place);
    await placeOnTeam({ workspace: copy, team }, makeJoined());
    assert.deepEqual([store.kept?.settings.team, store.log], [undefined, []]);
  });
}

test('nobody is put on the team of a copy that holds no workspace', async () => {
  const { copy, store } = await openCopy();
  await placeOnTeam({ workspace: copy, team: new TeamAccess(copy, new MemoryMembers()) }, makeNewcomer());
  assert.deepEqual([store.kept, store.log], [null, []]);
});
