// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A refresh where no tracker is connected: there are no tasks to pull, and the plan drawn last stands. */
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, vi } from 'vitest';
import { NotConnectedError } from '../../src/application/ports.ts';
import { PlanService } from '../../src/application/refresh.ts';
import { teamFrom, type Team } from '../../src/domain/team.ts';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import { NoCredentials } from '../../src/infrastructure/atlassian/cachedItems.ts';
import { CLOCK, MemoryPayments } from '../support.ts';

test('with no tracker connected a refresh says so, has nothing to read, and the plan is not drawn again', async () => {
  const team = { read: vi.fn<() => Promise<Team>>(() => Promise.resolve(teamFrom({}))) };
  const tasks = new NoCredentials(new JiraCache(mkdtempSync(join(tmpdir(), 'vikha-plan-'))));
  const kept = { payments: new MemoryPayments(), reporter: { report: () => undefined } };
  const plans = new PlanService({ tasks, team, clock: CLOCK, ...kept });
  await plans.last();
  team.read.mockClear();
  await assert.rejects(plans.refresh(), NotConnectedError);
  assert.equal(team.read.mock.calls.length, 0);
});
