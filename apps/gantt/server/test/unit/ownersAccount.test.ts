// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The account of a workspace's owner who entered it by a name: one more address they are its owner by, wherever the
 * owner is asked for, and one person with the name.
 *
 * @remarks
 * Ola entered Acme by her name and owns it; `ola@acme.example` is her account.
 */
import assert from 'node:assert/strict';
import { workspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { authorOf, chartPersonOf } from '../../src/application/author.ts';
import { ownsCopy } from '../../src/application/copyOwner.ts';
import { TeamAccess } from '../../src/application/teamAccess.ts';
import { TrackerMatchService } from '../../src/application/trackerMatch.ts';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { exampleCleared } from '../../src/domain/example.ts';
import { memberFor, rosterMembers, type Roster } from '../../src/domain/members.ts';
import { changeMember } from '../../src/domain/seatChanges.ts';
import { nameAsStored, nameGivenBack, ownersAccount, passKept } from '../../src/domain/ownersAccount.ts';
import { knownAs, placeOf } from '../../src/domain/ownerAddresses.ts';
import { deletable, roleIn, type Workspace } from '../../src/domain/workspace.ts';
import { SETTINGS } from '../../src/infrastructure/database/keptWorkspace.ts';
import { makeKeptWorkspace, makeSeedTeam, openKeptCopy } from '../copying.ts';
import { makeEmail, makeMember } from '../factories.ts';
import { makeOwnersPass } from '../signInClients.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';
import { judged } from '../rights.ts';

/** The address Ola is known by, as she entered by her name, and the one of her account. */
const [OLA, ACCOUNT] = [nameEmail('Ola'), makeEmail('ola')];

/** Acme as Ola owns it by her name, her account beside it. */
function makeOlas(over: Parameters<typeof makeWorkspaceSettings>[0] = {}): Workspace {
  return makeKeptWorkspace({ settings: makeWorkspaceSettings({ owner: OLA, ownerAccount: ACCOUNT, ...over }) });
}

/** Its people: Ola, and Dana on the team; `over` changes some of it. */
function makeOlasRoster(over: Partial<Roster> = {}): Roster {
  const members = [makeMember({ id: 'pm', email: OLA }), makeMember({ id: 'dana', email: makeEmail('dana') })];
  return { owner: OLA, ownerAccount: ACCOUNT, team: { timezone: 'Europe/Kyiv', members }, kept: [], ...over };
}

/** Kept as a workspace is made from another by an edit. */
const NOTHING_FIXED = {};

test('the owner’s account is one more address of the owner; every other address is its own', () => {
  const { settings } = makeOlas();
  assert.deepEqual(
    [OLA, makeEmail('Ola'), makeEmail('dana')].map((email) => [knownAs(settings, email), roleIn(settings, email)]),
    [
      [OLA, 'owner'],
      [OLA, 'owner'],
      [makeEmail('dana'), 'member'],
    ],
  );
});

test('an account beside no owner is its own address; the team places its owner by either address, and nobody it does not list', () => {
  const { team } = makeOlasRoster();
  const byAccount = { ...team, members: [makeMember({ id: 'ola', email: ACCOUNT })] };
  const [zora, olas] = [makeEmail('zora'), { owner: OLA, ownerAccount: ACCOUNT }];
  assert.deepEqual(
    [
      knownAs({ ownerAccount: ACCOUNT }, makeEmail('Ola')),
      placeOf(team, { owner: zora }, zora),
      placeOf(team, olas, zora),
      placeOf(team, olas, ACCOUNT),
      placeOf(byAccount, olas, OLA),
      placeOf(byAccount, olas, zora),
    ],
    [ACCOUNT, null, null, 'pm', 'ola', null],
  );
});

test('the last account the owner proved is theirs, in lower case; the owner’s own address is not kept twice', () => {
  const held = makeOlas({ ownerAccount: undefined });
  const linked = ownersAccount(makeEmail('Ola'))(held, NOTHING_FIXED);
  const other = ownersAccount(makeEmail('zoe'))(linked, NOTHING_FIXED);
  assert.deepEqual(
    [linked.settings.ownerAccount, other.settings.ownerAccount, roleIn(other.settings, ACCOUNT)],
    [ACCOUNT, makeEmail('zoe'), 'member'],
  );
  assert.equal(ownersAccount(OLA)(held, NOTHING_FIXED), held);
});

test('by the account the owner deletes the workspace', () => {
  assert.doesNotThrow(() => {
    deletable(makeOlas(), { by: { email: ACCOUNT }, name: 'Acme' });
  });
});

test('by the account the owner deletes the example, and keeps the place the team gives either address', () => {
  const people = [
    { account: 'pm', name: 'Ola', email: OLA },
    { account: 'ola', name: 'Ola Berg', email: ACCOUNT },
    { account: 'dana', name: 'Dana', email: makeEmail('dana') },
  ];
  const held = makeOlas({ origin: 'demo', team: { person: people } });
  const cleared = exampleCleared(ACCOUNT)(held, NOTHING_FIXED);
  assert.deepEqual(
    [cleared.settings.team?.person?.map(({ account }) => account), cleared.settings.ownerAccount],
    [['pm', 'ola'], ACCOUNT],
  );
});

test('who signs in with the account is the owner, on the place the name has on the team, else the account', () => {
  const byName = memberFor(makeOlasRoster(), ACCOUNT);
  const members = [makeMember({ id: 'ola', email: ACCOUNT })];
  const byAccount = memberFor(makeOlasRoster({ team: { timezone: 'Europe/Kyiv', members } }), OLA);
  const owner = { email: OLA, role: 'owner', access: {}, state: 'active' };
  assert.deepEqual(
    [byName, byAccount],
    [
      { ...owner, person: 'pm' },
      { ...owner, person: 'ola' },
    ],
  );
});

test('a row kept for the account changes nothing of the owner’s, and the owner is listed once', () => {
  const left = workspaceMember({ email: ACCOUNT, person: null, role: 'client', state: 'left' });
  const members = [makeMember({ id: 'ola', email: ACCOUNT }), makeMember({ id: 'dana', email: makeEmail('dana') })];
  const roster = makeOlasRoster({ kept: [left], team: { timezone: 'Europe/Kyiv', members } });
  assert.deepEqual(
    [memberFor(roster, ACCOUNT)?.state, rosterMembers(roster).map(({ email, role }) => [email, role])],
    [
      'active',
      [
        [OLA, 'owner'],
        [makeEmail('dana'), 'member'],
      ],
    ],
  );
});

test('by the account the owner changes another’s access; nobody changes the owner’s by either address', () => {
  const dana = workspaceMember({ email: makeEmail('dana'), person: 'dana', role: 'finance' });
  assert.equal(changeMember(judged(makeOlasRoster()), ACCOUNT, dana).role, 'finance');
  const [byName, byAccount] = [OLA, ACCOUNT].map((email) => {
    const owner = workspaceMember({ email, person: 'pm', role: 'member' });
    return () => changeMember(judged(makeOlasRoster()), OLA, owner);
  });
  assert.throws(() => byName?.(), /The owner’s access is all of it/);
  assert.throws(() => byAccount?.(), /The owner’s access is all of it/);
});

test('the team’s access and, on a server, the copy’s owner are asked by the account as by the owner’s address', async () => {
  const { copy, members } = await openKeptCopy(makeOlas());
  const member = await new TeamAccess(copy, members).memberOf(ACCOUNT);
  const asker = { isOnOwnMachine: false, isAllowedHere: false };
  const first = { workspace: copy, namedOwner: null };
  const owns = await Promise.all([ACCOUNT, makeEmail('zoe')].map((email) => ownsCopy(first, { ...asker, email })));
  assert.deepEqual([member?.role, owns], ['owner', [true, false]]);
});

test('who the owner said they are in the tracker by one address holds for the other, and is kept once', async () => {
  const { copy } = await openKeptCopy(makeOlas({ team: makeSeedTeam() }));
  const matching = new TrackerMatchService(copy);
  await matching.match(ACCOUNT, { person: 'pm-1', comment: '', lead: '' });
  const offers = await Promise.all([OLA, ACCOUNT].map((email) => matching.offer(email)));
  assert.deepEqual(
    [copy.held()?.settings.matches, offers.map((offer) => [offer?.current, offer?.asks])],
    [
      { [OLA]: 'pm-1' },
      [
        ['pm-1', false],
        ['pm-1', false],
      ],
    ],
  );
  assert.deepEqual(
    [chartPersonOf(copy, await copy.team(), ACCOUNT), await authorOf(copy, ACCOUNT, 'dev-1')],
    ['pm-1', 'pm-1'],
  );
});

test('an owner the team names by their account is on the chart as that person by the name too, and is not asked', async () => {
  const { copy } = await openKeptCopy(makeOlas({ team: makeSeedTeam(), ownerAccount: makeEmail() }));
  const offer = await new TrackerMatchService(copy).offer(OLA);
  assert.deepEqual([offer?.current, offer?.asks, await authorOf(copy, OLA, 'pm-1')], ['dev-1', false, 'dev-1']);
});

test('the database gives the owner’s account, and their pass of the sign-in’s test, back with the settings it keeps', () => {
  const pass = makeOwnersPass({ email: ACCOUNT, domain: null });
  const { settings } = passKept(pass)(makeOlas(), NOTHING_FIXED);
  const read = SETTINGS.parse(settings);
  assert.deepEqual([read.ownerAccount, read.signInPass], [ACCOUNT, pass]);
});

test('AC6: a name given back is one more address of the owner, kept by the database, until they pass the test again', async () => {
  const priya = nameEmail('Priya');
  const given = nameGivenBack(priya)(makeOlas(), NOTHING_FIXED);
  const passed = passKept(makeOwnersPass({ email: ACCOUNT }))(given, NOTHING_FIXED);
  const { copy, members } = await openKeptCopy(given);
  const member = await new TeamAccess(copy, members).memberOf(priya);
  assert.deepEqual(
    [knownAs(given.settings, priya), roleIn(given.settings, ACCOUNT), member?.role, SETTINGS.parse(given.settings)],
    [OLA, 'owner', 'owner', { ...SETTINGS.parse(makeOlas().settings), ownerName: priya }],
  );
  assert.deepEqual([passed.settings.ownerName, roleIn(passed.settings, priya)], [undefined, 'member']);
});

test('AC6: of what the store has the name given back alone is taken, and nothing where it is the one held', () => {
  const [held, priya] = [makeOlas(), nameEmail('Priya')];
  const stored = { ...nameGivenBack(priya)(held, NOTHING_FIXED), name: 'Quillbrook' };
  const read = nameAsStored(held, stored);
  assert.deepEqual([read.name, read.settings.ownerName], ['Acme', priya]);
  assert.equal(nameAsStored(held, null), held);
  assert.equal(nameAsStored(read, stored), read);
  assert.equal(nameAsStored(read, held).settings.ownerName, undefined);
});
