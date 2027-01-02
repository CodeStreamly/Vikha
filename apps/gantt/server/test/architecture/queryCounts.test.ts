// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every database store method that reads or writes a list has a test counting its queries, so a new one cannot ask
 * the database once per row (an N+1) unseen.
 *
 * @remarks
 * A method handles a list when a parameter or its answer is an array, or the imported payments, a team file, what was
 * taken in from a calendar or the tasks' statuses, types and priorities. It counts as tested when an integration test that counts
 * queries (`queriesOf`) calls it by name and names its class, or a class that extends it. Private (`#`) and protected
 * methods are reached through the public ones.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { test } from 'vitest';
import { MIGRATIONS } from '../../src/infrastructure/database/connection.ts';

/** The server's database adapters and its integration tests, found from the migrations' folder. */
const STORES = join(MIGRATIONS, '../../server/src/infrastructure/database');
const INTEGRATION = join(MIGRATIONS, '../../server/test/integration');

/** A type that carries many rows though it is no array. */
const LIST_TYPES = /\[\]|\bImported\b|\bTeamToml\b|\bCalendarTaken\b|\bWorkLists\b|\bKeptWork\b/u;

/** A public method of a class: the class, what it extends, the method. */
interface Method {
  readonly owner: string;
  readonly parent: string;
  readonly name: string;
}

/** Whether the member is public: not `#private`, not `protected` or `private`. */
function isPublic(member: ts.MethodDeclaration): boolean {
  const hiding = [ts.SyntaxKind.PrivateKeyword, ts.SyntaxKind.ProtectedKeyword];
  const isHidden = ts.getModifiers(member)?.some((m) => hiding.includes(m.kind)) ?? false;
  return !isHidden && !ts.isPrivateIdentifier(member.name);
}

/** Whether a parameter or the answer of the method is a list. */
function handlesList(member: ts.MethodDeclaration, source: ts.SourceFile): boolean {
  const types = [...member.parameters.map((p) => p.type), member.type];
  return types.some((type) => type !== undefined && LIST_TYPES.test(type.getText(source)));
}

/** The public methods of the classes in this source that handle a list. */
function listMethods(code: string): Method[] {
  const source = ts.createSourceFile('store.ts', code, ts.ScriptTarget.Latest, true);
  return source.statements.filter(ts.isClassDeclaration).flatMap((owner) => {
    const parent = owner.heritageClauses?.[0]?.types[0]?.expression.getText(source) ?? '';
    return owner.members
      .filter(ts.isMethodDeclaration)
      .filter((member) => isPublic(member) && handlesList(member, source))
      .map((member) => ({ owner: owner.name?.text ?? '', parent, name: member.name.getText(source) }));
  });
}

/** `Class.method` of each listed method no counting test calls, given every class's parent and the tests' text. */
function uncounted(methods: readonly Method[], tests: readonly string[]): string[] {
  const counting = tests.filter((text) => text.includes('queriesOf('));
  const heirs = (owner: string): string[] => [owner, ...methods.filter((m) => m.parent === owner).map((m) => m.owner)];
  const isCounted = (m: Method): boolean =>
    counting.some((text) => text.includes(`.${m.name}(`) && heirs(m.owner).some((name) => text.includes(name)));
  return methods.filter((m) => !isCounted(m)).map((m) => `${m.owner}.${m.name}`);
}

/** The text of every TypeScript file in the folder. */
const texts = (folder: string): string[] =>
  readdirSync(folder)
    .filter((name) => name.endsWith('.ts'))
    .map((name) => readFileSync(join(folder, name), 'utf8'));

const PLANTED = `class DbLedgers extends WorkspaceStore {
  async lines(): Promise<Line[]> { return []; }
  async keep(lines: readonly Line[]): Promise<void> {}
  async load(imported: Imported): Promise<void> {}
  async one(id: string): Promise<Line | null> { return null; }
  static async from(lines: Line[]): Promise<void> {}
  async #rows(): Promise<Line[]> { return []; }
  protected async ids(): Promise<string[]> { return []; }
}`;

test('a public method that reads or writes a list is found; one of a single row, a private or a protected one is not', () => {
  assert.deepEqual(
    listMethods(PLANTED).map((m) => `${m.parent} > ${m.owner}.${m.name}`),
    [
      'WorkspaceStore > DbLedgers.lines',
      'WorkspaceStore > DbLedgers.keep',
      'WorkspaceStore > DbLedgers.load',
      'WorkspaceStore > DbLedgers.from',
    ],
  );
});

test('a method is counted only by a counting test that calls it and names its class or a class extending it', () => {
  const methods = [...listMethods(PLANTED), { owner: 'DbCash', parent: 'DbLedgers', name: 'till' }];
  const tests = ['queriesOf(db, (c) => new DbCash(c).lines())', 'new DbLedgers(db).keep([])'];
  assert.deepEqual(uncounted(methods, tests), ['DbLedgers.keep', 'DbLedgers.load', 'DbLedgers.from', 'DbCash.till']);
});

/** Every such method, as `Class.method`. */
const LISTED = [
  'DbAgentAccess.connections',
  'DbAgentConnections.beside',
  'DbAgentConnections.letInBy',
  'DbAgentConnections.ofClient',
  'DbAgentConnections.redeem',
  'DbAgentConnections.rotate',
  'DbBelonging.allOf',
  'DbCards.all',
  'DbCosts.ids',
  'DbCosts.projectIds',
  'DbCosts.remove',
  'DbEnteredNames.all',
  'DbInvitations.openTo',
  'DbMembers.kept',
  'DbPayments.keepAssigned',
  'DbPayments.keepReceipts',
  'DbPayments.load',
  'DbProfiles.all',
  'DbProjects.add',
  'DbProjects.all',
  'DbProjects.change',
  'DbProjects.keep',
  'DbRoles.kept',
  'DbSeats.among',
  'DbTakenEvents.take',
  'DbTakenEvents.taken',
  'DbTimeOff.all',
  'DbWork.change',
  'DbWork.rank',
  'DbWork.read',
  'DbWorkspaces.keepTeam',
  'OwnerStore.all',
];

test('every database store method that reads or writes a list has a test counting its queries', () => {
  const methods = texts(STORES).flatMap(listMethods);
  assert.deepEqual(methods.map((m) => `${m.owner}.${m.name}`).sort(), LISTED);
  assert.deepEqual(uncounted(methods, texts(INTEGRATION)), []);
});
