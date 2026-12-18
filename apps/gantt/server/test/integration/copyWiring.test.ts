// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The wired server follows its workspace: the plan, money and procurements it serves are the parts of the workspace
 * held now, a delete is logged, and a fresh demo, the invented studio put in through the use cases, is served at
 * once, on a throwaway database.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { LOG } from '../../src/interface/log.ts';
import { wire } from '../../src/wiring.ts';
import { makeNewcomer } from '../copying.ts';
import { folder, KeptReports } from '../serving.ts';
import { join } from 'node:path';
import { FIXTURES } from '../support.ts';
import { withDatabase } from './databases.ts';

test('a deleted workspace is logged and its parts let go; the demo made next is what the services serve', async () => {
  await withDatabase(async (url) => {
    const root = folder();
    const env = { TEAM_FILE: `${FIXTURES}config.toml`, CACHE_DIR: root, STATIC_DIR: root, DATABASE_URL: url };
    const { services, db } = await wire(env, new KeptReports());
    const lines: string[] = [];
    LOG.sink = { write: (text: string) => lines.push(text) };
    const held = services.workspace.held();
    await services.workspace.remove({ by: 'copy key', name: held?.name ?? '' });
    LOG.sink = process.stderr;
    const parts = services.workspace.parts();
    const served = [services.plan === parts.plans, services.money === parts.money, services.costs === parts.costs];
    await services.workspace.welcome(makeNewcomer());
    const demo = services.workspace.parts();
    await db.destroy();
    assert.deepEqual(
      [
        lines.some((line) =>
          line.includes(`"level":"info","message":"Workspace ${held?.id ?? ''} deleted by its owner"`),
        ),
        served,
      ],
      [true, [true, true, true]],
    );
    assert.deepEqual([services.workspace.held()?.name, services.plan === demo.plans], ['Demo', true]);
  });
}, 120_000);

test('the demo an empty copy makes is the invented studio, put in through the use cases', async () => {
  await withDatabase(async (url) => {
    const root = folder();
    const env = { TEAM_FILE: join(root, 'none.toml'), CACHE_DIR: root, STATIC_DIR: root, DATABASE_URL: url };
    const { services, db } = await wire(env, new KeptReports());
    await services.workspace.welcome(makeNewcomer());
    const { plan } = await services.plan.last();
    const filled = [
      plan.items.length,
      (plan.payments ?? []).map((payment) => payment.id).toSorted(),
      (plan.costs ?? []).map((cost) => cost.id).toSorted(),
      (await services.team.members()).map((member) => [member.email, member.role]),
    ];
    await db.destroy();
    assert.deepEqual(filled, [
      62,
      ['PAY-1', 'PAY-2', 'PAY-3', 'PAY-4', 'PAY-5', 'PAY-6', 'PAY-7', 'PAY-8'],
      ['CO-001', 'CO-002', 'CO-003', 'CO-004', 'CO-005', 'CO-006', 'CO-007'],
      [
        ['pat@acme.example', 'owner'],
        ['nadia@studio.example', 'manager'],
        ['omar@studio.example', 'member'],
        ['lee@studio.example', 'member'],
        ['sofia@studio.example', 'member'],
        ['theo@studio.example', 'member'],
      ],
    ]);
  });
}, 120_000);
