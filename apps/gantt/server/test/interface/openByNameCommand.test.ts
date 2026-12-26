// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The command `open-by-name <address> <name>` (#768): the name given back to a workspace no name opens, what it says,
 * and when it gives none.
 *
 * @remarks
 * The copy is `test/entering.ts`'s: Acme has Ola's account, Quillbrook is Dana's by her name alone.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { nameEmail } from '../../src/domain/enteredNames.ts';
import { openByNameCommand } from '../../src/interface/openByNameCommand.ts';
import { openEntered, type EnteredCopy } from '../entering.ts';
import { ACME, enterAt } from '../hostBrowser.ts';

/** How the command is used. */
const USAGE = "usage: node src/main.ts open-by-name <the first part of the workspace's address> <name>";

/** The command run with these arguments: its exit code and what it said. */
async function run({ served }: EnteredCopy, args: readonly string[], isOnOwnMachine = true): Promise<unknown[]> {
  const said: string[] = [];
  const code = await openByNameCommand(args, served, { isOnOwnMachine, say: (line) => said.push(line) });
  return [code, said];
}

/** That the command with these arguments says this and exits so, no name kept and none given back to Acme. */
async function assertGivesNothing(
  { copy, args, isOnOwnMachine = true }: { copy: EnteredCopy; args: readonly string[]; isOnOwnMachine?: boolean },
  told: readonly [number, readonly string[]],
): Promise<void> {
  const ran = await run(copy, args, isOnOwnMachine);
  const names = (await copy.named.names.all()).map(({ name }) => name);
  const { ownerName } = copy.named.first.store.kept?.settings ?? {};
  assert.deepEqual([ran, names, ownerName], [told, ['Ola', 'Dana', 'Omar'], undefined]);
}

test('AC6: a name given back opens the workspace, though it was never entered, and the history says by what', async () => {
  const copy = await openEntered();
  const before = await enterAt(copy.browser(), ACME, 'Priya Nair');
  const ran = await run(copy, ['acme', ' Priya Nair ']);
  const after = await enterAt(copy.browser(), ACME, 'Priya Nair');
  const said = 'Priya Nair opens Acme again, as its owner, until they pass the test of the sign-in in Settings.';
  assert.deepEqual([before, ran, after], [403, [0, [said]], 200]);
  assert.deepEqual(copy.named.first.store.log.at(-1), {
    by: 'open-by-name',
    comment: '',
    summary: 'Entering by name: given back to Priya Nair',
  });
});

test('AC6: the owner’s own name given back is kept by the address it had, and the account stays the owner’s', async () => {
  const copy = await openEntered();
  await run(copy, ['acme', 'ola']);
  const { owner, ownerAccount, ownerName } = copy.named.first.store.kept?.settings ?? {};
  const names = (await copy.named.names.all()).map(({ name }) => name);
  assert.deepEqual(
    [owner, ownerAccount, ownerName, names],
    [nameEmail('Ola'), 'ola@acme.example', nameEmail('Ola'), ['Ola', 'Dana', 'Omar']],
  );
});

test.for([[], ['acme'], ['acme', ' '], ['acme', 'Priya', 'Nair']])(
  'with %j the command says how it is used, and gives nothing',
  async (args) => {
    await assertGivesNothing({ copy: await openEntered(), args }, [2, [USAGE]]);
  },
);

test('at an address with no workspace the command says how to name one, and gives nothing', async () => {
  const why =
    'No workspace of this copy is at lumen: name it by the first part of its address, ' +
    "acme for acme.<the copy's address>";
  await assertGivesNothing({ copy: await openEntered(), args: ['lumen', 'Priya'] }, [1, [why]]);
});

test('on a server the command gives nothing: nobody enters by a name there', async () => {
  await assertGivesNothing({ copy: await openEntered(), args: ['acme', 'Priya'], isOnOwnMachine: false }, [
    1,
    ['This copy is on a server, where nobody enters by a name'],
  ]);
});

test('a workspace with no owner yet is given no name: the first to enter it becomes its owner', async () => {
  const copy = await openEntered();
  await copy.named.first.copy.edit(
    (held) => ({ ...held, settings: { ...held.settings, owner: undefined, ownerAccount: undefined } }),
    { by: 'Dana', comment: '', summary: 'no owner' },
  );
  const why = 'This workspace has no owner yet: the first to enter it, by a name too, becomes its owner';
  await assertGivesNothing({ copy, args: ['acme', 'Priya'] }, [1, [why]]);
});
