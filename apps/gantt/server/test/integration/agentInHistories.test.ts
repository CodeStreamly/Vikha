// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Which agent made a change, in the history of a payment, a procurement, a project, time off and a person's card, on a
 * real PostgreSQL (#815): read back as it was kept, told of the lines from before by their words, and never empty.
 */
import assert from 'node:assert/strict';
import { sql, type Kysely } from 'kysely';
import { test } from 'vitest';
import { changedCard } from '../../src/domain/keepingCards.ts';
import { DbCosts } from '../../src/infrastructure/database/costs.ts';
import { DbPayments } from '../../src/infrastructure/database/payments.ts';
import { DbCards } from '../../src/infrastructure/database/personCards.ts';
import { DbProjects } from '../../src/infrastructure/database/projects.ts';
import type { Database } from '../../src/infrastructure/database/schema.ts';
import { DbTimeOff } from '../../src/infrastructure/database/timeOff.ts';
import { makeCardChange, makeCardChanging, makeCardSent } from '../cards.ts';
import { makeLogEntry, makeReceipt, makeStoredTool } from '../factories.ts';
import { makeHarbor, makeMade } from '../ownProjects.ts';
import { importedDoc } from '../support.ts';
import { makeKeptTimeOff, makeTimeOffChange } from '../timeOff.ts';
import { COPY_WORKSPACE, rollBackThrough, withWorkspace } from './databases.ts';
import { assertNoWayBack, makeAgain } from './goingBack.ts';

/** The migration that adds it. */
const AGENT = '20261227200821_agent_in_histories.sql';

/** When every change here is made. */
const AT = '2026-12-03T14:05';

/** The words of a line and, when one did it, the agent. */
interface Said {
  readonly summary: string;
  readonly agent?: string;
}

/** A line of an agent's as it is kept now. */
const BY_AGENT: Said = { summary: 'done', agent: 'Agent' };

/** Make a change that says so in each of the five histories. */
async function recorded(db: Kysely<Database>, said: Said): Promise<void> {
  const agreed = { ...said, comment: 'agreed' };
  const payments = new DbPayments(db, COPY_WORKSPACE);
  await payments.load(importedDoc(), '2026-12-01T10:00');
  await payments.keepReceipts({ id: 'PL-1', seen: 0 }, [makeReceipt()], makeLogEntry('receipt.add', agreed));
  await new DbCosts(db, COPY_WORKSPACE).keep(makeStoredTool(), makeLogEntry('cost.add', agreed), 0);
  await new DbProjects(db, COPY_WORKSPACE).add(
    () => ({ project: makeHarbor(), step: { ...makeMade(), ...said } }),
    null,
  );
  const step = { ...makeTimeOffChange('timeOff.ask', said), at: AT };
  await new DbTimeOff(db, COPY_WORKSPACE).add({ off: makeKeptTimeOff(), step });
  await new DbCards(db, COPY_WORKSPACE).change({ id: 'dev-1', seen: 0 }, (held) =>
    changedCard(held, makeCardSent(), makeCardChanging({ change: makeCardChange(said) })),
  );
}

/** What the last line of each of the five histories says, and the agent it names. */
async function told(db: Kysely<Database>): Promise<unknown[]> {
  const [payment, [cost], harbor, [off], [card]] = await Promise.all([
    new DbPayments(db, COPY_WORKSPACE).get('PL-1'),
    new DbCosts(db, COPY_WORKSPACE).all(),
    new DbProjects(db, COPY_WORKSPACE).all().then((all) => all.find(({ id }) => id === 'harbor')),
    new DbTimeOff(db, COPY_WORKSPACE).all(),
    new DbCards(db, COPY_WORKSPACE).all(),
  ]);
  const lines = [payment?.log, cost?.log, harbor?.log, off?.log, card?.log].map((log) => log?.at(-1));
  return lines.map((line) => [line?.summary, line?.agent]);
}

/** The same said by each of the five. */
function each(summary: string, agent: string | undefined): unknown[] {
  return Array.from({ length: 5 }, () => [summary, agent]);
}

test('AC1: an agent’s change names it in every history, and the database keeps no agent of no name', async () => {
  await withWorkspace(async (db) => {
    await recorded(db, BY_AGENT);
    assert.deepEqual(await told(db), each('done', 'Agent'));
    const unnamed = ['payment', 'cost', 'project', 'time_off', 'person_card'].map((of) =>
      sql`update ${sql.table(`${of}_log`)} set agent = ''`.execute(db).then(() => 'kept', String),
    );
    const refused = await Promise.all(unnamed);
    assert.deepEqual(
      refused.map((why) => why.includes('_log_agent_check')),
      [true, true, true, true, true],
    );
  });
}, 120_000);

test.each([
  ['Agent on behalf of Dana: done', 'Agent'],
  ['Agent: done', 'Agent'],
  ['Agent called: done', undefined],
  ['The Agent: done', undefined],
])(
  'AC1: a line from before the migration that says «%s» names %s after it, its words left',
  async (summary, agent) => {
    await withWorkspace(async (db) => {
      await recorded(db, { summary });
      assert.deepEqual(await told(db), each(summary, undefined));
      await rollBackThrough(db, AGENT);
      await makeAgain(db, AGENT);
      assert.deepEqual(await told(db), each(summary, agent));
      await rollBackThrough(db, AGENT);
    });
  },
  120_000,
);

test('its rollback stops while a line names an agent that its words do not', async () => {
  await withWorkspace(async (db) => {
    await recorded(db, BY_AGENT);
    const message = 'a history holds a line that an agent made; keep this migration while any does';
    await assertNoWayBack(db, AGENT, message);
    assert.deepEqual(await told(db), each('done', 'Agent'));
  });
}, 120_000);
