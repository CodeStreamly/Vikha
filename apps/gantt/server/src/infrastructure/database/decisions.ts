// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What people decided about the problems of a workspace, in the database: one row per decision, never changed. */
import { ITEM_MARKS } from '@vikha/domain';
import { sql, type InsertObject, type Selectable } from 'kysely';
import { z } from 'zod';
import type { DecisionsStore, KeptDecisions } from '../../application/ports.ts';
import {
  checkShown,
  problemShown,
  type CheckDecided,
  type MarkDecided,
  type ProblemDecided,
} from '../../domain/deciding.ts';
import type { MarkSaid } from '../../domain/keysNow.ts';
import { changing } from './changes.ts';
import { withinWorkspace, WorkspaceStore, type In } from './queries.ts';
import { entryOf, entryRow } from './rows.ts';
import type { Database } from './schema.ts';

/** The actions of a check's history. */
const CHECK_ACTIONS = ['check.off', 'check.on', 'check.keep'] as const;

/** The actions of a problem's history. */
const PROBLEM_ACTIONS = ['problem.dismiss', 'problem.return'] as const;

/** A table of decisions. */
type DecisionTable = 'problem_checks' | 'problem_dismissals' | 'item_marks';

/** A mark's name as kept. */
const MARK = z.enum(ITEM_MARKS);

/** The rows of a table of decisions, in the order they were made. */
async function decidedIn<T extends 'problem_checks' | 'problem_dismissals'>(
  { db, scope }: In,
  table: T,
): Promise<Selectable<Database[T]>[]> {
  const kept = sql<Selectable<Database[T]>>`SELECT * FROM ${sql.table(table)} WHERE workspace_id = ${scope}
    ORDER BY place`;
  return (await kept.execute(db)).rows;
}

/** The last word on each mark of a task, by the key the task had then, in the order they were said. */
async function marksOf({ db, scope }: In): Promise<MarkSaid[]> {
  const last = db
    .selectFrom('item_marks')
    .distinctOn(['item', 'mark'])
    .select(['item', 'mark', 'is_on', 'place'])
    .where('workspace_id', '=', scope)
    .orderBy('item')
    .orderBy('mark')
    .orderBy('place', 'desc');
  const rows = await db.selectFrom(last.as('said')).select(['item', 'mark', 'is_on']).orderBy('place').execute();
  return rows.map(({ item, mark, is_on: isOn }) => ({ item, mark: MARK.parse(mark), isOn }));
}

/** The decisions of one workspace. */
export class DbDecisions extends WorkspaceStore implements DecisionsStore {
  /** What was decided till now. */
  async all(): Promise<KeptDecisions> {
    const at = this.in();
    const [checks, problems, marks] = await Promise.all([
      decidedIn(at, 'problem_checks'),
      decidedIn(at, 'problem_dismissals'),
      marksOf(at),
    ]);
    return {
      checks: checks.map((row) => checkShown({ ...row, entry: entryOf(row, CHECK_ACTIONS) })),
      dismissed: problems.map((row) => problemShown({ ...row, id: row.problem, entry: entryOf(row, PROBLEM_ACTIONS) })),
      marks,
    };
  }

  /**
   * Keep a decision about a check.
   *
   * @throws RefusedError in a copy that holds no workspace.
   */
  keepCheck({ entry, rule, project }: CheckDecided): Promise<void> {
    return this.#adding('problem_checks', { ...entryRow(entry), workspace_id: this.scope, rule, project });
  }

  /**
   * Keep a decision about a problem.
   *
   * @throws RefusedError in a copy that holds no workspace.
   */
  keepProblem({ entry, id: problem, ...about }: ProblemDecided): Promise<void> {
    const { rule, project, facts } = about;
    const row = { ...entryRow(entry), workspace_id: this.scope, problem, rule, project, facts };
    return this.#adding('problem_dismissals', row);
  }

  /**
   * Keep a mark set on a task or taken off it.
   *
   * @throws RefusedError in a copy that holds no workspace.
   */
  keepMark({ item, mark, isOn, entry }: MarkDecided): Promise<void> {
    const { at, by, summary, comment } = entry;
    const said = { at, by_person: by, summary, comment };
    return this.#adding('item_marks', { ...said, workspace_id: this.scope, item, mark, is_on: isOn });
  }

  /** Add the row to its table, telling whoever follows the workspace. */
  #adding<T extends DecisionTable>(table: T, row: InsertObject<Database, T>): Promise<void> {
    return withinWorkspace(
      changing(this.in(), async (trx) => {
        await trx.insertInto(table).values(row).execute();
      }),
    );
  }
}
