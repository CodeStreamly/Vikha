// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy's workspace: whoever starts an empty copy from the example gets a demo, the invented studio filled in
 * through the use cases, which they own;
 * the first member into a workspace with no owner becomes it; the owner deletes it by name, which empties the copy;
 * the plan follows each change without a restart.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { following } from '../../src/application/following.ts';
import { heldClock, type Parts } from '../../src/application/copyParts.ts';
import { makeEmail } from '../factories.ts';
import { makeNewcomer, openCopy, openKeptCopy } from '../copying.ts';
import { makeWorkspaceDraft } from '../workspaces.ts';

/** The error a promise rejects with, as its kind and message; 'resolved' when it does not. */
async function refusalOf(promise: Promise<unknown>): Promise<string> {
  return promise.then(
    () => 'resolved',
    (error: unknown) => (error instanceof Error ? `${error.name}: ${error.message}` : 'not an error'),
  );
}

test('whoever starts an empty copy from the example gets the demo: named Demo, their own, its plan and payments from the seed', async () => {
  const { copy, store } = await openCopy();
  const before = [copy.isEmpty(), (await copy.parts().plans.last()).plan.items.length];
  const isMade = await copy.welcome(makeNewcomer());
  const { plan } = await copy.parts().plans.last();
  assert.deepEqual(
    [before, isMade, copy.isEmpty(), store.kept?.name, copy.roleOf(makeEmail('Pat')), plan.items.length > 0],
    [[true, 0], true, false, 'Demo', 'owner', true],
  );
  assert.deepEqual(
    (plan.payments ?? []).map((payment) => payment.id),
    ['PL-1', 'PL-2', 'PL-5'],
  );
});

test("the demo's team is the studio's, made today, with the newcomer in the PM's seat", async () => {
  const { copy, studio, store } = await openCopy();
  await copy.welcome(makeNewcomer());
  assert.deepEqual(
    [(await copy.team()).members.map((member) => [member.id, member.email]), studio.days, store.kept?.settings.madeOn],
    [
      [
        ['dev-1', 'dana@acme.example'],
        ['pm-1', 'pat@acme.example'],
      ],
      ['2026-12-03'],
      '2026-12-03',
    ],
  );
});

test("the demo's procurements go in through their use case: an id, the plan's project, the PM's change, logged", async () => {
  const { copy } = await openCopy();
  await copy.welcome(makeNewcomer());
  const [cost] = (await copy.parts().plans.last()).plan.costs ?? [];
  assert.deepEqual(
    [cost?.id, cost?.project, cost?.from, cost?.log.map((entry) => [entry.by, entry.action, entry.comment])],
    ['CO-001', 'acmewebsite', '2026-12-03', [['pm-1', 'cost.add', 'Set up with the demo']]],
  );
});

test("the demo's money received goes in through the receipts' use case, by the PM, logged with why", async () => {
  const { copy } = await openCopy();
  await copy.welcome(makeNewcomer());
  const payment = (await copy.parts().plans.last()).plan.payments?.find((one) => one.id === 'PL-5');
  assert.deepEqual(
    [
      payment?.received.map(({ date, amount }) => [date, amount]),
      (payment?.log ?? []).map((entry) => [entry.by, entry.action, entry.comment]),
    ],
    [
      [
        ['2026-03-20', 100],
        ['2026-12-03', 40],
      ],
      [['pm-1', 'receipt.add', 'Set up with the demo']],
    ],
  );
});

test("the demo's members get their access from its owner, saying why, their projects by the plan's ids", async () => {
  const { copy, members } = await openCopy();
  await copy.welcome(makeNewcomer());
  const seen = members.changes.map(({ workspace, member, by, note }) => [
    workspace,
    member.email,
    member.role,
    by,
    note,
  ]);
  assert.deepEqual(seen, [
    ['workspace-2', 'dana@acme.example', 'manager', 'pat@acme.example', 'Set up with the demo'],
    ['workspace-2', 'lee@acme.example', 'member', 'pat@acme.example', 'Set up with the demo'],
  ]);
  assert.deepEqual(
    members.changes.map((change) => change.member.access),
    [{}, { projects: ['acmewebsite'] }],
  );
});

test("a newcomer whose email is one of the studio's members owns the demo, and that member is left out", async () => {
  const { copy, members } = await openCopy();
  const isMade = await copy.welcome(makeNewcomer({ email: 'Lee@Acme.example' }));
  assert.deepEqual(
    [isMade, copy.roleOf('lee@acme.example'), members.changes.map((change) => change.member.email)],
    [true, 'owner', ['dana@acme.example']],
  );
});

test("the owner's access changes are under their email as the team keeps it, in lower case", async () => {
  const { copy, members } = await openCopy();
  await copy.welcome(makeNewcomer({ email: 'Pat@Acme.example' }));
  assert.deepEqual(
    members.changes.map((change) => change.by),
    ['pat@acme.example', 'pat@acme.example'],
  );
});

test('a copy that holds a workspace welcomes nobody: no demo is made and nothing changes', async () => {
  const { copy, store } = await openKeptCopy();
  const before = copy.parts();
  assert.deepEqual(
    [await copy.welcome(makeNewcomer()), store.kept?.name, copy.parts() === before],
    [false, 'Acme', true],
  );
});

test('two who start an empty copy from the example at once make one demo; the second is not welcomed', async () => {
  const { copy, store } = await openCopy();
  const both = await Promise.all([copy.welcome(makeNewcomer()), copy.welcome(makeNewcomer({ email: makeEmail() }))]);
  assert.deepEqual([both, store.kept?.settings.owner], [[true, false], 'pat@acme.example']);
});

test('a demo another server made first is taken up, not made again', async () => {
  const { copy, store } = await openCopy();
  await store.keepFirst(makeWorkspaceDraft({ name: 'Lumen Works' }));
  assert.deepEqual(
    [await copy.welcome(makeNewcomer()), copy.isEmpty(), copy.held()?.name],
    [false, false, 'Lumen Works'],
  );
});

test('the first member into a workspace with no owner becomes it, once; the next one is a member', async () => {
  const { copy, store } = await openKeptCopy();
  await copy.enter(makeEmail('Dana'));
  await copy.enter(makeEmail('pat'));
  assert.deepEqual(
    [store.kept?.settings.owner, copy.roleOf(makeEmail()), copy.roleOf(makeEmail('pat'))],
    ['dana@acme.example', 'owner', 'member'],
  );
});

test('a member coming in after another server made someone else the owner leaves that owner, and is a member', async () => {
  const { copy, store } = await openKeptCopy();
  await store.keepOwner('workspace-1', makeEmail('pat'));
  await copy.enter(makeEmail('Dana'));
  assert.deepEqual(
    [store.kept?.settings.owner, copy.roleOf(makeEmail('pat')), copy.roleOf(makeEmail())],
    ['pat@acme.example', 'owner', 'member'],
  );
});

test('nobody comes into an empty copy as a member, and nobody there has a role but member', async () => {
  const { copy, store } = await openCopy();
  await copy.enter(makeEmail());
  assert.deepEqual([store.kept, copy.roleOf(makeEmail()), (await copy.team()).members], [null, 'member', []]);
});

test('what is written through another store over an empty copy is answered, and the copy holds nothing after it', async () => {
  const { copy } = await openCopy();
  assert.deepEqual([await copy.keptBeside(() => Promise.resolve('written')), copy.held()], ['written', null]);
});

test('its owner deletes the workspace by name: its data and tasks go, the copy is empty, the delete is logged', async () => {
  const { copy, store, folders, said } = await openCopy();
  await copy.welcome(makeNewcomer());
  await copy.remove({ by: { email: makeEmail('pat') }, name: 'Demo' });
  const { plan } = await copy.parts().plans.last();
  assert.deepEqual(
    [copy.isEmpty(), store.wipes, store.isMarked, folders.drops, plan.items.length, (await copy.team()).members],
    [true, 1, true, 1, 0, []],
  );
  assert.deepEqual(said, ['Workspace workspace-2 deleted by its owner']);
});

test("once the copy's first is deleted it holds none, and the workspaces beside it stay as they were", async () => {
  const { copy, store, said } = await openCopy();
  await copy.welcome(makeNewcomer());
  const studio = await store.keepBeside(makeWorkspaceDraft({ name: 'Studio' }), null);
  await copy.remove({ by: { email: makeEmail('pat') }, name: 'Demo' });
  assert.deepEqual([copy.held(), store.beside, said], [null, [studio], ['Workspace workspace-2 deleted by its owner']]);
});

test('after a delete the next who starts from the example gets a fresh demo and owns it', async () => {
  const { copy, store } = await openCopy();
  await copy.welcome(makeNewcomer());
  await copy.remove({ by: 'copy key', name: 'Demo' });
  const isWelcomed = await copy.welcome(makeNewcomer({ email: makeEmail('omar') }));
  assert.deepEqual(
    [isWelcomed, store.kept?.settings.owner, copy.roleOf(makeEmail('omar'))],
    [true, 'omar@acme.example', 'owner'],
  );
});

test('a delete by someone else, by another name, or of an empty copy is refused and deletes nothing', async () => {
  const { copy, store } = await openCopy();
  const empty = await refusalOf(copy.remove({ by: 'copy key', name: 'Demo' }));
  await copy.welcome(makeNewcomer());
  const refusals = [
    empty,
    await refusalOf(copy.remove({ by: { email: makeEmail() }, name: 'Demo' })),
    await refusalOf(copy.remove({ by: { email: makeEmail('pat') }, name: 'Acme' })),
  ];
  assert.deepEqual(
    [refusals, store.wipes, copy.isEmpty()],
    [
      [
        'RefusedError: This copy holds no workspace',
        "NotOwnerError: Only the workspace's owner may delete it",
        "RefusedError: Type the workspace's name, Demo, to delete it",
      ],
      0,
      false,
    ],
  );
});

test('whoever watches the parts hears each change: the demo made and the workspace deleted', async () => {
  const { copy } = await openCopy();
  const heard: string[] = [];
  copy.watch((parts: Parts) => {
    heard.push(String(parts.tracker));
    return Promise.resolve();
  });
  await copy.welcome(makeNewcomer());
  await copy.remove({ by: 'copy key', name: 'Demo' });
  assert.deepEqual(heard, ['Trackly', 'null']);
});

test("the clock and zone the copy lends follow the workspace held: none in UTC, the demo in its team's zone, none again", async () => {
  const { copy } = await openCopy();
  const [clock, held] = [heldClock(copy), following(copy)];
  const seen = [[held.zone(), clock.today(), clock.minute()]];
  await copy.welcome(makeNewcomer());
  seen.push([held.zone(), clock.today(), clock.minute()]);
  await copy.remove({ by: 'copy key', name: 'Demo' });
  seen.push([held.zone(), clock.today(), clock.minute()]);
  assert.deepEqual(seen, [
    ['UTC', '2026-12-03', 'now in UTC'],
    ['Europe/Kyiv', '2026-12-04', 'now in Europe/Kyiv'],
    ['UTC', '2026-12-03', 'now in UTC'],
  ]);
});

test("the plan refreshed and the last pull are the held workspace's: none, then the demo's tracker, which refreshes", async () => {
  const { copy } = await openCopy();
  const held = following(copy);
  const before = await held.pulledAt();
  await assert.rejects(held.refresh(), { message: 'No tracker account' });
  await copy.welcome(makeNewcomer());
  await held.refresh();
  assert.deepEqual([before, await held.pulledAt()], ['', '2026-12-03T19:40']);
});

test('a demo that fails half-made is undone: the copy stays empty, and the next try makes it whole', async () => {
  const { copy, store, studio } = await openCopy();
  studio.failure = new Error('EACCES, Permission denied');
  await assert.rejects(copy.welcome(makeNewcomer()), { message: 'EACCES, Permission denied' });
  const after = [copy.held(), await store.first(), (await copy.parts().plans.last()).plan.items.length];
  studio.failure = null;
  const isWelcomed = await copy.welcome(makeNewcomer());
  assert.deepEqual([...after, isWelcomed, copy.held()?.name], [null, null, 0, true, 'Demo']);
});

test('a demo that fails and then fails to be undone reports both failures, the first one first', async () => {
  const { copy, store, studio } = await openCopy();
  [studio.failure, store.wipeFailure] = [new Error('EACCES, Permission denied'), new Error('The database is gone')];
  const failure = await copy.welcome(makeNewcomer()).then(
    () => null,
    (error: unknown) => error,
  );
  assert.ok(failure instanceof AggregateError);
  const { message, errors }: { readonly message: string; readonly errors: readonly unknown[] } = failure;
  assert.deepEqual(
    [message, errors.map((error) => (error instanceof Error ? error.message : ''))],
    ['Making the workspace failed and could not be undone', ['EACCES, Permission denied', 'The database is gone']],
  );
});
