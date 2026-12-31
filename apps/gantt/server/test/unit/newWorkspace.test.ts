// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A new workspace beside the copy's others as its maker asks for it (#385): its address, given or made from its name,
 * whether one is free, and its start, the invented studio's demo or nothing.
 *
 * @remarks
 * The copy is in memory (`test/naming.ts`); its first workspace is Acme, at `acme`.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { CopyWorkspaces } from '../../src/application/copyWorkspaces.ts';
import type { CopyWorkspace } from '../../src/application/workspace.ts';
import { makeKeptWorkspace, makeNewcomer, openCopy, openKeptCopy } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeOpening, MemoryWorkspaces } from '../memoryWorkspaces.ts';
import { demoMadeFor, openNamedCopy, type NamedMemoryCopy } from '../naming.ts';
import { makeAskedWorkspace } from '../switching.ts';

/** The copy's workspaces over Acme, already owned. */
async function openAcme(): Promise<NamedMemoryCopy> {
  const acme = makeKeptWorkspace();
  const owned = { ...acme, settings: { ...acme.settings, owner: makeEmail('nadia') } };
  return openNamedCopy(new MemoryWorkspaces(owned));
}

test('AC6: a workspace made with no address gets one from its name, with a number when another has it', async () => {
  const { workspaces } = await openAcme();
  const made = [
    await workspaces.make(makeNewcomer(), makeAskedWorkspace({ name: 'Lumen Works' })),
    await workspaces.make(makeNewcomer(), makeAskedWorkspace({ name: 'Acme' })),
  ];
  assert.deepEqual(
    made.map((one) => one.address),
    ['lumen-works', 'acme-2'],
  );
});

test('AC6: an address its maker gave is kept as given, whatever the name', async () => {
  const { workspaces, first } = await openAcme();
  const made = await workspaces.make(makeNewcomer(), makeAskedWorkspace({ address: 'our-studio' }));
  assert.deepEqual(
    [made, first.store.beside.map((one) => [one.name, one.address, one.settings.origin])],
    [{ id: 'made-1', name: 'Studio', address: 'our-studio' }, [['Studio', 'our-studio', 'made']]],
  );
});

test('AC6: an address that is taken, kept for Vikha or not one at all is refused, and nothing is made', async () => {
  const { workspaces, first } = await openAcme();
  const asked = (address: string, start: 'example' | 'empty') =>
    workspaces.make(makeNewcomer(), makeAskedWorkspace({ address, start }));
  await assert.rejects(asked('acme', 'empty'), { name: 'AddressTakenError' });
  await assert.rejects(asked('acme', 'example'), { name: 'AddressTakenError' });
  await assert.rejects(asked('admin', 'empty'), { name: 'AddressTakenError' });
  await assert.rejects(asked('Our Studio', 'empty'), { name: 'RefusedError' });
  assert.deepEqual(first.store.beside, []);
});

test('AC6: an address is free when it may be one, is not kept for Vikha and no workspace has it', async () => {
  const { workspaces } = await openAcme();
  const free = await Promise.all(
    ['studio', 'acme', 'admin', 'Studio', ''].map((address) => workspaces.isFree(address)),
  );
  assert.deepEqual(free, [true, false, false, false, false]);
});

test("the example is the invented studio's demo by the name and address asked for, its maker its owner", async () => {
  const { workspaces, first } = await openAcme();
  const pat = makeNewcomer();
  const made = await workspaces.make(pat, makeAskedWorkspace({ name: ' Lumen ', address: 'lumen', start: 'example' }));
  const held = await workspaces.of('made-1');
  const { plan } = await (held ?? first.copy).parts().plans.last();
  assert.deepEqual(
    [
      made,
      first.store.beside.map(({ name, address, settings }) => [name, address, settings.origin, settings.owner]),
      (plan.payments ?? []).map((payment) => payment.id),
      first.store.kept?.name,
    ],
    [
      { id: 'made-1', name: 'Lumen', address: 'lumen' },
      [['Lumen', 'lumen', 'demo', 'pat@acme.example']],
      ['PL-1', 'PL-2', 'PL-5'],
      'Acme',
    ],
  );
});

test('the example is held from the moment it is made, not read again by the first request that names it', async () => {
  const { workspaces, first } = await openAcme();
  await workspaces.make(makeNewcomer(), makeAskedWorkspace({ name: 'Lumen', start: 'example' }));
  first.store.beside.length = 0;
  assert.equal((await workspaces.of('made-1'))?.held()?.name, 'Lumen');
});

test('the example with no address given gets one from its name', async () => {
  const { workspaces } = await openAcme();
  const made = await workspaces.make(makeNewcomer(), makeAskedWorkspace({ name: 'Lumen Works', start: 'example' }));
  assert.equal(made.address, 'lumen-works');
});

test('each demo made beside the others gets an address of its own', async () => {
  const { workspaces, first } = await openAcme();
  await demoMadeFor({ workspaces }, makeNewcomer());
  await demoMadeFor({ workspaces }, makeNewcomer({ id: 'person-8', email: makeEmail('omar') }));
  assert.deepEqual(
    first.store.beside.map((one) => [one.name, one.address]),
    [
      ['Demo', 'demo'],
      ['Demo', 'demo-2'],
    ],
  );
});

test('#386: an empty first workspace that fails halfway leaves nothing, and asked for again is made as the first', async () => {
  const { workspaces, first } = await openNamedCopy();
  const failures = [new Error('The database is gone')];
  first.copy.watch(() => {
    const failure = failures.pop();
    return failure === undefined ? Promise.resolve() : Promise.reject(failure);
  });
  const asked = makeAskedWorkspace({ name: 'Lumen Works', address: 'lumen' });
  await assert.rejects(workspaces.make(makeNewcomer(), asked), { message: 'The database is gone' });
  const left = [first.copy.held(), await first.store.first()];
  const made = await workspaces.make(makeNewcomer(), asked);
  assert.deepEqual(
    [left, made, first.copy.held()?.address, first.store.beside],
    [[null, null], { id: 'workspace-2', name: 'Lumen Works', address: 'lumen' }, 'lumen', []],
  );
});

test('an example that was made and is held nowhere is an error, never an answer', async () => {
  const [acme, lost] = [await openKeptCopy(), await openCopy()];
  lost.store.keepFirst = () => Promise.resolve(null);
  const open = (): Promise<CopyWorkspace> => Promise.resolve(lost.copy);
  const workspaces = new CopyWorkspaces(acme.copy, makeOpening({ store: acme.store, belonging: acme.belonging, open }));
  await assert.rejects(workspaces.make(makeNewcomer(), makeAskedWorkspace({ start: 'example' })), {
    message: 'A demo was made and is not held',
  });
});
