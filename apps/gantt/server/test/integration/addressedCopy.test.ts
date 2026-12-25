// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A wired copy finds its workspaces by their addresses on a real PostgreSQL (#385), and serves each at its own.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { DbWorkspaceAddresses } from '../../src/infrastructure/database/workspaceAddresses.ts';
import { makeApp } from '../../src/interface/http.ts';
import { wire } from '../../src/wiring.ts';
import { HostBrowser } from '../hostBrowser.ts';
import { folder, KeptReports } from '../serving.ts';
import { makeSignedIn } from '../signingIn.ts';
import { FIXTURES } from '../support.ts';
import { withDatabase } from './databases.ts';

/** The address of a workspace under this copy's name. */
function under(address: string): string {
  return `https://${address}.vikha.local`;
}

test('AC1, AC4, AC5: each person’s workspace opens at its address, another’s is refused, and an address none has is told apart', async () => {
  await withDatabase(async (url) => {
    const root = folder();
    const env = { TEAM_FILE: `${FIXTURES}config.toml`, CACHE_DIR: root, STATIC_DIR: root, DATABASE_URL: url };
    const { services, served, db } = await wire(env, new KeptReports());
    await services.entry.enter('Ola');
    const dana = await services.entry.enter('Dana');
    await served.switcher.add(makeSignedIn(dana), { name: 'Lumen Works', address: 'lumen', start: 'empty' });
    const kept = await db.selectFrom('workspaces').select(['id', 'name', 'address']).orderBy('created_at').execute();
    const [first = { id: '', name: '', address: '' }, second = { id: '', name: '', address: '' }] = kept;
    const found = [await served.at(first.address), await served.at(second.address), await served.at('nobody')];
    const id = await new DbWorkspaceAddresses(db).idAt(second.address);
    const app = makeApp(services, { static: root, hosts: new Set(['vikha.local', '*.vikha.local']) }, served);
    const browser = new HostBrowser(app);
    const own = under(second.address);
    const entered = (await browser.ask(`${own}/api/who`, { method: 'POST', body: { name: 'Dana' } })).status;
    const statuses: number[] = [];
    for (const origin of [own, under(first.address), under('nobody')]) {
      statuses.push((await browser.ask(`${origin}/api/workspace`)).status);
    }
    await db.destroy();
    assert.deepEqual([found, id, entered, statuses], [[first, second, null], second.id, 200, [200, 403, 404]]);
  });
}, 120_000);
