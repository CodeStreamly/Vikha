// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The projects in one order on every server of a workspace, whichever of them read the page that ranks them. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { PlanService } from '../../src/application/refresh.ts';
import { MemoryRanking } from '../memoryRanking.ts';
import { makePlanSources } from '../moneyServices.ts';
import { KeptReports } from '../serving.ts';
import { MemoryPayments, sourcedTasks } from '../support.ts';

/** A page that ranks Acme's website and Lumen Works, and what every server of the workspace keeps of it. */
class RankedBoard {
  readonly kept = new MemoryRanking();
  ranks: Record<string, number> = { 'Lumen Works': 10, 'Acme — Website': 5 };

  /** The plan of one more server over it, which tells its failures here and reads the page so, on a clock that stands. */
  plans(reporter = new KeptReports(), read = () => Promise.resolve(this.ranks), seconds = 1): PlanService {
    const sources = makePlanSources(new MemoryPayments());
    const tasks = sourcedTasks().map((task) => (task.item.key === 'AC-6' ? { ...task, project: 'Lumen Works' } : task));
    const page = { address: 'https://acme.example/ranks', read };
    const moment = { seconds: () => seconds };
    return new PlanService({
      ...sources,
      tasks: { ...sources.tasks, tasks: () => Promise.resolve(tasks) },
      priorities: { page, kept: this.kept, moment, reporter },
      lastChange: () => Promise.resolve(this.kept.changes),
    });
  }
}

/** The projects of the plan this server gives now, in their order, each with its priority. */
async function ranked(plans: PlanService): Promise<(readonly [string, number | undefined])[]> {
  const { plan } = await plans.last();
  return plan.projects.map(({ name, priority }) => [name, priority]);
}

test('a server that read no page orders the projects as the one that did', async () => {
  const board = new RankedBoard();
  await board.plans().refresh();
  assert.deepEqual(await ranked(board.plans()), [
    ['Lumen Works', 10],
    ['Acme — Website', 5],
  ]);
});

test('a page that ranks them otherwise since is followed by a server that drew the plan before, though no task changed', async () => {
  const board = new RankedBoard();
  const [pulling, other] = [board.plans(), board.plans()];
  await pulling.refresh();
  await ranked(other);
  board.ranks = { 'Lumen Works': 1, 'Acme — Website': 5 };
  await pulling.refresh();
  assert.deepEqual(await ranked(other), [
    ['Acme — Website', 5],
    ['Lumen Works', 1],
  ]);
});

test('a server slow to read the page does not bring back the order the page had before another read it', async () => {
  const [board, slow] = [new RankedBoard(), Promise.withResolvers<Record<string, number>>()];
  const pulling = board.plans(new KeptReports(), () => slow.promise, 1).refresh();
  await board.plans(new KeptReports(), undefined, 2).refresh();
  slow.resolve({ 'Lumen Works': 1, 'Acme — Website': 5 });
  await pulling;
  assert.deepEqual(await ranked(board.plans()), [
    ['Lumen Works', 10],
    ['Acme — Website', 5],
  ]);
});

test('priorities that were read and could not be kept fail the refresh, and are not told as a page that was not read', async () => {
  const [board, reports] = [new RankedBoard(), new KeptReports()];
  board.kept.keep = () => Promise.reject(new Error('the database is away'));
  await assert.rejects(board.plans(reports).refresh(), { message: 'the database is away' });
  assert.deepEqual(reports.reports, []);
});
