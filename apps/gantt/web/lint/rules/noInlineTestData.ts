// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-inline-test-data`: a test file builds its data with factories and states its expectations.
 *
 * @remarks
 * In a `*.test.ts` file, an object literal of five or more fields (spreads not counted) and a string holding an email
 * or a UUID are reported, unless they sit inside a factory (a function named `make*`, `create*`, `build*` or `fake*`),
 * in what a test passes to a factory (the fields it overrides), or inside an assertion's call, where an expected value
 * is written out (`.claude/rules/tests.md`). Of two nested objects only the outer one is reported. A change to an
 * entity then touches one factory, not every test that copied its shape; the fixture modules themselves (`support.ts`,
 * `fixtures.ts`) are no test files and are not held.
 */
import type { Rule } from 'eslint';
import { FIXTURE_NAME, isAssertion, memberName, type Call, type EsNode } from '../syntax.ts';

/** The fewest fields an object needs to count as an entity built inline. */
const FIELDS = 5;

/** An email address in a string: a name at a domain whose last label is letters (not an IP address). */
const EMAIL = /[\w.+-]+@(?:[a-z\d-]+\.)+[a-z]{2,}\b/i;

/** A UUID in a string. */
const UUID = /\b[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}\b/i;

/** The fields of an object literal that are not spreads. */
function ownFields(node: EsNode): number {
  return node.type === 'ObjectExpression' ? node.properties.filter((p) => p.type !== 'SpreadElement').length : 0;
}

/** The key of a property or a method, or null for any other node. */
function keyOf(node: EsNode): EsNode | null {
  return node.type === 'Property' || node.type === 'MethodDefinition' ? node.key : null;
}

/** The name a node gives what it holds: a function's own, a binding's or a key's, when it is a plain identifier. */
function holderName(node: EsNode): string | null {
  if (node.type === 'FunctionDeclaration') return node.id.name;
  const named = node.type === 'VariableDeclarator' ? node.id : keyOf(node);
  return named?.type === 'Identifier' ? named.name : null;
}

/** Whether a call calls a factory, whose argument overrides the fields a test asserts on. */
function callsFactory(call: Call): boolean {
  const name = call.callee.type === 'Identifier' ? call.callee.name : memberName(call.callee);
  return FIXTURE_NAME.test(name ?? '');
}

/** Whether a node sits where test data may be written: under a factory's name, passed to a factory, or in an assertion's call. */
function isExempt(ancestors: readonly EsNode[]): boolean {
  return ancestors.some((node) => {
    if (node.type === 'CallExpression' && (isAssertion(node) || callsFactory(node))) return true;
    return FIXTURE_NAME.test(holderName(node) ?? '');
  });
}

/** The rule module. */
export const noInlineTestData: Rule.RuleModule = {
  meta: {
    type: 'suggestion',
    docs: { description: 'A test builds its data with a factory and states its expectations.' },
    schema: [],
    messages: {
      inline:
        'An object of {{fields}} fields is built in the test: build it with a factory (make*) in the fixtures, ' +
        'overriding only the fields the test asserts on.',
      hardcoded: 'An email or a UUID is written in the test: take it from a factory (make*) in the fixtures.',
    },
  },
  create(context) {
    if (!context.filename.endsWith('.test.ts')) return {};
    const { sourceCode } = context;
    const reportText = (node: Rule.Node, text: string): void => {
      if ((EMAIL.test(text) || UUID.test(text)) && !isExempt(sourceCode.getAncestors(node))) {
        context.report({ node, messageId: 'hardcoded' });
      }
    };
    return {
      ObjectExpression(node): void {
        const fields = ownFields(node);
        const ancestors = sourceCode.getAncestors(node);
        if (fields < FIELDS || ancestors.some((outer) => ownFields(outer) >= FIELDS) || isExempt(ancestors)) return;
        context.report({ node, messageId: 'inline', data: { fields: String(fields) } });
      },
      Literal(node): void {
        if (typeof node.value === 'string') reportText(node, node.value);
      },
      TemplateElement(node): void {
        reportText(node, node.value.raw);
      },
    };
  },
};
