// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The invented workspace development runs on (`apps/gantt/seed/`): its Jira cache, team and payments file are
 * read through the server's own adapters and validators, and make a chart with both projects, every person, and
 * every payment placed on its project.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'vitest';
import { imported } from '../../src/domain/importing.ts';
import { parsed, PAYMENTS } from '../../src/infrastructure/parse.ts';
import { buildSeedPlan, SEED } from '../seeding.ts';

test('the seed makes a chart of two invented projects and its three people, by their Jira names', () => {
  const plan = buildSeedPlan();
  assert.deepEqual(plan.projects.map((project) => project.name).sort(), ['Acme — Website', 'Lumen Works — Mobile app']);
  assert.deepEqual(plan.people.map((person) => person.name).sort(), ['Nadia K', 'Omar Haddad', 'Pat Lee']);
  assert.equal(plan.items.length, 10);
  assert.equal(plan.asOf, '2026-12-10T10:00');
});

test("the seed's payments all land on a project of the chart, with nothing left unread", () => {
  const plan = buildSeedPlan();
  const doc = parsed(PAYMENTS, readFileSync(`${SEED}finance/payments.json`, 'utf8'));
  const got = imported(doc, plan.items, new Map(plan.projects.map((project) => [project.id, project.name])));
  assert.deepEqual(
    got.payments.map((payment) => [payment.id, payment.project]),
    [
      ['PAY-1', 'acmewebsite'],
      ['PAY-2', 'acmewebsite'],
      ['PAY-3', 'lumenworksmobileapp'],
    ],
  );
  assert.deepEqual(got.gaps, []);
});
