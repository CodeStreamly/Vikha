// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The export over HTTP (#260): a file to keep for anyone who may see the chart, holding only what the page shows them
 * and no secret, one project of it by its id, and a readable refusal of anything else.
 *
 * @remarks
 * Dana signs in (`test/grantPeople.ts`); Nadia owns the copy, whose tracker's token is `token-1`.
 */
import assert from 'node:assert/strict';
import type { WorkspaceMember } from '@vikha/domain';
import { test } from 'vitest';
import { exportRead } from '../../src/interface/exportFile.ts';
import { makeApp } from '../../src/interface/http.ts';
import { toCopy } from '../authorizing.ts';
import { openCopy, openKeptCopy } from '../copying.ts';
import { makeTwoProjectPlan } from '../exporting.ts';
import { danasPlanClient, fromDana } from '../grantPeople.ts';
import { folder, KeptReports, services } from '../serving.ts';
import { makeSignedInApp } from '../signedIn.ts';
import { makeEmail } from '../factories.ts';
import { makeWorkspaceSecrets } from '../workspaces.ts';

/** The answer to Dana, kept as this member, asking for this export of the plan of two projects. */
async function askedByDana(dana: Partial<WorkspaceMember>, query = ''): Promise<Response> {
  const client = await danasPlanClient(makeTwoProjectPlan(), dana);
  return client.fetch(fromDana(toCopy(`/api/export${query}`)));
}

test('AC1: the workspace comes as an attachment named by its day, a file an import can read', async () => {
  const answer = await askedByDana({ role: 'manager' });
  const file = exportRead(await answer.text());
  assert.deepEqual(
    [answer.status, answer.headers.get('Content-Disposition'), answer.headers.get('Cache-Control')],
    [200, 'attachment; filename="vikha-workspace-2026-12-04.json"', 'no-store'],
  );
  assert.deepEqual(
    [file.madeBy, file.madeAt, file.workspace.name, file.plan.projects.length, file.money?.payments.length],
    ['1.4.0', 'now in Europe/Kyiv', 'Acme', 2, 2],
  );
});

test('AC2: one project comes by its id, under its own name', async () => {
  const answer = await askedByDana({ role: 'manager' }, '?project=site');
  const file = exportRead(await answer.text());
  assert.equal(answer.headers.get('Content-Disposition'), 'attachment; filename="vikha-site-2026-12-04.json"');
  assert.deepEqual([file.project, file.plan.items.map(({ key }) => key)], ['site', ['AC-1']]);
});

test('AC2: a project not seen is not found', async () => {
  const answer = await askedByDana({ access: { projects: ['site'] } }, '?project=app');
  assert.deepEqual(
    [answer.status, await answer.json()],
    [404, { error: 'No project «app» among those that may be seen' }],
  );
});

test('AC2: a query that names no project’s id, or asks for anything else, is refused, never answered with everything', async () => {
  const queries = ['?project=', '?project=-site', '?project=site-', '?projects=site'];
  const answers = await Promise.all(queries.map((query) => askedByDana({ role: 'manager' }, query)));
  assert.deepEqual(
    answers.map(({ status }) => status),
    [400, 400, 400, 400],
  );
  assert.deepEqual(await answers[0]?.json(), { error: "✖ a project's id" });
});

test('AC3: a member gets no money, and one off the people area no email of anybody', async () => {
  const [member, off] = [
    await (await askedByDana({ role: 'member' })).text(),
    await (await askedByDana({ role: 'manager', access: { areas: { people: 'none' } } })).text(),
  ];
  assert.deepEqual([exportRead(member).money, member.includes(makeEmail())], [null, true]);
  assert.deepEqual([off.includes('@'), exportRead(off).plan.people.length], [false, 3]);
});

test('AC3: one who may not see the chart, or who left, exports nothing', async () => {
  const [off, left] = [
    await askedByDana({ access: { areas: { chart: 'none' } } }),
    await askedByDana({ role: 'manager', state: 'left' }),
  ];
  assert.deepEqual(
    [
      [off.status, await off.json()],
      [left.status, await left.json()],
    ],
    [
      [403, { error: 'You may not view the chart of this workspace' }],
      [403, { error: 'You are not in this workspace' }],
    ],
  );
});

test('AC3: the owner’s own file holds no token, no secret address and no account the workspace signs in with', async () => {
  const secrets = makeWorkspaceSecrets({ trackerToken: 'token-1', timeOffAddress: 'https://cal.example/private-1' });
  const { copy } = await openKeptCopy({ secrets });
  const { app } = await makeSignedInApp(makeEmail(), undefined, { swapped: { workspace: copy } });
  const text = await (await app.fetch(fromDana(toCopy('/api/export')))).text();
  const kept = ['token-1', 'private-1', 'time-off@', makeEmail('pm'), 'access-1'];
  const held = kept.filter((one) => text.includes(one));
  assert.deepEqual([held, exportRead(text).settings?.tracker.site], [[], 'https://acme.example']);
});

test('a copy that holds no workspace has nothing to export', async () => {
  const root = folder();
  const { copy } = await openCopy();
  const served = { ...(await services(root, new KeptReports())), workspace: copy };
  const answer = await makeApp(served, { static: root, hosts: new Set() }).fetch(toCopy('/api/export'));
  assert.deepEqual([answer.status, await answer.json()], [422, { error: 'This copy holds no workspace' }]);
});

test('a plan the file cannot hold is an error of the server, reported, never a refusal of the request', async () => {
  const plan = makeTwoProjectPlan({
    worklogs: [{ person: 'dev-1', date: '2026-12-01', hours: Number.NaN, key: 'AC-1' }],
  });
  const client = await danasPlanClient(plan, { role: 'manager' });
  assert.equal((await client.fetch(fromDana(toCopy('/api/export')))).status, 500);
});
