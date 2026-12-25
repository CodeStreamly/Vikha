// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What Jira tells of an item's project by its field, over a fake network: the option's id with its name now, also on the items read
 * before the option was renamed, whose «updated» stamp a rename does not move.
 */
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'vitest';
import type { SourcedTask } from '../../src/domain/tasks.ts';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import { JiraApi } from '../../src/infrastructure/atlassian/jira.ts';
import { JiraMirror } from '../../src/infrastructure/atlassian/mirror.ts';
import type { Atlassian } from '../../src/infrastructure/atlassian/site.ts';
import type { HttpAnswer, HttpRequest } from '../../src/infrastructure/http.ts';
import { answer } from '../http.ts';
import { FROM_BEFORE, makeOneProjectAccount } from '../jiraSite.ts';

/** A site of two items, the first of the project its option names now, the second of none; the searches sent. */
class RenamingSite {
  project: object = { id: '10001', value: 'Acme — Website' };
  readonly searches: unknown[] = [];

  /** The account over this site. */
  fakeAccount(): Atlassian {
    const send = (request: HttpRequest): Promise<HttpAnswer> => Promise.resolve(this.#answer(request));
    return makeOneProjectAccount(send);
  }

  /** The search with both items at one stamp, or the item asked for. */
  #answer(request: HttpRequest): HttpAnswer {
    const fields = { customfield_10044: this.project };
    if (request.method === 'POST') {
      this.searches.push(JSON.parse(request.body ?? '{}'));
      const issues = [
        { key: 'AC-1', fields: { ...fields, updated: 'a' } },
        { key: 'AC-2', fields: { updated: 'a', customfield_10044: null } },
      ];
      return answer({ issues, isLast: true });
    }
    const key = new URL(request.url).pathname.split('/').at(-1);
    const own = key === 'AC-1' ? fields : {};
    return answer({ key, fields: { summary: key, ...own }, changelog: { histories: [], total: 0 } });
  }
}

/** The project and its source as the tasks name them. */
function named(tasks: readonly SourcedTask[]): unknown[] {
  return tasks.map(({ project, origin }) => [project, origin]);
}

/** A mirror of the site in a new cache. */
function mirrorOf(site: RenamingSite): JiraMirror {
  const cache = new JiraCache(mkdtempSync(join(tmpdir(), 'vikha-cache-')));
  return new JiraMirror(new JiraApi(site.fakeAccount(), ['AC'], FROM_BEFORE), cache, () => '2026-12-03T19:40');
}

test('AC1: an item read before its project was renamed is of the same source, by the name now', async () => {
  const site = new RenamingSite();
  const mirror = mirrorOf(site);
  await mirror.pull();
  const before = named(await mirror.tasks());
  site.project = { id: '10001', value: 'Acme Shop' };
  await mirror.pull();
  const origin = { id: 'https://x 10001', readAs: 'Acme — Website' };
  assert.deepEqual(
    [before, named(await mirror.tasks())],
    [
      [
        ['Acme — Website', origin],
        [null, undefined],
      ],
      [
        ['Acme Shop', origin],
        [null, undefined],
      ],
    ],
  );
});

test('the search asks for the stamp and the project of every item', async () => {
  const site = new RenamingSite();
  await mirrorOf(site).pull();
  assert.deepEqual(site.searches, [
    { jql: 'project in ("AC") ORDER BY key ASC', maxResults: 500, fields: ['updated', 'customfield_10044'] },
  ]);
});

test('before a pull told the names, and with an option without an id, the project is its name alone', async () => {
  const cache = new JiraCache(mkdtempSync(join(tmpdir(), 'vikha-cache-')));
  const site = new RenamingSite();
  const mirror = new JiraMirror(new JiraApi(site.fakeAccount(), ['AC'], FROM_BEFORE), cache, () => '2026-12-03T19:40');
  await mirror.pull();
  cache.writeState({ ...cache.state(), projects: undefined });
  const untold = named(await mirror.tasks());
  site.project = { value: 'Acme — Website' };
  const plain = mirrorOf(site);
  await plain.pull();
  const byName = [
    ['Acme — Website', undefined],
    [null, undefined],
  ];
  assert.deepEqual([untold, named(await plain.tasks())], [byName, byName]);
});

test('an item whose option the last search did not name is called as it was read', async () => {
  const cache = new JiraCache(mkdtempSync(join(tmpdir(), 'vikha-cache-')));
  const mirror = new JiraMirror(
    new JiraApi(new RenamingSite().fakeAccount(), ['AC'], FROM_BEFORE),
    cache,
    () => '2026-12-03T19:40',
  );
  await mirror.pull();
  cache.writeState({ ...cache.state(), projects: { ...cache.state().projects, site: 'https://x', names: {} } });
  assert.equal((await mirror.tasks())[0]?.project, 'Acme — Website');
});
