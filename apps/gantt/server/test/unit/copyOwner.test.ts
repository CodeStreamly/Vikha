// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Who the copy's owner is: on the copy's own machine whoever their rights let manage it, on a server the account its
 * environment names, else the owner of its first workspace alone, as the store names them when asked.
 *
 * @remarks
 * The copy in memory holds Acme as its first workspace, Nadia its owner, Dana on its team.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { ownsCopy } from '../../src/application/copyOwner.ts';
import { copyOwnersOnly, isCopyOwner, type OwnerFacts } from '../../src/domain/copyOwner.ts';
import { makeKeptWorkspace, makeSeedTeam, openCopy, type MemoryCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { MemoryWorkspaces } from '../memoryWorkspaces.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

/** Every row of the rule: what it says, the facts, and whether they are the copy's owner. */
const ROWS: readonly [string, OwnerFacts, boolean][] = [
  [
    'on its own machine whoever their rights let manage the copy is its owner',
    { isOnOwnMachine: true, isNamed: null, roleInFirst: null, isAllowedHere: true },
    true,
  ],
  [
    'on its own machine one their rights do not let is not its owner, whatever their role in its first workspace',
    { isOnOwnMachine: true, isNamed: null, roleInFirst: 'owner', isAllowedHere: false },
    false,
  ],
  [
    "on a server the first workspace's owner is the copy's, whatever their rights where they are served from",
    { isOnOwnMachine: false, isNamed: null, roleInFirst: 'owner', isAllowedHere: false },
    true,
  ],
  [
    "on a server the first workspace's administrator is not the copy's owner",
    { isOnOwnMachine: false, isNamed: null, roleInFirst: 'manager', isAllowedHere: true },
    false,
  ],
  [
    "on a server a member of the first workspace is not the copy's owner",
    { isOnOwnMachine: false, isNamed: null, roleInFirst: 'member', isAllowedHere: true },
    false,
  ],
  [
    "on a server the owner of another workspace is not the copy's",
    { isOnOwnMachine: false, isNamed: null, roleInFirst: null, isAllowedHere: true },
    false,
  ],
  [
    "on a server a person in none of the workspaces is not the copy's owner",
    { isOnOwnMachine: false, isNamed: null, roleInFirst: null, isAllowedHere: false },
    false,
  ],
  [
    'on a server the one its environment names is its owner, in none of the workspaces too',
    { isOnOwnMachine: false, isNamed: true, roleInFirst: null, isAllowedHere: true },
    true,
  ],
  [
    "on a server whose environment names another, the first workspace's owner is not the copy's",
    { isOnOwnMachine: false, isNamed: false, roleInFirst: 'owner', isAllowedHere: true },
    false,
  ],
  [
    'on its own machine whom the environment names changes nothing',
    { isOnOwnMachine: true, isNamed: true, roleInFirst: null, isAllowedHere: false },
    false,
  ],
];

for (const [says, facts, isOwner] of ROWS) {
  test(says, () => {
    assert.equal(isCopyOwner(facts), isOwner);
  });
}

test('a refusal names what only the copy’s owner does', () => {
  assert.equal(copyOwnersOnly('starts an update'), 'Only the owner of this copy starts an update');
});

/** What a request on a server brings of a person whose rights let them where they are served from. */
const ON_SERVER = { isOnOwnMachine: false, isAllowedHere: true };

/** The copy holding Acme, owned by Nadia. */
function openNadias(): Promise<MemoryCopy> {
  const settings = makeWorkspaceSettings({ team: makeSeedTeam(), owner: makeEmail('nadia') });
  return openCopy(new MemoryWorkspaces(makeKeptWorkspace({ settings })));
}

/** Whether each of these people (null: nobody) is the copy's owner on a server, their rights letting them so far. */
async function ownersOf({ copy }: MemoryCopy, emails: readonly (string | null)[]): Promise<boolean[]> {
  const asked = emails.map((email) => ownsCopy({ workspace: copy, namedOwner: null }, { email, ...ON_SERVER }));
  return Promise.all(asked);
}

test('on a server the owner is found by their email, any case; one of the team, a stranger and nobody are not', async () => {
  const asked = [makeEmail('nadia'), makeEmail('Nadia').toUpperCase(), makeEmail('dana'), makeEmail('omar'), null];
  assert.deepEqual(await ownersOf(await openNadias(), asked), [true, true, false, false, false]);
});

test('once the store names another owner, they are the copy’s owner and the one before is not', async () => {
  const memory = await openNadias();
  const before = await ownersOf(memory, [makeEmail('nadia'), makeEmail('omar')]);
  memory.store.kept = makeKeptWorkspace({ settings: makeWorkspaceSettings({ owner: makeEmail('omar') }) });
  assert.deepEqual(
    [before, await ownersOf(memory, [makeEmail('nadia'), makeEmail('omar')])],
    [
      [true, false],
      [false, true],
    ],
  );
});

test('a server’s copy whose first workspace was deleted, here or by another server, or has no owner yet, is nobody’s', async () => {
  const [deleted, gone] = [await openNadias(), await openNadias()];
  await deleted.copy.remove({ by: 'copy key', name: 'Acme' });
  gone.store.kept = null;
  const unowned = await openCopy(new MemoryWorkspaces(makeKeptWorkspace()));
  const asked = [deleted, gone, unowned].map((memory) => ownersOf(memory, [makeEmail('nadia'), null]));
  assert.deepEqual(await Promise.all(asked), [
    [false, false],
    [false, false],
    [false, false],
  ]);
});

/** A workspace whose store is not to be asked. */
const UNASKED = { stored: () => Promise.reject(new Error('The store was asked')) };

test('on a server the account the environment names is the owner, any case, and the store is not asked who else', async () => {
  const first = { workspace: UNASKED, namedOwner: makeEmail('dana') };
  const asked = [makeEmail('dana'), makeEmail('dana').toUpperCase(), makeEmail('nadia'), null];
  const owns = await Promise.all(asked.map((email) => ownsCopy(first, { email, ...ON_SERVER })));
  assert.deepEqual(owns, [true, true, false, false]);
});

test('on its own machine the copy is managed by whoever their rights let, named or not, and the store is not asked', async () => {
  const first = { workspace: UNASKED, namedOwner: makeEmail('nadia') };
  const asked = [
    ownsCopy({ ...first, namedOwner: null }, { email: makeEmail('omar'), isOnOwnMachine: true, isAllowedHere: true }),
    ownsCopy(first, { email: null, isOnOwnMachine: true, isAllowedHere: true }),
    ownsCopy(first, { email: makeEmail('nadia'), isOnOwnMachine: true, isAllowedHere: false }),
  ];
  assert.deepEqual(await Promise.all(asked), [true, true, false]);
});
