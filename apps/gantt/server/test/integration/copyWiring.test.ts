// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The wired server follows its workspace: the plan, money and procurements it serves are the parts of the workspace
 * held now, a delete is logged, and a demo made after it, the invented studio put in through the use cases, is served
 * at once, on a throwaway database.
 */
import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import { JiraCache } from '../../src/infrastructure/atlassian/cache.ts';
import { isAddedHere } from '../../src/domain/addingPayment.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { STUDIO } from '../../src/infrastructure/demo/content.ts';
import { WorkspaceFolders } from '../../src/infrastructure/workspaceFolders.ts';
import { LOG } from '../../src/interface/log.ts';
import { tasksRoot } from '../../src/environment.ts';
import { wire } from '../../src/wiring.ts';
import { makeNewcomer } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeKnown } from '../projects.ts';
import { folder, KeptReports } from '../serving.ts';
import { makeSignedIn } from '../signingIn.ts';
import { join } from 'node:path';
import { FIXTURES, rawItems } from '../support.ts';
import { withDatabase } from './databases.ts';

vi.mock('../../src/infrastructure/http.ts', async (original) => (await import('./offline.ts')).offline(original));

/** The server wired over this database, its first workspace from the fixtures' team file; `more` its other settings. */
function wiredOver(url: string, more: Record<string, string> = {}): ReturnType<typeof wire> {
  const root = folder();
  return wire(
    { TEAM_FILE: `${FIXTURES}config.toml`, CACHE_DIR: root, STATIC_DIR: root, DATABASE_URL: url, ...more },
    new KeptReports(),
  );
}

test('a deleted workspace is logged and its parts let go; the demo made next is what the services serve', async () => {
  await withDatabase(async (url) => {
    const { services, db } = await wiredOver(url);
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

test("the copy's first workspace runs on what the environment sets: its project, its priorities page, its team file", async () => {
  await withDatabase(async (url) => {
    const root = folder();
    const files = { TEAM_FILE: `${FIXTURES}config.toml`, CACHE_DIR: root, STATIC_DIR: root };
    const env = { ...files, JIRA_PROJECT: 'AC', PRIORITIES_PAGE_ID: '42', DATABASE_URL: url };
    const { services, db } = await wire(env, new KeptReports());
    const { fixed } = services.workspace.parts();
    await db.destroy();
    assert.deepEqual(fixed, { project: 'AC', prioritiesPage: '42', timezone: 'Europe/Kyiv' });
  });
}, 120_000);

test('AC7: a copy serves its sign-up as its environment says it, and one that says it wrong does not start', async () => {
  await withDatabase(async (url) => {
    const env = { VIKHA_SIGN_UP: 'open', VIKHA_COPY_OWNER: makeEmail('dana') };
    const { services, served, db } = await wiredOver(url, env);
    await db.destroy();
    const told = [services, served.first()].map(({ isSignUpOpen, namedOwner }) => [isSignUpOpen, namedOwner]);
    assert.deepEqual(told, [
      [true, makeEmail('dana')],
      [true, makeEmail('dana')],
    ]);
    await assert.rejects(wiredOver(url, { VIKHA_SIGN_UP: 'anyone' }), {
      message: 'VIKHA_SIGN_UP is open or invited, not anyone',
    });
  });
}, 120_000);

/** The fixtures' tasks in the task copy in this folder, as a tracker that gives their project the id 10001 left them. */
function cacheNamed(folderOf: string): void {
  const cache = new JiraCache(folderOf);
  const option = { customfield_10044: { id: '10001', value: 'Acme — Website' } };
  for (const raw of rawItems()) cache.save({ ...raw, fields: { ...raw.fields, ...option } });
  cache.writeState({ asOf: '2026-12-03T19:40', projects: { site: 'https://acme.example', names: {} } });
}

test('a workspace keeps the projects its tracker names once its plan is read; a copy with none shows nothing of a folder', async () => {
  await withDatabase(async (url) => {
    const root = folder();
    const places = { CACHE_DIR: root, STATIC_DIR: root, DATABASE_URL: url };
    const env = { ...places, TEAM_FILE: `${FIXTURES}config.toml`, ATLASSIAN_SITE: 'https://acme.example' };
    cacheNamed(tasksRoot(env));
    const { services, db } = await wire(env, new KeptReports());
    const held = services.workspace.held();
    const names = async (): Promise<string[]> => (await services.plan.last()).plan.projects.map(({ name }) => name);
    const shown = await names();
    const kept = await new DbProjects(db, scopeFor(held?.id ?? null)).all();
    await services.workspace.remove({ by: 'copy key', name: held?.name ?? '' });
    cacheNamed(new WorkspaceFolders(tasksRoot(env)).tasksOf(null));
    const empty = await names();
    await db.destroy();
    const sources = [{ id: 'https://acme.example 10001', name: 'Acme — Website' }];
    assert.deepEqual([shown, kept, empty], [['Acme — Website'], [makeKnown({ sources })], []]);
  });
}, 120_000);

/** Procurements as compared: by their first day, then their title. */
function byDayThenTitle(a: readonly unknown[], b: readonly unknown[]): number {
  return `${String(a[1])} ${String(a[0])}`.localeCompare(`${String(b[1])} ${String(b[0])}`);
}

/** What a demo made over a fresh copy on this database holds: its days, payments, money received, procurements, members. */
async function demoMadeOver(url: string): Promise<{ readonly made: string; readonly filled: unknown[] }> {
  const root = folder();
  const env = { TEAM_FILE: join(root, 'none.toml'), CACHE_DIR: root, STATIC_DIR: root, DATABASE_URL: url };
  const { services, db } = await wire(env, new KeptReports());
  await services.workspace.welcome(makeNewcomer());
  const settings = services.workspace.held()?.settings;
  const { plan } = await services.plan.last();
  const filled = [
    [settings?.caughtUpTo, plan.items.some((item) => item.key === 'DEMO-101')],
    (plan.payments ?? []).flatMap(({ id }) => (isAddedHere(id) ? [] : [id])).toSorted(),
    (plan.payments ?? []).flatMap(({ id, title }) => (isAddedHere(id) ? [title] : [])).toSorted(),
    (plan.payments ?? []).flatMap((payment) => payment.received).length,
    (plan.costs ?? [])
      .map((cost) => [cost.title, cost.from, cost.log.map((entry) => entry.action)])
      .toSorted(byDayThenTitle),
    (await services.team.members()).map((member) => [member.email, member.role]),
  ];
  await db.destroy();
  return { made: settings?.madeOn ?? '', filled };
}

test('the demo an empty copy makes is the invented studio up to its day, put in through the use cases', async () => {
  await withDatabase(async (url) => {
    const { made, filled } = await demoMadeOver(url);
    const studio = STUDIO.events({ after: null, upTo: made });
    assert.deepEqual(filled, [
      [made, true],
      studio.payments.payments.map((payment) => payment.id).toSorted(),
      ['Changes asked for during the work', 'Support after the launch'],
      studio.receipts.length,
      studio.costs.map((cost) => [cost.title, cost.from, ['cost.add']]).toSorted(byDayThenTitle),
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

test('#379, #386: a second name’s workspace is made beside the first, which stays the copy’s and the first name’s', async () => {
  await withDatabase(async (url) => {
    const { services, served, db } = await wiredOver(url);
    const [ola, dana] = [await services.entry.enter('Ola'), await services.entry.enter('Dana')];
    await served.switcher.add(makeSignedIn(dana), { name: 'Lumen Works', address: null, start: 'empty' });
    const rows = await db.selectFrom('workspaces').select('settings').orderBy('created_at').execute();
    const first = services.workspace.held()?.settings.owner;
    await db.destroy();
    assert.deepEqual(
      [
        first,
        rows.map(({ settings }) => [ola.email, dana.email].filter((email) => JSON.stringify(settings).includes(email))),
      ],
      [ola.email, [[ola.email], [dana.email]]],
    );
  });
}, 120_000);
