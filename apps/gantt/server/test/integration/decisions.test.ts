// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What people decided about the problems on a real PostgreSQL: each decision one more row, read in the order they were
 * made; the last word on each mark; each workspace reading only its own, and a delete of the workspace taking them.
 */
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import { test } from 'vitest';
import type { CheckDecided, MarkDecided, ProblemDecided } from '../../src/domain/deciding.ts';
import { DbDecisions } from '../../src/infrastructure/database/decisions.ts';
import { scopeFor } from '../../src/infrastructure/database/queries.ts';
import { DbWorkspaces } from '../../src/infrastructure/database/workspaces.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeCheckDecision, makeDecisionChange, makeDismissed } from '../decisions.ts';
import { makeKey } from '../workspaces.ts';
import { COPY_WORKSPACE, queriesOf, twoWorkspaces, withMigrated, withWorkspace } from './databases.ts';

/** When each decision was made. */
const AT = '2026-12-03T14:05';

/** The site's check for a missing charter switched off or on. */
function makeSwitched(action: 'check.off' | 'check.on' = 'check.off'): CheckDecided {
  return { rule: 'charterMissing', project: 'site', entry: { ...makeDecisionChange(action), at: AT } };
}

/** The site's late milestone said not to be a problem, or taken back without a reason. */
function makeSaid(action: 'problem.dismiss' | 'problem.return' = 'problem.dismiss'): ProblemDecided {
  const { id, rule, project, facts } = makeDismissed();
  const comment = action === 'problem.return' ? '' : 'agreed with the client';
  return { id, rule, project, facts, entry: { ...makeDecisionChange(action, { comment }), at: AT } };
}

/** This task marked as shared, or the mark taken off. */
function makeMarked(item: string, isOn = true): MarkDecided {
  return { item, mark: 'shared', isOn, entry: { ...makeDecisionChange('item.mark', { comment: '' }), at: AT } };
}

test('AC5: the decisions about a check are read back in the order they were made, one of the workspace too', async () => {
  await withWorkspace(async (db) => {
    const store = new DbDecisions(db, COPY_WORKSPACE);
    await store.keepCheck(makeSwitched());
    await store.keepCheck({ ...makeSwitched(), project: null });
    await store.keepCheck(makeSwitched('check.on'));
    const { checks, dismissed, marks } = await store.all();
    assert.deepEqual(
      [checks, dismissed, marks],
      [[makeCheckDecision(), makeCheckDecision({ project: null }), makeCheckDecision({ on: true })], [], []],
    );
  });
});

test('AC6: a problem said not to be one is read back with its facts, and as returned once taken back', async () => {
  await withWorkspace(async (db) => {
    const store = new DbDecisions(db, COPY_WORKSPACE);
    await store.keepProblem(makeSaid());
    await store.keepProblem(makeSaid('problem.return'));
    const { dismissed } = await store.all();
    assert.deepEqual(dismissed, [makeDismissed(), makeDismissed({ returned: true, comment: '' })]);
  });
});

test('AC2, AC3: the last word on a mark is read, in the order they were said, and each one said stays in the table', async () => {
  await withWorkspace(async (db) => {
    const store = new DbDecisions(db, COPY_WORKSPACE);
    for (const said of [makeMarked('AC-1'), makeMarked('AC-2'), makeMarked('AC-1', false)]) await store.keepMark(said);
    await store.keepMark({ ...makeMarked('AC-2'), mark: 'noDate' });
    const { rows } = await sql<{ kept: string }>`SELECT count(*)::text AS kept FROM item_marks`.execute(db);
    assert.deepEqual(
      [(await store.all()).marks, rows],
      [
        [
          { item: 'AC-2', mark: 'shared', isOn: true },
          { item: 'AC-1', mark: 'shared', isOn: false },
          { item: 'AC-2', mark: 'noDate', isOn: true },
        ],
        [{ kept: '4' }],
      ],
    );
  });
});

test('two workspaces decide apart, and the delete of one takes its own decisions alone', async () => {
  await withMigrated(async (db) => {
    const [acme, lumen] = await twoWorkspaces(db);
    const [ours, theirs] = [new DbDecisions(db, scopeFor(acme)), new DbDecisions(db, scopeFor(lumen))];
    await ours.keepCheck(makeSwitched());
    await ours.keepMark(makeMarked('AC-1'));
    const before = await theirs.all();
    await theirs.keepProblem(makeSaid());
    await new DbWorkspaces(db, new Sealer(makeKey())).wipe(acme);
    const none = { checks: [], dismissed: [], marks: [] };
    assert.deepEqual(
      [before, await ours.all(), await theirs.all()],
      [none, none, { ...none, dismissed: [makeDismissed()] }],
    );
  });
});

test('the database itself refuses a problem dismissed without a reason', async () => {
  await withWorkspace(async (db) => {
    const { entry, ...problem } = makeSaid();
    const silent = { ...problem, entry: { ...entry, comment: '' } };
    await assert.rejects(new DbDecisions(db, COPY_WORKSPACE).keepProblem(silent), /problem_dismissals_check/u);
  });
});

test('one decision of each kind and twenty are read in the same number of queries', async () => {
  await withWorkspace(async (db) => {
    const run = async (from: number, to: number): Promise<number> => {
      const store = new DbDecisions(db, COPY_WORKSPACE);
      for (let place = from; place < to; place += 1) {
        await store.keepCheck(makeSwitched());
        await store.keepMark(makeMarked(`AC-${String(place)}`));
      }
      return queriesOf(db, (counting) => new DbDecisions(counting, COPY_WORKSPACE).all());
    };
    assert.deepEqual([await run(0, 1), await run(1, 20)], [5, 5]);
  });
});
