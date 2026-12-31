// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * How a server that is up learns of another's pull (#235): by one small question on a read, no more than once in five
 * seconds however many read, or at once after it was told of a change; never by a timer.
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { PlanService } from '../../src/application/refresh.ts';
import type { LastingTasks } from '../../src/infrastructure/atlassian/lasting.ts';
import { FolderLine } from '../../src/infrastructure/folderLine.ts';
import { StoppedMoment } from '../access.ts';
import { FakeJira, makeSiteTask } from '../jiraSite.ts';
import { machine, titles } from '../machines.ts';
import { MemoryTaskCopies } from '../memoryTaskCopies.ts';
import { makePlanSources } from '../moneyServices.ts';
import { folder } from '../serving.ts';
import { MemoryPayments } from '../support.ts';

/** A server level with another's pull, its clock, and that other. */
interface Beside {
  readonly copies: MemoryTaskCopies;
  readonly jira: FakeJira;
  readonly moment: StoppedMoment;
  readonly server: LastingTasks;
  readonly other: LastingTasks;
}

/** A server level with what another pulled; the questions it asked for that are forgotten. */
async function besideAnother(): Promise<Beside> {
  const [jira, copies, moment] = [new FakeJira(), new MemoryTaskCopies(), new StoppedMoment()];
  const [server, other] = [machine(jira, copies, { line: new FolderLine(moment) }), machine(jira, copies)];
  await other.pull();
  await server.tasks();
  copies.questions = 0;
  return { ...{ jira, copies }, moment, server, other };
}

/** The other server's pull of a task whose title changed. */
async function pulledBy({ jira, other, copies }: Beside): Promise<void> {
  jira.tasks = [makeSiteTask('ACME-1', { summary: 'Shop window' }, 'b'), makeSiteTask('LUM-1')];
  await other.pull();
  copies.questions = 0;
}

test("another server's pull is read once five seconds passed, by one question for all who read together", async () => {
  const beside = await besideAnother();
  const { server, moment, copies } = beside;
  await pulledBy(beside);
  moment.at += 4;
  const early = [...(await titles(server)), copies.questions];
  moment.at += 1;
  await Promise.all([server.tasks(), server.pulledAt(), server.pullState(), server.standing()]);
  assert.deepEqual(
    [early, await titles(server), copies.questions],
    [['ACME-1 ACME-1', 'LUM-1 LUM-1', 0], ['ACME-1 Shop window', 'LUM-1 LUM-1'], 1],
  );
});

test("another server's pull told of is read at once", async () => {
  const beside = await besideAnother();
  await pulledBy(beside);
  beside.server.doubt();
  assert.deepEqual(
    [await titles(beside.server), await beside.server.standing()],
    [['ACME-1 Shop window', 'LUM-1 LUM-1'], 2],
  );
});

test('the plan a server drew has what another pulled since, drawn once for it', async () => {
  const beside = await besideAnother();
  const plans = new PlanService({ ...makePlanSources(new MemoryPayments()), tasks: beside.server });
  const drawnTitles = async (): Promise<string[]> => (await plans.last()).plan.items.map(({ title }) => title).sort();
  const before = await drawnTitles();
  await pulledBy(beside);
  plans.doubt();
  assert.deepEqual(
    [before, await drawnTitles()],
    [
      ['ACME-1', 'LUM-1'],
      ['LUM-1', 'Shop window'],
    ],
  );
});

test('a server that pulled itself goes by its own pull, and asks nothing for five seconds', async () => {
  const { server, copies, moment } = await besideAnother();
  await server.pull();
  copies.questions = 0;
  moment.at += 4;
  await server.tasks();
  assert.equal(copies.questions, 0);
});

test('a server found level with the last pull writes nothing into its folder', async () => {
  const [copies, root, moment] = [new MemoryTaskCopies(), folder(), new StoppedMoment()];
  const server = machine(new FakeJira(), copies, { root, line: new FolderLine(moment) });
  await server.pull();
  const state = join(root, 'state.json');
  const spaced = `${readFileSync(state, 'utf8')}\n\n`;
  writeFileSync(state, spaced);
  moment.at += 5;
  await server.tasks();
  assert.deepEqual([copies.questions, readFileSync(state, 'utf8') === spaced], [2, true]);
});

test('why the pulls fail and when the last was are known on another server without a task taken again', async () => {
  const beside = await besideAnother();
  const { server, other, jira, copies } = beside;
  jira.refusing = 401;
  await assert.rejects(other.pull());
  server.doubt();
  const failed = await server.pullState();
  [jira.refusing, jira.minute] = [null, '2026-12-03T19:55'];
  await other.pull();
  server.doubt();
  assert.deepEqual(
    [failed?.failure, (await server.pullState())?.failure, await server.pulledAt()],
    ['signIn', null, '2026-12-03T19:55'],
  );
  assert.deepEqual(
    copies.calls.filter((call) => call.startsWith('after')),
    ['after 0'],
  );
});

test('a workspace whose every pull failed says why on a server that never pulled', async () => {
  const [jira, copies] = [new FakeJira(), new MemoryTaskCopies()];
  jira.refusing = 401;
  await assert.rejects(machine(jira, copies).pull());
  const fresh = machine(jira, copies);
  assert.deepEqual(
    [await fresh.tasks(), (await fresh.pullState())?.failure, await fresh.standing()],
    [[], 'signIn', 0],
  );
});

test('that a pull read only a part of the projects is known on a server that never pulled', async () => {
  const [jira, copies, projects] = [new FakeJira(), new MemoryTaskCopies(), ['ACME', 'GONE']];
  copies.readFor = { site: jira.site, projects };
  await machine(jira, copies, { projects }).pull();
  assert.equal((await machine(jira, copies, { projects }).pullState())?.failure, 'part');
});

test('the parts made again go by the word the ones before had, and are read while a pull of theirs goes on', async () => {
  const [jira, copies, root] = [new FakeJira(), new MemoryTaskCopies(), folder()];
  const line = new FolderLine(new StoppedMoment());
  await machine(jira, copies, { root, line }).pull();
  copies.questions = 0;
  const kept = Promise.withResolvers<undefined>();
  jira.answering = kept.promise;
  const pulling = machine(jira, copies, { root, line }).pull();
  const during = await titles(machine(jira, copies, { root, line }));
  kept.resolve(undefined);
  await pulling;
  assert.deepEqual([during, copies.questions], [['ACME-1 ACME-1', 'LUM-1 LUM-1'], 1]);
});
