// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The shared settings over HTTP to one limited to some projects: read with the entries of those alone, and a save by
 * them leaves the rest as it was, with what is the whole workspace's as kept, and is refused when it sends that
 * otherwise; without the load area nobody else's hours a month.
 *
 * @remarks
 * Dana signs in (`test/grantPeople.ts`); the plan shows the people the site's records name.
 */
import assert from 'node:assert/strict';
import type { MemberAccess } from '@vikha/domain';
import { test } from 'vitest';
import { posted, read, toCopy } from '../authorizing.ts';
import { makeEmail } from '../factories.ts';
import { danasClient, fromDana, type DanasClient } from '../grantPeople.ts';
import { folder, KeptReports, services } from '../serving.ts';

/** What the workspace keeps: the order of two projects, and the hours of Pat (`pm-1`), of the workspace's own people. */
const KEPT = { blockedLimit: 3, priorities: { acmewebsite: 100, app: 90 }, people: { 'pm-1': { hours: 80 } } };

/** What is kept after a save that sets the website's place in the order and nothing else. */
const MOVED = { settings: { ...KEPT, priorities: { acmewebsite: 80, app: 90 } }, version: 2 };

/** Dana's client as a manager with this access, over the settings kept, and those settings. */
async function managing(access: MemberAccess): Promise<[DanasClient, () => Promise<unknown>]> {
  const { settings } = await services(folder(), new KeptReports());
  await settings.keep(JSON.stringify(KEPT), null);
  const client = await danasClient('read', { dana: { role: 'manager', access }, swapped: { settings } });
  return [client, () => settings.read()];
}

/** The access of one limited to the website who edits the settings, the load closed to them. */
const OF_THE_WEBSITE = { projects: ['acmewebsite'], areas: { settings: 'edit', load: 'none' } } as const;

/** What they are told of a setting that is the whole workspace's. */
const NOT_THEIRS = { error: "Only a person who sees every project changes the workspace's settings" };

/** Dana's save of these settings over this version, the first unless said. */
function saveOf(settings: Record<string, unknown>, version: number | null = 1): Request {
  const sent = posted('/api/settings', { settings, version });
  return fromDana(new Request(sent, { method: 'PUT' }));
}

test('one limited to the website reads its place in the order alone, and nobody’s hours', async () => {
  const [client] = await managing(OF_THE_WEBSITE);
  assert.deepEqual(await read(await client.fetch(fromDana(toCopy('/api/settings')))), [
    200,
    { settings: { blockedLimit: 3, priorities: { acmewebsite: 100 }, people: {} }, version: 1 },
  ]);
});

test('without the load area a person reads everything but the hours of others', async () => {
  const [client] = await managing({ areas: { load: 'none' } });
  assert.deepEqual(await read(await client.fetch(fromDana(toCopy('/api/settings')))), [
    200,
    { settings: { ...KEPT, people: {} }, version: 1 },
  ]);
});

test('a save by one limited to the website keeps the rest, and answers them only what they see', async () => {
  const [client, kept] = await managing(OF_THE_WEBSITE);
  const asked = { priorities: { acmewebsite: 80, app: 1 }, people: {}, blockedLimit: 3 };
  assert.deepEqual(await read(await client.fetch(saveOf(asked))), [
    200,
    { settings: { ...asked, priorities: { acmewebsite: 80 } }, version: 2 },
  ]);
  assert.deepEqual(await kept(), MOVED);
});

test('settings sent as the page shows them, with more than is kept, change the entries of the website alone', async () => {
  const [client, kept] = await managing(OF_THE_WEBSITE);
  const shown = { ...KEPT, priorities: { acmewebsite: 80 }, people: {} };
  const usual = { horizonWeeks: 6, autoUpdate: false, workspace: { currency: 'EUR' } };
  assert.deepEqual(await read(await client.fetch(saveOf({ ...usual, ...shown }))), [
    200,
    { settings: shown, version: 2 },
  ]);
  assert.deepEqual(await kept(), MOVED);
});

test('the order of a project one limited to the website does not see is read by the owner whatever they send for it', async () => {
  const { settings } = await services(folder(), new KeptReports());
  await settings.keep(JSON.stringify(KEPT), null);
  const dana = await danasClient('read', { dana: { role: 'manager', access: OF_THE_WEBSITE }, swapped: { settings } });
  const owner = await danasClient('read', { signedIn: { email: makeEmail('nadia') }, swapped: { settings } });
  const statuses = [
    (await dana.fetch(saveOf({ blockedLimit: 3, priorities: null, people: 'none' }))).status,
    (await dana.fetch(saveOf({ blockedLimit: 3, priorities: ['acmewebsite'], people: [] }, 2))).status,
  ];
  const shown = await read(await owner.fetch(fromDana(toCopy('/api/settings'))));
  const left = { ...KEPT, priorities: { app: 90 } };
  assert.deepEqual(
    [statuses, shown],
    [
      [200, 200],
      [200, { settings: left, version: 3 }],
    ],
  );
});

test('a setting of the whole workspace left out by one limited to the website stays as kept', async () => {
  const [client, kept] = await managing(OF_THE_WEBSITE);
  const [status] = await read(await client.fetch(saveOf({ priorities: { acmewebsite: 80 } })));
  assert.deepEqual([status, await kept()], [200, MOVED]);
});

test('one limited to the website who sends a kept setting of the whole workspace otherwise saves nothing', async () => {
  const [client, kept] = await managing(OF_THE_WEBSITE);
  const asked = { priorities: { acmewebsite: 80 }, people: {} };
  const answers = [
    await read(await client.fetch(saveOf({ ...asked, blockedLimit: 5 }))),
    await read(await client.fetch(saveOf({ ...asked, blockedLimit: null }))),
    await read(await client.fetch(saveOf({ ...asked, blockedLimit: 5, horizonWeeks: 6 }))),
  ];
  assert.deepEqual([answers, await kept()], [Array(3).fill([403, NOT_THEIRS]), { settings: KEPT, version: 1 }]);
});

test('a setting of the whole workspace sent by one limited to the website over an older version is told as changed', async () => {
  const [client, kept] = await managing(OF_THE_WEBSITE);
  const [status] = await read(await client.fetch(saveOf({ blockedLimit: 5 }, 2)));
  assert.deepEqual([status, await kept()], [409, { settings: KEPT, version: 1 }]);
});

test('one who sees every project replaces, adds and leaves out the settings of the whole workspace', async () => {
  const [client, kept] = await managing({ areas: { settings: 'edit' } });
  const more = { ...KEPT, blockedLimit: 5, horizonWeeks: 6 };
  const less = { priorities: KEPT.priorities, people: KEPT.people, horizonWeeks: 8 };
  const saved = [await read(await client.fetch(saveOf(more))), await read(await client.fetch(saveOf(less, 2)))];
  assert.deepEqual(saved, [
    [200, { settings: more, version: 2 }],
    [200, { settings: less, version: 3 }],
  ]);
  assert.deepEqual(await kept(), { settings: less, version: 3 });
});

test('before anybody saved any there are none, and a first save by one limited to the website keeps theirs alone', async () => {
  const { settings } = await services(folder(), new KeptReports());
  const dana = { role: 'manager', access: OF_THE_WEBSITE } as const;
  const client = await danasClient('read', { dana, swapped: { settings } });
  const none = await read(await client.fetch(fromDana(toCopy('/api/settings'))));
  const asked = { priorities: { acmewebsite: 80, app: 1 }, blockedLimit: 5 };
  const saved = await read(await client.fetch(saveOf(asked, null)));
  const first = { settings: { priorities: { acmewebsite: 80 } }, version: 1 };
  assert.deepEqual(
    [none, saved],
    [
      [200, { settings: null, version: null }],
      [200, first],
    ],
  );
  assert.deepEqual(await settings.read(), first);
});
