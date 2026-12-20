// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Entering a copy on its own machine by name (#379): each name a person of its own, known by its own address, kept
 * once whatever its spelling, with a workspace of its own that starts from the demo, that name its owner; a workspace
 * nobody owns becomes the first name's; and a copy an older version made keeps its workspace for the first name.
 *
 * @remarks
 * The copy is in memory (`test/naming.ts`, `test/copying.ts`): its kept workspace has the fixtures' team, Dana (dev-1,
 * with her email) and Pat (pm-1, with none), and no owner yet; the demo's PM seat is pm-1.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { makeKeptWorkspace, makeNewcomer, openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { MemoryWorkspaces } from '../memoryWorkspaces.ts';
import type { KeptName } from '../../src/application/signInPorts.ts';
import { MemoryEnteredNames, makeEntry, openNamedCopy } from '../naming.ts';
import { makePersonNamed } from '../signingIn.ts';

/** The address an older version gave a local copy's one person. */
function makeOlderAddress(): string {
  return 'owner@vikha.localhost';
}

test('AC2: the first name into an empty copy is kept, and owns the new demo as the copy first, in its PM seat', async () => {
  const named = await openNamedCopy();
  const kept = await named.entryIn(named.first.copy).enter('Ola Berg');
  const demo = named.first.store.kept;
  assert.deepEqual(
    [kept, demo?.name, demo?.settings.owner, await named.names.all()],
    [
      { name: 'Ola Berg', email: nameEmail('Ola Berg') },
      'Demo',
      nameEmail('Ola Berg'),
      [{ name: 'Ola Berg', email: nameEmail('Ola Berg') }],
    ],
  );
});

test('AC2: a name the copy does not have yet gets a demo of its own beside the others, that name its owner', async () => {
  const named = await openNamedCopy();
  await named.entryIn(named.first.copy).enter('Ola');
  const dana = await named.entryIn(named.first.copy).enter('Dana');
  const own = await named.workspaces.forPerson(dana.email, null);
  const made = named.first.store.beside.map((one) => [one.name, one.settings.owner, one.settings.origin]);
  assert.deepEqual(
    [made, own.held()?.id, own.parts().tracker],
    [[['Demo', nameEmail('Dana'), 'demo']], 'made-1', 'Trackly'],
  );
});

test('AC3: a name entered again, in any spelling, is the same person in the same workspace, and no demo is made', async () => {
  const named = await openNamedCopy();
  const entry = named.entryIn(named.first.copy);
  await entry.enter('Ola Berg');
  await entry.enter('Dana');
  const again = await entry.enter('  ola   BERG ');
  const own = await named.workspaces.forPerson(again.email, null);
  assert.deepEqual(
    [again, own.held()?.settings.owner, named.first.store.beside.length, (await named.names.all()).length],
    [{ name: 'Ola Berg', email: nameEmail('Ola Berg') }, nameEmail('Ola Berg'), 1, 2],
  );
});

test("AC3: a name is served its own workspace and is in no other name's, even when it asks for that one", async () => {
  const named = await openNamedCopy();
  const entry = named.entryIn(named.first.copy);
  const [ola, dana] = [await entry.enter('Ola'), await entry.enter('Dana')];
  const { workspaces } = named;
  assert.deepEqual(
    [
      (await workspaces.forPerson(ola.email, 'made-1')).held()?.id,
      (await workspaces.forPerson(dana.email, null)).held()?.id,
      await workspaces.memberIn('made-1', ola.email),
      await workspaces.memberIn('workspace-2', dana.email),
      await workspaces.allOf(dana.email),
    ],
    ['workspace-2', 'made-1', null, null, ['made-1']],
  );
});

test('a name enters as itself, named as kept, with its role in the workspace served and its place on the team', async () => {
  const named = await openNamedCopy();
  await named.entryIn(named.first.copy).enter('Ola Berg');
  const entry = named.entryIn(named.first.copy);
  assert.deepEqual(
    [await entry.viewer('ola berg'), await entry.signedIn('Ola Berg')],
    [
      makePersonNamed({ name: 'Ola Berg', email: nameEmail('Ola Berg'), member: 'pm-1' }),
      {
        id: nameEmail('Ola Berg'),
        email: nameEmail('Ola Berg'),
        name: 'Ola Berg',
        picture: null,
        emailVerified: true,
        domain: null,
        ways: ['name'],
      },
    ],
  );
});

test('a name that belongs to no workspace any more is nobody, so the page asks for a name again', async () => {
  const named = await openNamedCopy();
  const entry = named.entryIn(named.first.copy);
  assert.deepEqual([await entry.viewer('Ola'), await entry.signedIn('Ola')], [null, null]);
});

test('the first name into a copy whose workspace nobody owns owns it, and the next gets a demo of its own', async () => {
  const named = await openNamedCopy(new MemoryWorkspaces(makeKeptWorkspace()));
  const entry = named.entryIn(named.first.copy);
  const ola = await entry.enter('Ola');
  await entry.enter('Dana Kim');
  assert.deepEqual(
    [named.first.store.kept?.settings.owner, named.first.store.beside.map((one) => one.settings.owner)],
    [ola.email, [nameEmail('Dana Kim')]],
  );
});

test('a copy an older version made keeps its workspace for the first name entered; the next name gets its own', async () => {
  const older = makeKeptWorkspace();
  const named = await openNamedCopy(
    new MemoryWorkspaces({ ...older, settings: { ...older.settings, owner: makeOlderAddress() } }),
  );
  const entry = named.entryIn(named.first.copy);
  const [ola, dana] = [await entry.enter('Ola'), await entry.enter('Dana')];
  assert.deepEqual(
    [ola, dana.email, (await entry.viewer('Ola'))?.role, named.first.store.beside.map((one) => one.settings.owner)],
    [{ name: 'Ola', email: makeOlderAddress() }, nameEmail('Dana'), 'owner', [nameEmail('Dana')]],
  );
});

test('a copy that holds one workspace owned by someone else makes nothing for a name, which stays nobody', async () => {
  const memory = await openKeptCopy();
  await memory.copy.enter(makeEmail());
  const entry = makeEntry(memory.copy);
  const kept = await entry.enter('Ola');
  assert.deepEqual(
    [kept.email, memory.store.kept?.settings.owner, await entry.signedIn('Ola')],
    [nameEmail('Ola'), makeEmail(), null],
  );
});

test('the names kept are listed as first spelt, the first entered first', async () => {
  const named = await openNamedCopy();
  const entry = named.entryIn(named.first.copy);
  for (const name of ['Ola', 'Dana', 'OLA']) await entry.enter(name);
  assert.deepEqual(await entry.known(), ['Ola', 'Dana']);
});

test('two names entered at once into an empty copy get one demo each, the copy first and one beside it', async () => {
  const named = await openNamedCopy();
  const entry = named.entryIn(named.first.copy);
  await Promise.all([entry.enter('Ola'), entry.enter(makeNewcomer().name)]);
  const owners = [named.first.store.kept, ...named.first.store.beside].map((one) => one?.settings.owner);
  assert.deepEqual(owners.sort(), [nameEmail('Ola'), nameEmail('Pat Lee')].sort());
});

/** The names kept, where another request keeps the name being entered just before this one does. */
class RacedNames extends MemoryEnteredNames {
  /** The name kept by the other request, and none by this one. */
  override async keep(key: string, entered: KeptName): Promise<KeptName | null> {
    await super.keep(key, { ...entered, name: 'OLA' });
    return null;
  }
}

test('a name another request kept meanwhile is entered as that request kept it', async () => {
  const memory = await openKeptCopy();
  const kept = await makeEntry(memory.copy, new RacedNames()).enter('Ola');
  assert.deepEqual(kept, { name: 'OLA', email: nameEmail('Ola') });
});

test('a name whose address another name holds is refused, never entered as that other name', async () => {
  const named = await openNamedCopy();
  named.names.kept.set('dana', { name: 'Dana', email: nameEmail('Ola') });
  await assert.rejects(named.entryIn(named.first.copy).enter('Ola'), /The address of the name Ola is another name's/u);
});
