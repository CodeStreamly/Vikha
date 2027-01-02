// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Every file of the server that asks what a person may do, or counts with money, is on the strict list, or is named with
 * the reason why it decides nothing (`decidesNothing` in `apps/gantt/web/lint/mutation.json`).
 *
 * @remarks
 * Known by what the compiler says a name is, never by how it is spelled. A file asks what a person may do when it
 *
 * - reads a member of the class `Rights`, wherever it got one from,
 * - hands rights, or what holds them, to a rule of `src/domain/`,
 * - calls a rule of the shared domain that is on the strict list itself (roles, members, access), or
 * - calls a guard of `src/interface/rights.ts` that does one of these in its own body.
 *
 * It counts with money when it reads a member of `Money`, or calls what takes or gives one in the shared domain's
 * `money.ts`. One that only passes the person or the payment on does neither. Not seen: a person told by their address or
 * by the text of a role alone, and an amount held as a plain number.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, matchesGlob, relative } from 'node:path';
import ts from 'typescript';
import { test } from 'vitest';
import { z } from 'zod';
import { REPOSITORY } from '../support.ts';

/** The server's folder. */
const SERVER = join(import.meta.dirname, '../..');

/** Where the shared domain's files are, whatever folder leads there. */
const SHARED = '/packages/domain/';

/** Where the class `Rights` is, and the guards of the routes. */
const [RIGHTS, GUARDS] = ['src/domain/rights.ts', 'src/interface/rights.ts'];

/** Where `Money` is, from the shared domain's folder. */
const MONEY = 'src/money.ts';

/** The strict list: the names it holds, and the files that ask and decide nothing, each with the reason. */
const { patterns, decidesNothing } = z
  .object({ patterns: z.array(z.string()), decidesNothing: z.record(z.string(), z.string().min(20)) })
  .parse(JSON.parse(readFileSync(new URL('apps/gantt/web/lint/mutation.json', REPOSITORY), 'utf8')));

/** Files the server does not have, compiled with its own. */
const PLANTED: ReadonlyMap<string, string> = new Map([
  [
    'src/application/plantedReader.ts',
    "import type { ReadingAsker } from './author.ts';\n" +
      "export const isOpen = ({ rights }: ReadingAsker): boolean => rights.may('payments', 'see', null);\n",
  ],
  [
    'src/application/plantedParts.ts',
    "import type { Rights } from '../domain/rights.ts';\n" +
      "export const isOutside = ({ isClient }: Pick<Rights, 'isClient'>): boolean => isClient;\n",
  ],
  [
    'src/application/plantedRule.ts',
    "import { planSeen } from '../domain/seen.ts';\n" +
      'type Asked = Parameters<typeof planSeen>;\n' +
      'export const shown = (...[plan, viewer]: Asked): unknown =>\n  planSeen(plan, viewer);\n',
  ],
  [
    'src/application/plantedLevel.ts',
    "import { may } from '@vikha/domain';\n" +
      'export const isLetIn = (...asked: Parameters<typeof may>): boolean => may(...asked);\n',
  ],
  [
    'src/application/plantedGuard.ts',
    "import type { Rights } from '../domain/rights.ts';\n" +
      '/** @security anyone - sees what they may. */\n' +
      'export const isIn = (rights: Rights): boolean => rights.sees(null);\n',
  ],
  [
    'src/interface/plantedRoute.ts',
    "import { askerIn, makerIn } from './rights.ts';\n" +
      'type Asked = Parameters<typeof makerIn>;\n' +
      'export const read = (...asked: Asked): unknown => askerIn(...asked);\n' +
      'export const made = (...asked: Asked): unknown => makerIn(...asked);\n',
  ],
  [
    'src/domain/plantedAmount.ts',
    "import type { StoredReceipt } from './stored.ts';\n" +
      'export const cents = ({ amount }: StoredReceipt): number => amount.minor;\n',
  ],
  [
    'src/domain/plantedSum.ts',
    "import { moneyOf, roundHalfEven } from '@vikha/domain';\n" +
      'export const hours = (told: number): number => roundHalfEven(told, 2);\n' +
      "export const paid = (told: number): unknown => moneyOf(told, 'EUR');\n",
  ],
  [
    'src/application/plantedPassing.ts',
    "import type { ReadingAsker } from './author.ts';\n" +
      'export const passed = (use: (asker: ReadingAsker) => string, asker: ReadingAsker): string => use(asker);\n',
  ],
]);

/** The server's files and the planted ones, compiled together. */
function compiled(): ts.Program {
  const config = ts.getParsedCommandLineOfConfigFile(
    join(SERVER, 'tsconfig.json'),
    {},
    { ...ts.sys, onUnRecoverableConfigFileDiagnostic: ({ messageText }) => assert.fail(JSON.stringify(messageText)) },
  );
  assert.ok(config);
  const planted = new Map([...PLANTED].map(([file, text]) => [join(SERVER, file), text]));
  const host = ts.createCompilerHost(config.options);
  const [readFile, fileExists] = [host.readFile.bind(host), host.fileExists.bind(host)];
  host.readFile = (file) => planted.get(file) ?? readFile(file);
  host.fileExists = (file) => planted.has(file) || fileExists(file);
  const own = config.fileNames.filter((file) => file.startsWith(join(SERVER, 'src/')));
  return ts.createProgram([...own, ...planted.keys()], config.options, host);
}

const program = compiled();
const checker = program.getTypeChecker();

/** A file's name from its package's folder. */
const nameOf = ({ fileName }: ts.SourceFile): string =>
  fileName.includes(SHARED) ? fileName.slice(fileName.indexOf(SHARED) + SHARED.length) : relative(SERVER, fileName);

/** Whether a file is on the strict list: by its name, or by the tag it carries. */
const isStrict = (file: ts.SourceFile): boolean =>
  file.text.includes('@security ') || patterns.some((pattern) => matchesGlob(nameOf(file), pattern));

/** The members a type has; of one of several types, those of each. */
const membersOf = (type: ts.Type): ts.Symbol[] =>
  (type.isUnionOrIntersection() ? type.types : [type]).flatMap((part) => part.getProperties());

/** Whether a member, however it was reached, is one of the class or the interface of this name in this file. */
const isMemberOf =
  (name: string, home: string) =>
  (member: ts.Symbol): boolean =>
    (member.declarations ?? []).some(
      ({ parent }) =>
        (ts.isClassDeclaration(parent) || ts.isInterfaceDeclaration(parent)) &&
        parent.name?.text === name &&
        nameOf(parent.getSourceFile()) === home,
    );

const isOfRights = isMemberOf('Rights', RIGHTS);
const isOfMoney = isMemberOf('Money', MONEY);

/** Whether a value of this type is somebody's rights, or has them as a part. */
const holdsRights = (type: ts.Type): boolean =>
  membersOf(type).some((member) => isOfRights(member) || membersOf(checker.getTypeOfSymbol(member)).some(isOfRights));

/** Whether a call asks a rule: one of the domain given somebody's rights, or one of the shared domain about either. */
function asksRule(call: ts.CallExpression, rule: ts.SourceFile): boolean {
  const given = call.arguments.map((one) => checker.getTypeAtLocation(one));
  if (!rule.fileName.includes(SHARED)) return nameOf(rule).startsWith('src/domain/') && given.some(holdsRights);
  const amounts = [...given, checker.getTypeAtLocation(call)].filter((type) => membersOf(type).some(isOfMoney));
  return isStrict(rule) || (nameOf(rule) === MONEY && amounts.length > 0);
}

/** Whether this very node asks what somebody may do, or counts with money. */
function asksHere(node: ts.Node): boolean {
  const members: (ts.Symbol | undefined)[] = [];
  if (ts.isPropertyAccessExpression(node)) members.push(checker.getSymbolAtLocation(node.name));
  if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
    const name = (node.propertyName ?? node.name).getText();
    members.push(...membersOf(checker.getTypeAtLocation(node.parent)).filter((member) => member.name === name));
  }
  if (members.some((member) => member !== undefined && (isOfRights(member) || isOfMoney(member)))) return true;
  const rule = ts.isCallExpression(node) ? checker.getResolvedSignature(node)?.declaration : undefined;
  return ts.isCallExpression(node) && rule !== undefined && asksRule(node, rule.getSourceFile());
}

/** Whether anything under this node asks by itself. */
const asksWithin = (node: ts.Node): boolean => asksHere(node) || node.getChildren().some(asksWithin);

/** Whether this node asks: by itself, or by a guard of the routes that does. */
function asks(node: ts.Node): boolean {
  const guard = ts.isCallExpression(node) ? checker.getResolvedSignature(node)?.declaration : undefined;
  return asksHere(node) || (guard !== undefined && nameOf(guard.getSourceFile()) === GUARDS && asksWithin(guard));
}

/** Each place of a file that asks: its line, and what it says there. */
function askedIn(file: ts.SourceFile): string[] {
  const found = (node: ts.Node): string[] => {
    const line = file.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    const here = asks(node) ? [`${nameOf(file)}:${String(line)} ${node.getText().split('\n', 1).join('')}`] : [];
    return [...here, ...node.getChildren().flatMap(found)];
  };
  return found(file);
}

/** Each file of the server that is not on the strict list and asks, with the places where it does. */
const asking = new Map(
  program
    .getSourceFiles()
    .filter((file) => nameOf(file).startsWith('src/') && !file.fileName.includes(SHARED) && !isStrict(file))
    .map((file) => [nameOf(file), askedIn(file)] as const)
    .filter(([, places]) => places.length > 0),
);

test('a file that asks what a person may do or counts with money is found with its line, one that passes them on is not', () => {
  const planted = [...asking].filter(([file]) => PLANTED.has(file)).flatMap(([, places]) => places);
  assert.deepEqual(planted.sort(), [
    'src/application/plantedLevel.ts:2 may(...asked)',
    'src/application/plantedParts.ts:2 isClient',
    'src/application/plantedReader.ts:2 rights.may',
    'src/application/plantedRule.ts:4 planSeen(plan, viewer)',
    'src/domain/plantedAmount.ts:2 amount.minor',
    "src/domain/plantedSum.ts:3 moneyOf(told, 'EUR')",
    'src/interface/plantedRoute.ts:4 makerIn(...asked)',
  ]);
});

test('every file that asks what a person may do or counts with money is on the strict list, or decides nothing', () => {
  const loose = [...asking].filter(([file]) => !PLANTED.has(file) && !(file in decidesNothing));
  assert.deepEqual(
    loose.flatMap(([, places]) => places),
    [],
  );
});

test('each file named as deciding nothing is there, asks, and is not on the strict list', () => {
  assert.deepEqual(
    Object.keys(decidesNothing).filter((file) => !asking.has(file)),
    [],
  );
});
