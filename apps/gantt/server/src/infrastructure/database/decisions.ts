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
import { HeldRecords } from './heldRecords.ts';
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

/** A decision as it is held: its place among those of its table, and what it says. */
interface Placed<Said> {
  readonly place: number;
  readonly said: Said;
}

/** The decisions of a table as this server holds them, and what a row of it says. */
interface Decisions<T extends DecisionTable, Said> {
  readonly table: T;
  readonly held: HeldRecords<Placed<Said>>;
  readonly said: (row: Selectable<Database[T]>) => Said;
}

/** The decisions of this table, none of them read yet. */
function decisionsOf<T extends DecisionTable, Said>(
  table: T,
  said: (row: Selectable<Database[T]>) => Said,
): Decisions<T, Said> {
  return { table, held: new HeldRecords({ own: table, owned: [] }), said };
}

/** What was decided in the table, in the order it was, only the rows read that are not held yet. */
async function decidedIn<T extends DecisionTable, Said>(
  { db, scope }: In,
  { table, held, said }: Decisions<T, Said>,
): Promise<Said[]> {
  const kept = await held.now({ db, scope }, async (ids) => {
    const { rows } = await sql<Selectable<Database[DecisionTable]> & Selectable<Database[T]>>`SELECT *
      FROM ${sql.table(table)} WHERE workspace_id = ${scope} AND id = ANY(${[...ids]}::uuid[])`.execute(db);
    return new Map(rows.map((row) => [row.id, { place: Number(row.place), said: said(row) }]));
  });
  return [...kept.values()].sort((one, other) => one.place - other.place).map((decision) => decision.said);
}

/** The last word on each mark of a task, by the key the task had then, in the order they were said. */
function lastSaid(marks: readonly MarkSaid[]): MarkSaid[] {
  const last = new Map<string, MarkSaid>();
  for (const said of marks) {
    const about = JSON.stringify([said.item, said.mark]);
    last.delete(about);
    last.set(about, said);
  }
  return [...last.values()];
}

/** The decisions of one workspace. */
export class DbDecisions extends WorkspaceStore implements DecisionsStore {
  /** What this server holds of each kind of decision. */
  readonly #decisions = {
    checks: decisionsOf('problem_checks', (row) => checkShown({ ...row, entry: entryOf(row, CHECK_ACTIONS) })),
    dismissed: decisionsOf('problem_dismissals', (row) =>
      problemShown({ ...row, id: row.problem, entry: entryOf(row, PROBLEM_ACTIONS) }),
    ),
    marks: decisionsOf('item_marks', ({ item, mark, is_on: isOn }) => ({ item, mark: MARK.parse(mark), isOn })),
  };

  /** What was decided till now. */
  async all(): Promise<KeptDecisions> {
    const [at, held] = [this.in(), this.#decisions];
    const [checks, dismissed, marks] = await Promise.all([
      decidedIn(at, held.checks),
      decidedIn(at, held.dismissed),
      decidedIn(at, held.marks),
    ]);
    return { checks, dismissed, marks: lastSaid(marks) };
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
