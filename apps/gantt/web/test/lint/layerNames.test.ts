// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/layer-names`: `domain/` and `application/` name no technology, and a port never ends in `Port`.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findings } from './probe.ts';

/** Declarations that name a technology, each reported once in an inner layer. */
const TECHNOLOGY: [string, string][] = [
  ['a class', 'export class PostgresStore {}\n'],
  ['an interface', 'export interface HttpAnswer {\n  a: number;\n}\n'],
  ['a type', 'export type SqlRow = string;\n'],
  ['a function', 'export function kyselyQuery(): void {}\n'],
  ['a value', 'export const supabaseUrl = 1;\n'],
  ['an enum', 'export enum HonoRoute {\n  A,\n}\n'],
  ['a word inside a name', 'export const readHttpAnswer = 1;\n'],
];

for (const [what, code] of TECHNOLOGY) {
  void test(`refuses ${what} named after a technology in domain/`, () => {
    assert.deepEqual(findings('layer-names', code, 'server/src/domain/probe.ts'), ['1:technology']);
  });
}

void test('refuses a technology in application/ too', () => {
  assert.deepEqual(findings('layer-names', 'export class SqlStore {}\n', 'web/src/application/probe.ts'), [
    '1:technology',
  ]);
});

void test('leaves a technology alone in infrastructure/ and interface/', () => {
  const code = 'export class PostgresStore {}\n';
  assert.deepEqual(
    [
      findings('layer-names', code, 'server/src/infrastructure/probe.ts'),
      findings('layer-names', code, 'server/src/interface/probe.ts'),
    ],
    [[], []],
  );
});

void test('leaves a word that only holds a technology word alone', () => {
  const code = 'export const https = 1;\nexport const sqlite = 2;\nexport const honour = 3;\nexport const kept = 4;\n';
  assert.deepEqual(findings('layer-names', code, 'server/src/domain/probe.ts'), []);
});

void test('refuses a port that ends in Port, only in the ports file', () => {
  const code = 'export interface ClockPort {\n  now(): number;\n}\n';
  assert.deepEqual(
    [
      findings('layer-names', code, 'server/src/application/ports.ts'),
      findings('layer-names', code, 'server/src/application/plan.ts'),
    ],
    [['1:port'], []],
  );
});

void test('passes a declaration with no plain name: a destructured value and an anonymous default export', () => {
  const code = 'const { a } = { a: 1 };\nexport default function (): number {\n  return a;\n}\n';
  assert.deepEqual(findings('layer-names', code, 'server/src/domain/probe.ts'), []);
});
