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
import { buildPlan } from '../../src/domain/plan.ts';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import { taskOf } from '../../src/infrastructure/atlassian/tasks.ts';
import { TomlTeamFile } from '../../src/infrastructure/files.ts';
import { parsed, PAYMENTS } from '../../src/infrastructure/parse.ts';
import { REPOSITORY } from '../support.ts';

/** The seed folder. */
const SEED = new URL('apps/gantt/seed/', REPOSITORY).pathname;

/** The seed's plan on 11 Dec 2026, built as the server builds it from the cache and the team file. */
function buildSeedPlan(): ReturnType<typeof buildPlan> {
  const cache = new JiraCache(`${SEED}jira`);
  return buildPlan({
    tasks: cache.items().map((raw) => taskOf(raw)),
    team: new TomlTeamFile(`${SEED}team/config.toml`).readNow(),
    timeOff: [],
    priorities: {},
    today: '2026-12-11',
    asOf: cache.state().asOf ?? '',
    taskUrlBase: '',
  });
}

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
