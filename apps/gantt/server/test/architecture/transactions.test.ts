// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A transaction of the database's adapters holds up nobody it does not have to: no whole table is locked, and nothing is
 * asked over the pool from inside one, which would wait for a second connection while it holds the first.
 *
 * @remarks
 * With every connection of the pool in such a transaction none would ever get its second. What is done in a transaction
 * is a function given `trx`, or one handed to `transaction()` or to whatever does in a transaction what it is given
 * (`changing`, `changingKept`, a store's own `#inTurn`), which is found by what it does, not by its name. Over the pool
 * is whatever goes through `this.db`, `this.#db` or `this.in()` with nothing given, through a method of the class or of
 * those it extends that does so itself, or through what the transaction was begun on. A method is given the transaction
 * as `trx`, `at` or `this.in(trx)`.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { test } from 'vitest';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';

/** The server's database adapters, found from the migrations' folder. */
const STORES = join(MIGRATIONS, '../../server/src/infrastructure/database');

/** What a source does that it should not: where, and what. */
type Found = readonly [line: number, what: string];

/** The sources as one: their classes by name, and the names of the functions that do in a transaction what they are given. */
interface Together {
  readonly classes: ReadonlyMap<string, ts.ClassDeclaration>;
  readonly openers: ReadonlySet<string>;
}

/** A source read as a tree. */
const treeOf = (code: string): ts.SourceFile => ts.createSourceFile('store.ts', code, ts.ScriptTarget.Latest, true);

/** Every node under this one, itself first, as they come in the text. */
function under(node: ts.Node): ts.Node[] {
  const all = [node];
  ts.forEachChild(node, (child) => {
    all.push(...under(child));
  });
  return all;
}

/** Every call under the node. */
const callsUnder = (node: ts.Node): ts.CallExpression[] => under(node).filter((one) => ts.isCallExpression(one));

/** Where the node is, and its text on one line. */
function foundAt(node: ts.Node): Found {
  const source = node.getSourceFile();
  const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
  return [line + 1, node.getText(source).replaceAll(/\s+/gu, ' ')];
}

/** Each statement of the source that locks a whole table: the word TABLE may be left out, and so may the mode. */
function wholeTables(source: ts.SourceFile): Found[] {
  const texts = under(source).filter((node) => ts.isStringLiteralLike(node) || ts.isTemplateExpression(node));
  return texts.filter((node) => /(?:^|[`'";])\s*LOCK\s+[\w"]/iu.test(node.getText())).map(foundAt);
}

/** The name of the method this calls on its own object, given nothing of a transaction; null for any other node. */
function ownCall(node: ts.Node): string | null {
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return null;
  const { expression, name } = node.expression;
  const isGiven = node.arguments.some((given) => /^(?:trx|at|this\.in\(trx\))$/u.test(given.getText()));
  return expression.kind === ts.SyntaxKind.ThisKeyword && !isGiven ? name.text : null;
}

/** Whether the node is the pool itself: `this.db`, `this.#db`, or `this.in()` with nothing given. */
function isPool(node: ts.Node): boolean {
  return /^this\.(?:#?db|in\(\))$/u.test(node.getText());
}

/** The class and those it extends, as far as the sources go. */
function lineOf(owner: ts.ClassDeclaration, classes: Together['classes']): ts.ClassDeclaration[] {
  const extended = owner.heritageClauses?.find(({ token }) => token === ts.SyntaxKind.ExtendsKeyword)?.types[0];
  const base = classes.get(extended?.expression.getText() ?? '');
  return base === undefined ? [owner] : [owner, ...lineOf(base, classes)];
}

/** The names of the class's methods, those it extends included, that ask over the pool, themselves or by another of them. */
function poolMethods(owner: ts.ClassDeclaration, classes: Together['classes']): Set<string> {
  const members = lineOf(owner, classes).flatMap((one) => [...one.members]);
  const methods = members.filter((member) => ts.isMethodDeclaration(member));
  const names = new Set<string>();
  for (let known = -1; known !== names.size;) {
    known = names.size;
    for (const method of methods) {
      const isOver = under(method).some((node) => isPool(node) || names.has(ownCall(node) ?? ''));
      if (isOver) names.add(method.name.getText());
    }
  }
  return names;
}

/** What the transaction this function is given to was begun on, as written; empty for any other. */
function begunOn(node: ts.Node): string {
  if (!ts.isCallExpression(node.parent)) return '';
  return /^([\s\S]+?)\s*\.transaction\(\)[\s\S]*\.execute$/u.exec(node.parent.expression.getText())?.[1] ?? '';
}

/** Whether the node is handed to one of the functions that do in a transaction what they are given. */
function isHandedOn(node: ts.Node, openers: Together['openers']): boolean {
  if (!ts.isCallExpression(node.parent)) return false;
  const { expression } = node.parent;
  return openers.has(ts.isPropertyAccessExpression(expression) ? expression.name.text : expression.getText());
}

/** Whether what the function does is done in a transaction. */
function isInTransaction(node: ts.Node, openers: Together['openers']): boolean {
  if (!ts.isFunctionLike(node)) return false;
  const isGiven = node.parameters.some(({ name }) => name.getText() === 'trx');
  return isGiven || begunOn(node) !== '' || isHandedOn(node, openers);
}

/** Whether the function does in a transaction what it is given: calls it in one, or hands it on to another that does. */
function isOpener(named: ts.FunctionDeclaration | ts.MethodDeclaration, openers: Together['openers']): boolean {
  const given = new Set(named.parameters.map(({ name }) => name.getText()));
  const isCalled = (node: ts.Node): boolean => callsUnder(node).some((call) => given.has(call.expression.getText()));
  const isWork = ({ type }: ts.ParameterDeclaration): boolean => type !== undefined && ts.isFunctionTypeNode(type);
  const works = new Set(named.parameters.filter(isWork).map(({ name }) => name.getText()));
  const inside = under(named).filter((node) => node !== named);
  return inside.some(
    (node) =>
      (isInTransaction(node, openers) && isCalled(node)) || (works.has(node.getText()) && isHandedOn(node, openers)),
  );
}

/** The sources as one. */
function together(sources: readonly ts.SourceFile[]): Together {
  const nodes = sources.flatMap(under);
  const classes = nodes.filter((node) => ts.isClassDeclaration(node));
  const functions = nodes.filter((node) => ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node));
  const openers = new Set<string>();
  for (let known = -1; known !== openers.size;) {
    known = openers.size;
    for (const named of functions) if (isOpener(named, openers)) openers.add(named.name?.getText() ?? '');
  }
  return { classes: new Map(classes.map((one) => [one.name?.text ?? '', one])), openers };
}

/** Whether the node only names a property: `db` in `{ db: trx }` or in `at.db`. */
function isProperty(node: ts.Node): boolean {
  const { parent } = node;
  return (ts.isPropertyAssignment(parent) || ts.isPropertyAccessExpression(parent)) && parent.name === node;
}

/** Each place of the source where the pool is asked from inside a transaction. */
function poolInside(source: ts.SourceFile, { classes, openers }: Together): Found[] {
  return source.statements.flatMap((statement) => {
    const names = ts.isClassDeclaration(statement) ? poolMethods(statement, classes) : new Set<string>();
    const isAsking = (node: ts.Node): boolean => isPool(node) || names.has(ownCall(node) ?? '');
    const asking = under(statement)
      .filter((node) => isInTransaction(node, openers))
      .flatMap((inside) => {
        const isOuter = (node: ts.Node): boolean => node.getText() === begunOn(inside) && !isProperty(node);
        return under(inside).filter((node) => isAsking(node) || isOuter(node));
      });
    return [...new Set(asking)].map(foundAt);
  });
}

/** What the check finds in the sources of the adapters, by the file. */
function inStores(check: (source: ts.SourceFile, others: Together) => Found[]): string[] {
  const names = readdirSync(STORES, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.ts'));
  assert.ok(names.includes('payments.ts'));
  const sources = new Map(names.map((name) => [name, treeOf(readFileSync(join(STORES, name), 'utf8'))]));
  const others = together([...sources.values()]);
  return [...sources].flatMap(([name, source]) =>
    check(source, others).map(([line, what]) => `${name}:${String(line)} ${what}`),
  );
}

const PLANTED = treeOf(`class DbLedgers extends OwnerStore {
  /** A comment may say LOCK TABLE. */
  async load(): Promise<void> {
    await this.db.transaction().execute(async (trx) => {
      await sql\`LOCK TABLE ledgers IN EXCLUSIVE MODE\`.execute(trx);
      await this.#kept(trx, 'a');
      await this.db.selectFrom('ledgers').execute();
      await this.lines();
    });
  }
  add(): Promise<void> {
    return changing(this.in(), async (trx) => {
      const at = this.in(trx);
      await this.#total(at);
      await this.sum();
      await write(this.in());
    });
  }
  lines(): Promise<Line[]> { return this.#db.selectFrom('lines').execute(); }
  sum(): Promise<number> { return this.lines().then(total); }
  async #kept(trx: Trx, id: string): Promise<void> { await trx.selectFrom(id).execute(); }
  #total(at: In): Promise<void> { return at.db.execute(); }
  #inLine<T>(write: (trx: Trx) => Promise<T>): Promise<T> { return this.#line.run(() => changing(this.in(), write)); }
  #inTurn<T>(write: (held: Held) => Promise<T>): Promise<T> {
    return this.#inLine(async (trx) => write({ at: this.in(trx) }));
  }
  keep(): Promise<void> {
    return this.#inTurn(async ({ at }) => {
      await this.#total(at);
      await this.db.selectFrom('ledgers').execute();
      await this.all();
      await this.sum(entry.at);
    });
  }
}
function closed({ db, scope }: In): Promise<void> {
  return db.transaction().setIsolationLevel('serializable').execute(async (inner) => {
    await write({ db: inner, scope });
    await db.deleteFrom('ledgers').execute();
  });
}
class WorkspaceStore { all(): Promise<Line[]> { return this.read(this.in()); } }
class OwnerStore extends WorkspaceStore { read(at: In): Promise<Line[]> { return at.db.execute(); } }
function changing<T>(at: In, write: (trx: Trx) => Promise<T>): Promise<T> {
  return at.db.transaction().execute(async (trx) => told(await write(trx)));
}
function told(at: In): Promise<void> { return changing(at, (trx) => trx.execute()); }`);

test.each([
  'sql`LOCK TABLE ledgers IN EXCLUSIVE MODE`',
  'sql`LOCK ledgers IN EXCLUSIVE MODE`',
  "sql.raw('lock finance')",
  'sql`\n  LOCK finance, payments IN EXCLUSIVE MODE`',
  'sql`SELECT 1; LOCK "finance"`',
])('a whole table locked is found however it is said: %s', (said) => {
  assert.equal(wholeTables(treeOf(`await ${said}.execute(trx);`)).length, 1);
});

test('a whole table locked is found where it stands, and not in a comment or in words about a lock', () => {
  assert.deepEqual(wholeTables(PLANTED), [[5, '`LOCK TABLE ledgers IN EXCLUSIVE MODE`']]);
  assert.deepEqual(wholeTables(treeOf("say('the row was locked; a lock is held');")), []);
});

test('whatever does in a transaction what it is given is found by what it does', () => {
  assert.deepEqual([...together([PLANTED]).openers].sort(), ['#inLine', '#inTurn', 'changing']);
});

test('the pool asked inside a transaction is found, by itself or through a method, and what is given the transaction is not', () => {
  assert.deepEqual(poolInside(PLANTED, together([PLANTED])), [
    [7, 'this.db'],
    [8, 'this.lines()'],
    [15, 'this.sum()'],
    [16, 'this.in()'],
    [30, 'this.db'],
    [31, 'this.all()'],
    [32, 'this.sum(entry.at)'],
    [39, 'db'],
  ]);
});

test('no adapter of the database locks a whole table', () => {
  assert.deepEqual(inStores(wholeTables), []);
});

test('no adapter of the database asks over the pool from inside a transaction', () => {
  assert.deepEqual(inStores(poolInside), []);
});
