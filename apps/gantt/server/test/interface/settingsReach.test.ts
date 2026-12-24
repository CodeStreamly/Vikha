// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The shared settings over HTTP to one limited to some projects: read with the entries of those alone, and a save by
 * them leaves the rest as it was; without the load area nobody else's hours a month.
 *
 * @remarks
 * Dana signs in (`test/grantPeople.ts`); the plan shows the people the site's records name.
 */
import assert from 'node:assert/strict';
import type { MemberAccess } from '@vikha/domain';
import { test } from 'vitest';
import { posted, read, toCopy } from '../authorizing.ts';
import { danasClient, fromDana, type DanasClient } from '../grantPeople.ts';
import { folder, KeptReports, services } from '../serving.ts';

/** What the workspace keeps: the order of two projects, and Omar's hours. */
const KEPT = { blockedLimit: 3, priorities: { website: 100, app: 90 }, people: { omar: { hours: 80 } } };

/** Dana's client as a manager with this access, over the settings kept, and those settings. */
async function managing(access: MemberAccess): Promise<[DanasClient, () => Promise<unknown>]> {
  const { settings } = await services(folder(), new KeptReports());
  await settings.keep(JSON.stringify(KEPT), null);
  const client = await danasClient('read', { dana: { role: 'manager', access }, swapped: { settings } });
  return [client, () => settings.read()];
}

/** Dana's save of these settings over the first version. */
function saveOf(settings: Record<string, unknown>): Request {
  const sent = posted('/api/settings', { settings, version: 1 });
  return fromDana(new Request(sent, { method: 'PUT' }));
}

test('one limited to the website reads its place in the order alone, and nobody’s hours', async () => {
  const [client] = await managing({ projects: ['website'] });
  assert.deepEqual(await read(await client.fetch(fromDana(toCopy('/api/settings')))), [
    200,
    { settings: { blockedLimit: 3, priorities: { website: 100 }, people: {} }, version: 1 },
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
  const [client, kept] = await managing({ projects: ['website'], areas: { settings: 'edit' } });
  const asked = { blockedLimit: 5, priorities: { website: 80, app: 1 }, people: {} };
  assert.deepEqual(await read(await client.fetch(saveOf(asked))), [
    200,
    { settings: { ...asked, priorities: { website: 80 } }, version: 2 },
  ]);
  assert.deepEqual(await kept(), {
    settings: { ...KEPT, blockedLimit: 5, priorities: { website: 80, app: 90 } },
    version: 2,
  });
});

test('before anybody saved any there are none, and a first save by one limited to the website keeps theirs alone', async () => {
  const { settings } = await services(folder(), new KeptReports());
  const access = { projects: ['website'], areas: { settings: 'edit' } } as const;
  const client = await danasClient('read', { dana: { role: 'manager', access }, swapped: { settings } });
  const none = await read(await client.fetch(fromDana(toCopy('/api/settings'))));
  const sent = posted('/api/settings', { settings: { priorities: { website: 80, app: 1 } }, version: null });
  const saved = await read(await client.fetch(fromDana(new Request(sent, { method: 'PUT' }))));
  assert.deepEqual(none, [200, { settings: null, version: null }]);
  assert.deepEqual(saved, [200, { settings: { priorities: { website: 80 } }, version: 1 }]);
});
