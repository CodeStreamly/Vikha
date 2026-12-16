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

/** Names that carry an outside service, each reported once in an inner layer: on line 1, or on the line given. */
const SERVICE: [string, string, string?][] = [
  ['a type', 'export type JiraStatus = string;\n'],
  ['a port', 'export interface NbuRates {\n  a: number;\n}\n'],
  ['a lower camel value', 'export const nbuRate = 1;\n'],
  ['an upper snake constant', 'export const JIRA_FIELDS = 1;\n'],
  ['a snake field', 'export interface Row { jira_invoice: string }\n'],
  ['a field', 'export interface Plan { jiraBase: string }\n'],
  ['a parameter', 'export function show(confluencePage: string): string {\n  return confluencePage;\n}\n'],
  ['a class property', 'export class Notes { firefliesKey = 1 }\n'],
  ['a word inside a name', 'export const readGoogleCalendar = 1;\n'],
  ['an acronym', 'export const askOpenAI = 1;\n'],
  ['a mixed-case name', 'export const ChatGPTClient = 1;\n'],
  ['another vendor', 'export const claudeModel = 1;\n'],
  ['an AI company', 'export const anthropicKey = 1;\n'],
  ['the site', 'export const atlassianSite = 1;\n'],
  ['a tracker spelled in two words', 'export const ClickUpTask = 1;\n'],
  ['an arrow parameter', 'export const show = (googleId: string): string => googleId;\n'],
  ['a constructor property', 'export class Notes {\n  constructor(readonly jiraKey: string) {}\n}\n', '2:service'],
  ['a method parameter in an interface', 'export interface Rates {\n  uah(nbuDay: string): number;\n}\n', '2:service'],
];

for (const [what, code, at = '1:service'] of SERVICE) {
  void test(`refuses ${what} named after an outside service in domain/`, () => {
    assert.deepEqual(findings('layer-names', code, 'server/src/domain/probe.ts'), [at]);
  });
}

void test('refuses an outside service in the shared domain and in the page application/', () => {
  const code = 'export type JiraStatus = string;\n';
  assert.deepEqual(
    [
      findings('layer-names', code, 'packages/domain/src/plan.ts'),
      findings('layer-names', code, 'web/src/application/probe.ts'),
    ],
    [['1:service'], ['1:service']],
  );
});

void test('leaves an outside service alone in infrastructure/ and presentation/', () => {
  const code = 'export type JiraStatus = string;\n';
  assert.deepEqual(
    [
      findings('layer-names', code, 'server/src/infrastructure/atlassian/probe.ts'),
      findings('layer-names', code, 'web/src/presentation/probe.ts'),
    ],
    [[], []],
  );
});

void test('leaves a destructured parameter and a quoted key alone, since they declare no plain name', () => {
  const code = "export const show = ({ a }: { a: string }): string => a;\nexport interface Row { 'x-y': string }\n";
  assert.deepEqual(findings('layer-names', code, 'server/src/domain/probe.ts'), []);
});

void test('leaves a word that only holds a service word alone', () => {
  const code =
    'export const unbu = 1;\nexport const googly = 2;\nexport const claudette = 3;\nexport const nbux = 4;\n';
  assert.deepEqual(findings('layer-names', code, 'server/src/domain/probe.ts'), []);
});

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
