// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The tasks of the invented studio's own project on a real PostgreSQL: put in through the use case the page calls when
 * the demo is made, on every level, with what its people said, and gone with the example.
 */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import type { GanttItem, GanttPlan } from '@vikha/domain';
import type { Kysely } from 'kysely';
import { test, vi } from 'vitest';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { wire } from '../../src/wiring.ts';
import { makeNewcomer } from '../copying.ts';
import { folder, KeptReports } from '../serving.ts';
import { withDatabase } from './databases.ts';

vi.mock('../../src/infrastructure/http.ts', async (original) => (await import('./offline.ts')).offline(original));

/** The tasks of the studio's website on this plan. */
function siteOf({ items, projects }: GanttPlan): GanttItem[] {
  const site = projects.find(({ own }) => own === true)?.id;
  return items.filter(({ project }) => project === site);
}

/** The kinds of the links the studio says, in their order. */
const KINDS = ['startAfterEnd', 'startAfterEnd', 'endAfterEnd', 'cameFrom', 'related'];

/** The kinds of the links the database keeps, in the order they were made. */
async function kindsIn(db: Kysely<Database>): Promise<string[]> {
  return (await db.selectFrom('kept_links').select('kind').orderBy('place').execute()).map(({ kind }) => kind);
}

/**
 * The tasks of the website of a demo made over a fresh copy with its links, and what is left once its example was
 * deleted.
 */
async function tasksOver(url: string): Promise<readonly [GanttItem[], GanttItem[], (readonly string[])[]]> {
  const root = folder();
  const env = { TEAM_FILE: join(root, 'none.toml'), CACHE_DIR: root, STATIC_DIR: root, DATABASE_URL: url };
  const { services, db } = await wire(env, new KeptReports());
  try {
    await services.workspace.welcome(makeNewcomer());
    const site = siteOf((await services.workspace.parts().plans.last()).plan);
    const made = await kindsIn(db);
    await services.workspace.clearExample(makeNewcomer().email);
    return [site, (await services.workspace.parts().plans.last()).plan.items, [made, await kindsIn(db)]];
  } finally {
    await db.destroy();
  }
}

/** The name of the task each of these holds up, beside its own. */
function heldUp(site: readonly GanttItem[]): (readonly [string, string | undefined])[] {
  return site.flatMap(({ title, blocks }) =>
    blocks.map((key) => [title, site.find((one) => one.key === key)?.title] as const),
  );
}

test('the studio’s own project has tasks on every level, comments and one cancelled, and all go with the example', async () => {
  await withDatabase(async (url) => {
    const [site, left, links] = await tasksOver(url);
    const titles = new Map(site.map(({ key, title }) => [key, title]));
    const drawn = site.map(({ title, type, status, parent }) => [title, type, status, titles.get(parent ?? '')]);
    const [portfolio, pages, blog] = ['New portfolio is online', 'Case study pages', 'Studio blog is open'];
    assert.deepEqual(drawn, [
      [portfolio, 'epic', 'In Progress', undefined],
      [pages, 'story', 'In Progress', portfolio],
      ['A visitor books a call', 'story', 'To Do', portfolio],
      ['Contact form loses the phone number', 'bug', 'In Review', portfolio],
      ['The page itself', 'subtask', 'In Progress', pages],
      ['Page layout', 'subtask', 'Done', pages],
      ['Words of the first three cases', 'subtask', 'To Do', pages],
      [blog, 'epic', 'To Do', undefined],
      ['First article: how a brand book is made', 'task', 'Blocked', blog],
      ['Newsletter sign-up', 'story', 'Canceled', blog],
    ]);
    const layout = site.find(({ title }) => title === 'Page layout');
    assert.deepEqual([layout?.began, layout?.closed], [layout?.start, layout?.due]);
    const said = site.flatMap(({ comments = [] }) => comments);
    const [asks, answers] = said.map(({ by, to }) => [by, to]);
    assert.deepEqual([asks, answers, said.length], [['acct-lee', undefined], ['acct-pm', said[0]?.id], 2]);
    assert.deepEqual(heldUp(site), [
      ['Contact form loses the phone number', 'A visitor books a call'],
      ['Page layout', 'The page itself'],
    ]);
    assert.deepEqual([left, links], [[], [KINDS, []]]);
  });
}, 120_000);
