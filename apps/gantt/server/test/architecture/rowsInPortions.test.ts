// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every write of the database's adapters that puts in as many rows as it is given does so in portions, or is named here
 * with why its rows are few: a statement names 65,535 values at most (PostgreSQL 17, appendix K).
 *
 * @remarks
 * An insert of one row says its columns where it is made, so whatever else it is given may be many. Those in portions are
 * given thousands in `test/unit/manyRows.test.ts` and `test/integration/manyTasks.test.ts`, where a statement over the
 * limit fails. Rows joined into a statement by hand (`sql.join`) are not seen here.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { test } from 'vitest';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';

/** The server's database adapters, found from the migrations' folder. */
const STORES = join(MIGRATIONS, '../../server/src/infrastructure/database');

/** Why each other insert of what it is given puts in few rows, by its file and what it is given. */
const FEW: Readonly<Record<string, string>> = {
  ...{ 'decisions.ts: row': 'one', 'members.ts: row': 'one', 'profiles.ts: row': 'one' },
  ...{ 'signInSessions.ts: account': 'one', 'workspaces.ts: named': 'one' },
  ...{ 'costs.ts: links': 'the payments one procurement is for', 'projects.ts: rows': 'the projects of one company' },
  ...{ 'rates.ts: rows': 'the currencies of one day of a bank', 'work.ts: rows': 'a dozen statuses, a dozen types' },
  ...{ 'startingWork.ts: statuses': 'the usual ones', 'startingWork.ts: types': 'the usual ones' },
  'priorities.ts: listRows(at, held, listed)': 'the priorities of one workspace, each added by hand',
};

/** The names of the portions whoever is around this node is handed: what a function given to `inPortions` takes. */
function portionsAround(node: ts.Node): Set<string> {
  const names = new Set<string>();
  for (let at = node; !ts.isSourceFile(at); at = at.parent) {
    const isWriting = ts.isCallExpression(at.parent) && at.parent.expression.getText() === 'inPortions';
    if (isWriting && ts.isArrowFunction(at)) for (const { name } of at.parameters) names.add(name.getText());
  }
  return names;
}

/** Whether this is one of the portions, or what a call on one answers, such as its rows made by `map`. */
function isOfPortion(given: ts.Expression, portions: ReadonlySet<string>): boolean {
  const isCall = ts.isCallExpression(given) && ts.isPropertyAccessExpression(given.expression);
  return portions.has((isCall ? given.expression.expression : given).getText());
}

/** What the insert is given: the argument of `values`, but for the values of an object; null for any other node. */
function insertOf(node: ts.Node): ts.Expression | null {
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return null;
  const { expression, name } = node.expression;
  return name.text === 'values' && expression.getText() !== 'Object' ? (node.arguments[0] ?? null) : null;
}

/** What each insert of the source is given in place of the columns of one row or of the rows of its portion. */
function givenWhole(code: string): string[] {
  const source = ts.createSourceFile('store.ts', code, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    ts.forEachChild(node, visit);
    const given = insertOf(node);
    if (given === null || ts.isObjectLiteralExpression(given)) return;
    if (!isOfPortion(given, portionsAround(node))) found.push(given.getText());
  };
  visit(source);
  return found;
}

const PLANTED = `
await db.insertInto('lines').values({ id, amount }).execute();
await db.insertInto('lines').values(lines).execute();
await db.insertInto('lines').values(lines.map(rowOf)).execute();
await inPortions(lines, (some) => db.insertInto('lines').values(some).execute());
await inPortions(lines, async (some) => { await db.insertInto('lines').values(some.map(rowOf)).execute(); });
await inPortions(lines, () => db.insertInto('lines').values(whole).execute());
await inPortions(lines, (some) => db.insertInto('lines').values(whole.map(({ some }) => some)).execute());
const all = [...held.values()];
const values = Object.values(held);`;

test('an insert of whatever it is given is found; one of the columns it says, and one of its portion, are not', () => {
  assert.deepEqual(givenWhole(PLANTED), ['lines', 'lines.map(rowOf)', 'whole', 'whole.map(({ some }) => some)']);
});

test('every insert of the adapters is of one row, in portions, or said to be of few', () => {
  const names = readdirSync(STORES, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.ts'));
  const found = names.flatMap((name) =>
    givenWhole(readFileSync(join(STORES, name), 'utf8')).map((given) => `${name}: ${given}`),
  );
  assert.deepEqual([...new Set(found)].sort(), Object.keys(FEW).sort());
});
