// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a call brings from the database does not grow with what the workspace keeps: every route and every tool is
 * called in a workspace of some records, then in one of twice as many, and brings as many bytes in both.
 *
 * @remarks
 * A hosted database is paid for, or limited, by the bytes it sends, and a count of queries does not see a table read
 * whole in one of them. The calls are those of the cross-workspace test, whose lists hold every route and tool there is,
 * so a new one is weighed as soon as it is called there. A server reads the records once, as it starts, before this
 * weighs anything.
 */
import assert from 'node:assert/strict';
import { test, vi } from 'vitest';
import { bytesCounted } from './bytesRead.ts';
import { AcmeBrowser, seedAcme } from './acmeCopy.ts';
import { leaveForGood, readEverything } from './acmeCalls.ts';
import { everyCall, withCopy } from './crossing.ts';
import { pgDump } from '../pgDumping.ts';
import { FEW, MANY_TABLES, manyOthers, manyTasks } from './manyRecords.ts';
import { plantQuillbrook } from './quillbrook.ts';
import { WORKSPACE_TABLES } from './workspaceTables.ts';

vi.mock('../../src/infrastructure/http.ts', async (original) => (await import('./offline.ts')).offline(original));
vi.stubEnv('PATH', `${pgDump().folder}:/usr/bin:/bin`);

/** How many bytes the database sends while a call runs. */
const bytesOf = bytesCounted();

/** How long both runs may take. */
const RUN = 120_000;

/** How many of each record the workspace keeps in the first run. */
const SOME = 200;

/** What a call may bring more with that many more of each: less than 200 of the smallest record weigh. */
const LITTLE = 8_000;

/** A browser that weighs what the database sent for each call, by the call's label. */
class WeighingBrowser extends AcmeBrowser {
  readonly weights = new Map<string, number>();

  /** Send the request and weigh it. */
  override async send(route: string, request: Request, label = route): Promise<string> {
    const { body, bytes } = await this.#weighed(() => super.send(route, request, label));
    this.weights.set(label, (this.weights.get(label) ?? 0) + bytes);
    return body;
  }

  /** What the call gave, and what the database sent for it. */
  async #weighed(call: () => Promise<string>): Promise<{ body: string; bytes: number }> {
    let body = '';
    const bytes = await bytesOf(async () => {
      body = await call();
    });
    return { body, bytes };
  }
}

/** Every call made in a workspace that keeps so many of each record, by a server that has read them once. */
function weighed(many: number): Promise<WeighingBrowser> {
  return withCopy(async (db, copy) => {
    const acme = copy.services.workspace.held()?.id ?? '';
    await seedAcme(db, acme);
    await manyTasks(db, acme, many);
    const quillbrook = await plantQuillbrook(db);
    await manyOthers(db, acme, many);
    await readEverything(new AcmeBrowser(copy.app));
    const browser = new WeighingBrowser(copy.app);
    await everyCall(browser, copy, quillbrook);
    await leaveForGood(browser);
    return browser;
  });
}

/** The status of each answer, by its label. */
function statuses(browser: AcmeBrowser): Record<string, number> {
  return Object.fromEntries(browser.answers.map(({ label, status }) => [label, status]));
}

test(
  'no route and no tool brings more from the database when the workspace keeps twice as many records',
  async () => {
    const [some, twice] = [await weighed(SOME), await weighed(2 * SOME)];
    const grown = [...twice.weights].map(([label, bytes]) => [label, bytes - (some.weights.get(label) ?? 0)] as const);
    assert.deepEqual(statuses(twice), statuses(some));
    assert.deepEqual(Object.fromEntries(grown.filter(([, more]) => more >= LITTLE)), {});
  },
  RUN,
);

test('every table of a workspace is one filled with many records here, or one that is said to hold few', () => {
  assert.deepEqual([...MANY_TABLES, ...Object.keys(FEW)].sort(), [...WORKSPACE_TABLES]);
});
