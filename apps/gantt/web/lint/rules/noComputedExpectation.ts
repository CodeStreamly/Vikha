// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-computed-expectation`: an expected value is stated, never computed the way the code computes it.
 *
 * @remarks
 * The shape caught is the input folded again: the expected argument of `assert.equal`, `strictEqual`, `deepEqual`,
 * `deepStrictEqual` or `partialDeepStrictEqual` (on `assert` or `t.assert`) applies `reduce`, `reduceRight`, `map`,
 * `filter`, `flatMap` or `sort` to a value the call under test also received, directly or through a local binding.
 * Such a test compares the code to a copy of itself and passes however wrong both are; the fix is a literal.
 *
 * Not caught, each being a real expectation: a fold over a value the code never received; a fold whose binding is
 * also pinned to a literal in the same test (`assert.equal(expected, 15)`); an actual side that calls no function
 * of the code (only methods, or the fixture builders `create*`, `make*`, `build*`, `fake*`); the negated asserts,
 * which can only fail when wrong.
 */
import type { Rule, SourceCode } from 'eslint';
import { forEachCall, isAssertion, memberName, type Call, type EsNode } from '../syntax.ts';

/** The asserts that compare an actual value with an expected one. */
const VALUE_ASSERTS = new Set(['equal', 'strictEqual', 'deepEqual', 'deepStrictEqual', 'partialDeepStrictEqual']);

/** The array methods that fold an input into a result. */
const FOLDS = new Set(['reduce', 'reduceRight', 'map', 'filter', 'flatMap', 'sort']);

/** A fixture builder's name: test data, never the code under test. */
const FIXTURE = /^(?:create|make|build|fake)[A-Z]/;

/** An argument of a call. */
type Argument = Call['arguments'][number];

/** Whether an argument is there and is a value, not a spread. */
function isValue(argument: Argument | undefined): argument is Exclude<Argument, { type: 'SpreadElement' }> {
  return argument !== undefined && argument.type !== 'SpreadElement';
}

/** The actual and the expected argument of a value assert, or null when the call is not one. */
function compared(call: Call): readonly [EsNode, EsNode] | null {
  const [actual, expected] = call.arguments;
  if (!VALUE_ASSERTS.has(memberName(call.callee) ?? '') || !isAssertion(call)) return null;
  return isValue(actual) && isValue(expected) ? [actual, expected] : null;
}

/** The value a `const` or `let` binding was given, for an identifier; anything else as it is. */
function resolved(sourceCode: SourceCode, node: EsNode): EsNode {
  if (node.type !== 'Identifier') return node;
  const reference = sourceCode.getScope(node).references.find((ref) => ref.identifier === node);
  const definition = reference?.resolved?.defs[0];
  return definition?.node.type === 'VariableDeclarator' && definition.node.init ? definition.node.init : node;
}

/** The source text of every argument the code under test received, or none when the actual side calls no code. */
function inputs(sourceCode: SourceCode, actual: EsNode): Set<string> {
  const calls: Call[] = [];
  forEachCall(sourceCode, actual, (call) => calls.push(call));
  const hasCodeCall = calls.some(({ callee }) => callee.type === 'Identifier' && !FIXTURE.test(callee.name));
  return new Set(
    hasCodeCall ? calls.flatMap((call) => call.arguments.map((argument) => sourceCode.getText(argument))) : [],
  );
}

/** Whether the expected binding is also pinned to a literal by a value assert in the same test function. */
function pinned(sourceCode: SourceCode, expected: EsNode): boolean {
  if (expected.type !== 'Identifier') return false;
  const scope = sourceCode
    .getAncestors(expected)
    .filter((node) => node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression')
    .at(-1);
  if (scope === undefined) return false;
  let isFound = false;
  forEachCall(sourceCode, scope, (call) => {
    const pair = compared(call);
    if (pair?.[0].type === 'Identifier' && pair[0].name === expected.name && pair[1].type === 'Literal') {
      isFound = true;
    }
  });
  return isFound;
}

/** The rule module. */
export const noComputedExpectation: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'An expected value is stated, never computed the way the code under test computes it.' },
    schema: [],
    messages: {
      refolded:
        'The expected value folds `{{input}}` with .{{method}}(), the input the code under test received: the test ' +
        'compares the code with a copy of itself. State the expected value as a literal.',
    },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      CallExpression(call): void {
        const pair = compared(call);
        if (pair === null || pinned(sourceCode, pair[1])) return;
        const received = inputs(sourceCode, pair[0]);
        forEachCall(sourceCode, resolved(sourceCode, pair[1]), (fold) => {
          const method = memberName(fold.callee);
          if (method === null || !FOLDS.has(method) || fold.callee.type !== 'MemberExpression') return;
          const input = sourceCode.getText(fold.callee.object);
          if (received.has(input)) context.report({ node: pair[1], messageId: 'refolded', data: { input, method } });
        });
      },
    };
  },
};
