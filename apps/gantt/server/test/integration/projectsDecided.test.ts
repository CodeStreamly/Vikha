// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What tells a project where nobody said it (#410), over a fake network: decided for each Jira project by itself the
 * first time its tasks are read, by the field they carry or by the Jira project, and kept whatever they carry later.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { recognized } from '../../src/domain/projects.ts';
import { projectsSeen } from '../../src/domain/sourcedProjects.ts';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import type { JiraMirror } from '../../src/infrastructure/atlassian/mirror.ts';
import { USUAL_SHAPE } from '../../src/infrastructure/atlassian/shape.ts';
import {
  acmeTasks,
  EACH,
  FROM_BEFORE,
  IN_SHOP,
  leaveFromBefore,
  makeProjectField,
  makeSiteTask,
  named,
  OWN,
  pulled,
  SHOP,
  siteWith,
} from '../jiraSite.ts';
import { folder } from '../serving.ts';

/** The project each task names after one more pull. */
async function projectsOf(mirror: JiraMirror): Promise<unknown[]> {
  await mirror.pull();
  return (await mirror.tasks()).map(({ project }) => project);
}

test('a Jira project added to a workspace of before, its tasks without the field, is a project by itself', async () => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  await jira.mirror(cache, ['ACME'], FROM_BEFORE).pull();
  assert.deepEqual(await pulled(jira.mirror(cache, ['ACME', 'LUM'], FROM_BEFORE)), EACH);
});

test('what a release before left names its field, though the settings say nothing and the site calls it otherwise', async () => {
  const [jira, cache] = [siteWith(makeProjectField({ name: 'Budget' })), folder()];
  new JiraCache(cache).writeState({ projects: { site: 'https://acme.example', names: { 7: 'Acme Shop' } } });
  assert.deepEqual(await pulled(jira.mirror(cache, ['ACME', 'LUM'])), EACH);
});

test('a field that tells a project tells one added after the site called it otherwise', async () => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  await jira.mirror(cache, ['ACME']).pull();
  jira.fields = [makeProjectField({ name: 'Budget' })];
  jira.tasks = [makeSiteTask('ACME-1', SHOP), makeSiteTask('LUM-1', SHOP)];
  assert.deepEqual(await pulled(jira.mirror(cache, ['ACME', 'LUM'])), [IN_SHOP, ['LUM-1', ...IN_SHOP.slice(1)]]);
});

test('a Jira project told by itself stays so once a task of it carries the field, and so does one told by the field', async () => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  const mirror = jira.mirror(cache, ['ACME', 'LUM']);
  await mirror.pull();
  jira.tasks = [makeSiteTask('ACME-1', {}, 'b'), makeSiteTask('ACME-2', SHOP), makeSiteTask('LUM-1', SHOP, 'b')];
  await mirror.pull();
  jira.tasks = [makeSiteTask('ACME-1', {}, 'b'), makeSiteTask('ACME-3'), makeSiteTask('LUM-1', SHOP, 'b')];
  const both = named(await mirror.tasks());
  const none = [null, undefined];
  assert.deepEqual(
    [both, await pulled(mirror)],
    [
      [['ACME-1', ...none], ['ACME-2', ...IN_SHOP.slice(1)], OWN[1]],
      [['ACME-1', ...none], ['ACME-3', ...none], OWN[1]],
    ],
  );
});

test('a Jira project with no task yet is told apart when its first tasks are read', async () => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  jira.tasks = [makeSiteTask('ACME-1', SHOP)];
  const mirror = jira.mirror(cache, ['ACME', 'LUM']);
  await mirror.pull();
  const ways = new JiraCache(cache).state().projects?.ways;
  jira.tasks = [makeSiteTask('ACME-1', SHOP), makeSiteTask('LUM-1', SHOP)];
  assert.deepEqual(
    [ways, await pulled(mirror)],
    [{ 10001: { by: 'field', field: 'customfield_10044' } }, [IN_SHOP, ['LUM-1', ...IN_SHOP.slice(1)]]],
  );
});

test('while the field is hidden from the account the projects it told stay, and are read by it after', async () => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  const mirror = jira.mirror(cache, ['ACME', 'LUM']);
  await mirror.pull();
  jira.fields = [];
  jira.hidden = 'customfield_10044';
  const hidden = await pulled(mirror);
  jira.hidden = null;
  jira.fields = [makeProjectField()];
  assert.deepEqual([hidden, await pulled(mirror)], [EACH, EACH]);
});

test('a Jira project not found for a pull, or out of the choice for a while, comes back told as it was', async () => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  const both = jira.projects;
  const mirror = jira.mirror(cache, ['ACME', 'LUM']);
  await mirror.pull();
  jira.projects = both.slice(1);
  const absent = await pulled(mirror);
  await jira.mirror(cache, ['LUM']).pull();
  jira.projects = both;
  jira.tasks = [makeSiteTask('ACME-1', SHOP), makeSiteTask('LUM-1', SHOP, 'b')];
  assert.deepEqual([absent, await pulled(mirror)], [EACH, EACH]);
});

test('what was told on another site counts for nothing, nor do the tasks read there', async () => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  const mirror = jira.mirror(cache, ['ACME', 'LUM']);
  await mirror.pull();
  const kept = new JiraCache(cache);
  const { projects } = kept.state();
  const elsewhere = { site: 'https://lumen.example', names: { 7: 'Shop' }, ways: { 10001: { by: 'own' as const } } };
  assert.equal(projects?.site, 'https://acme.example');
  kept.writeState({ ...kept.state(), projects: elsewhere });
  jira.projects = jira.projects.slice(0, 1);
  const since = jira.asked.length;
  await mirror.pull();
  const { names, ways } = kept.state().projects ?? {};
  assert.deepEqual(
    [named(await mirror.tasks()), jira.fetched(since), names, ways],
    [[IN_SHOP], ['ACME-1'], { 7: 'Acme Shop' }, { 10001: { by: 'field', field: 'customfield_10044' } }],
  );
});

test('an option and a Jira project of one number keep their own names', async () => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  jira.tasks = [
    makeSiteTask('ACME-1', { customfield_10044: { id: '10002', value: 'Acme Shop' } }),
    makeSiteTask('LUM-1'),
  ];
  const mirror = jira.mirror(cache, ['ACME', 'LUM']);
  await mirror.pull();
  const shop = { id: 'https://acme.example 10002', readAs: 'Acme Shop' };
  assert.deepEqual(named(await mirror.tasks()), [['ACME-1', 'Acme Shop', shop], OWN[1]]);
});

test('an option and a Jira project of one name are one project in Vikha, known by both', async () => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  jira.tasks = [makeSiteTask('ACME-1', { customfield_10044: { id: '7', value: 'Lumen App' } }), makeSiteTask('LUM-1')];
  const mirror = jira.mirror(cache, ['ACME', 'LUM']);
  await mirror.pull();
  const known = recognized([], projectsSeen(await mirror.tasks()), '2026-12-10');
  assert.deepEqual(
    known.map(({ name, sources }) => [name, sources.map(({ id }) => id)]),
    [['Lumen App', ['https://acme.example 7', 'https://acme.example project 10002']]],
  );
});

test('while the field is hidden its projects keep the names they had last, not those their tasks were read with', async () => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  const mirror = jira.mirror(cache, ['ACME']);
  await mirror.pull();
  jira.tasks = [makeSiteTask('ACME-1', { customfield_10044: { id: '7', value: 'Acme Store' } })];
  await mirror.pull();
  jira.hidden = 'customfield_10044';
  const shop = { id: 'https://acme.example 7', readAs: 'Acme Shop' };
  assert.deepEqual(await pulled(mirror), [['ACME-1', 'Acme Store', shop]]);
});

test('a state that names no site is of this one: its tasks are not read again, nor lost with a project not found', async () => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  const mirror = jira.mirror(cache, ['ACME', 'LUM'], FROM_BEFORE);
  await mirror.pull();
  const kept = new JiraCache(cache);
  kept.writeState({ ...kept.state(), projects: undefined });
  jira.projects = jira.projects.slice(0, 1);
  const since = jira.asked.length;
  const keys = (await pulled(mirror)).length;
  assert.deepEqual([keys, jira.fetched(since)], [2, []]);
});

test('a project told by one field stays so where the settings of before name another', async () => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  await jira.mirror(cache, ['ACME', 'LUM'], FROM_BEFORE).pull();
  const other = { ...FROM_BEFORE, way: { by: 'carried', field: 'customfield_10099' } } as const;
  assert.deepEqual(await pulled(jira.mirror(cache, ['ACME', 'LUM'], other)), EACH);
});

test('one stray value of the field tells nothing of its Jira project, before and after it is cleared', async () => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  jira.tasks = acmeTasks(3, 1);
  const mirror = jira.mirror(cache, ['ACME']);
  const before = await projectsOf(mirror);
  jira.tasks = [makeSiteTask('ACME-1', {}, 'b'), ...acmeTasks(3, 0).slice(1)];
  const all = ['Acme Website', 'Acme Website', 'Acme Website'];
  assert.deepEqual([before, await projectsOf(mirror)], [all, all]);
});

test.each([
  [4, 2, ['Acme Website', 'Acme Website', 'Acme Website', 'Acme Website']],
  [3, 2, ['Acme Shop', 'Acme Shop', null]],
])('of %d tasks of a new Jira project %d carry the field: its projects are %j', async (count, carrying, projects) => {
  const jira = siteWith(makeProjectField());
  jira.tasks = acmeTasks(count, carrying);
  assert.deepEqual(await projectsOf(jira.mirror(folder(), ['ACME'])), projects);
});

test.each([
  ['with the state it left', ['ACME-1', 'ACME-2', 'ACME-3'], USUAL_SHAPE],
  ['with no state, by what its settings say', null, FROM_BEFORE],
])('what the release before read, %s, is told by the field one task carries', async (_said, keys, shape) => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  if (keys !== null) leaveFromBefore(cache, keys);
  jira.tasks = acmeTasks(3, 1);
  assert.deepEqual(await projectsOf(jira.mirror(cache, ['ACME'], shape)), ['Acme Shop', null, null]);
});

test.each([
  ['a Jira project the release before did not read', ['LUM-1'], 'https://acme.example'],
  ['what it read on another site', ['ACME-1'], 'https://lumen.example'],
])('%s takes more than one task to be told by the field', async (_said, keys, site) => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  leaveFromBefore(cache, keys, site);
  jira.tasks = acmeTasks(3, 1);
  const all = ['Acme Website', 'Acme Website', 'Acme Website'];
  assert.deepEqual(await projectsOf(jira.mirror(cache, ['ACME'], FROM_BEFORE)), all);
});

test('a Jira project read the way a person said, which they took back, takes more than one task to be told by the field', async () => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  jira.tasks = acmeTasks(3, 1);
  await jira.mirror(cache, ['ACME'], { ...USUAL_SHAPE, way: { by: 'own' } }).pull();
  const all = ['Acme Website', 'Acme Website', 'Acme Website'];
  assert.deepEqual(await projectsOf(jira.mirror(cache, ['ACME'])), all);
});
