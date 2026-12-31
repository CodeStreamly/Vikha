// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a project is on a Jira site (#410, #437), over a fake network: as a person said it for every Jira project, else
 * told for each once, by the field its tasks carry or by itself, the same between pulls and through a rename.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import { NoCredentials } from '../../src/infrastructure/atlassian/cachedItems.ts';
import { USUAL_SHAPE, type TrackerShape } from '../../src/infrastructure/atlassian/shape.ts';
import {
  BY_FIELD,
  EACH,
  FakeJira,
  FROM_BEFORE,
  IN_SHOP,
  makeProjectField,
  makeSiteTask,
  named,
  OWN,
  pulled,
  SHOP,
  siteWith,
} from '../jiraSite.ts';
import { folder } from '../serving.ts';

/** Both told by the field, as a person said: the task that carries no option is of no project. */
const BY_OPTION = [IN_SHOP, ['LUM-1', null, undefined]];

/** The projects both tasks of the site name once pulled, on a site of this shape. */
async function toldOn(jira: FakeJira, shape: TrackerShape = USUAL_SHAPE): Promise<unknown[]> {
  return pulled(jira.mirror(folder(), ['ACME', 'LUM'], shape));
}

test('#410 AC1: with no field that tells projects, each Jira project is a project in Vikha, by its id', async () => {
  assert.deepEqual(await toldOn(new FakeJira()), OWN);
});

test('a project renamed in Jira is the same project by its name now, its tasks not read again', async () => {
  const [jira, cache] = [new FakeJira(), folder()];
  await jira.mirror(cache, ['ACME', 'LUM']).pull();
  jira.projects = jira.projects.map((one) => ({ ...one, name: `${one.name} 2` }));
  const [mirror, since] = [jira.mirror(cache, ['ACME', 'LUM']), jira.asked.length];
  await mirror.pull();
  assert.deepEqual(
    [named(await mirror.tasks()), jira.fetched(since)],
    [OWN.map(([key, name, origin]) => [key, `${name} 2`, origin]), []],
  );
});

test('the usual field, listed as a single choice named Project in any case, tells the Jira projects whose tasks carry it', async () => {
  assert.deepEqual(await toldOn(siteWith(makeProjectField({ name: ' PROJECT ' }))), EACH);
});

test.each([
  ['not a single choice', { schema: { type: 'string' } }],
  ['called otherwise', { name: 'Budget' }],
  ['listed under another id', { id: 'customfield_1' }],
  ['listed without its kind', { schema: undefined }],
])('a usual field %s tells nothing: each Jira project is a project', async (_said, over) => {
  assert.deepEqual(await toldOn(siteWith(makeProjectField(over))), OWN);
});

test('a field no task carries tells nothing, the usual one or the one the workspace names', async () => {
  const jira = new FakeJira();
  jira.fields = [makeProjectField()];
  assert.deepEqual([await toldOn(jira), await toldOn(jira, BY_FIELD)], [OWN, OWN]);
});

test('#437: the way a workspace keeps is used at every reading, whatever the site lists', async () => {
  const jira = siteWith(makeProjectField());
  const other = siteWith(makeProjectField({ name: 'Budget' }));
  assert.deepEqual(
    [await toldOn(jira, { ...USUAL_SHAPE, way: { by: 'own' } }), await toldOn(other, BY_FIELD)],
    [OWN, BY_OPTION],
  );
});

test('#437: between pulls, after a restart and without an account the projects are told the way they were read', async () => {
  const [jira, cache] = [siteWith(makeProjectField({ name: 'Budget' })), folder()];
  await jira.mirror(cache, ['ACME', 'LUM']).pull();
  const restarted = named(await jira.mirror(cache, ['ACME', 'LUM']).tasks());
  assert.deepEqual([restarted, named(await new NoCredentials(new JiraCache(cache)).tasks())], [OWN, OWN]);
});

test('a workspace of before goes on by its field, its tasks read whole once and never again', async () => {
  const [jira, cache] = [siteWith(makeProjectField({ name: 'Budget' })), folder()];
  jira.tasks = [makeSiteTask('ACME-1', SHOP), makeSiteTask('ACME-2')];
  const mirror = jira.mirror(cache, ['ACME'], FROM_BEFORE);
  await mirror.pull();
  const kept = new JiraCache(cache);
  const { fields = '', projects } = kept.state();
  const before = { site: 'https://acme.example', names: projects?.names ?? {} };
  kept.writeState({ ...kept.state(), fields: fields.replace(',project,', ','), projects: before });
  const untouched = named(await mirror.tasks());
  const first = jira.asked.length;
  await mirror.pull();
  const second = jira.asked.length;
  await mirror.pull();
  const shop = [IN_SHOP, ['ACME-2', null, undefined]];
  assert.deepEqual(
    [untouched, named(await mirror.tasks()), jira.fetched(first).length, jira.fetched(second).length],
    [shop, shop, 2, 0],
  );
});

test.each([
  ['a person named', BY_FIELD],
  ['Vikha told a project by, named by a person since', USUAL_SHAPE],
])('a field %s tells all while the only Jira project whose tasks carry it is not visible', async (_said, shape) => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  await jira.mirror(cache, ['ACME', 'LUM'], shape).pull();
  jira.projects = jira.projects.slice(1);
  assert.deepEqual(await pulled(jira.mirror(cache, ['ACME', 'LUM'], BY_FIELD)), BY_OPTION);
});

test('a field a person named tells nothing once no task carries it, every project found', async () => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  const mirror = jira.mirror(cache, ['ACME', 'LUM'], BY_FIELD);
  const before = await pulled(mirror);
  jira.tasks = [makeSiteTask('ACME-1', {}, 'b'), makeSiteTask('LUM-1')];
  assert.deepEqual([before, await pulled(mirror)], [BY_OPTION, OWN]);
});

test('a field a person took back leaves each Jira project as Vikha told it before', async () => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  await jira.mirror(cache, ['ACME', 'LUM']).pull();
  await jira.mirror(cache, ['ACME', 'LUM'], { ...USUAL_SHAPE, way: { by: 'own' } }).pull();
  jira.tasks = [makeSiteTask('ACME-1', SHOP), makeSiteTask('LUM-1', SHOP, 'b')];
  assert.deepEqual(await pulled(jira.mirror(cache, ['ACME', 'LUM'])), EACH);
});

test('the site is asked for its own fields only where it lists them, and for the kept one without asking', async () => {
  const asked = async (jira: FakeJira, shape: TrackerShape): Promise<unknown[]> => {
    await toldOn(jira, shape);
    const urls = jira.asked.map(({ url }) => new URL(url));
    const fields = urls.map(({ searchParams }) => searchParams.get('fields')).find((one) => one !== null) ?? '';
    const isListed = urls.some(({ pathname }) => pathname.endsWith('/field'));
    return [isListed, fields.split(',').filter((one) => one === 'project' || one.startsWith('custom'))];
  };
  const start = { id: 'customfield_10015', name: 'Start date', schema: { type: 'date' } };
  const [listing, bare] = [siteWith(makeProjectField()), new FakeJira()];
  listing.fields = [...listing.fields, start];
  assert.deepEqual(
    [await asked(listing, USUAL_SHAPE), await asked(bare, USUAL_SHAPE), await asked(new FakeJira(), BY_FIELD)],
    [
      [true, ['project', 'customfield_10044', 'customfield_10015']],
      [true, ['project']],
      [false, ['project', 'customfield_10044', 'customfield_10015']],
    ],
  );
});

test('while a project is not visible, a field named since then tells nothing until a task carries it', async () => {
  const [jira, cache] = [siteWith(makeProjectField()), folder()];
  await jira.mirror(cache, ['ACME', 'LUM']).pull();
  jira.projects = jira.projects.slice(1);
  assert.deepEqual(
    await pulled(jira.mirror(cache, ['ACME', 'LUM'], { ...USUAL_SHAPE, way: { by: 'field', field: 'customfield_1' } })),
    OWN,
  );
});

test('a project no longer visible keeps the name it had at the last pull', async () => {
  const [jira, cache] = [new FakeJira(), folder()];
  const mirror = jira.mirror(cache, ['ACME', 'LUM']);
  await mirror.pull();
  jira.projects = jira.projects.map((one) => ({ ...one, name: `${one.name} 2` }));
  await mirror.pull();
  jira.projects = jira.projects.slice(1);
  await mirror.pull();
  assert.deepEqual(
    (await mirror.tasks()).map(({ project }) => project),
    ['Acme Website 2', 'Lumen App 2'],
  );
});
