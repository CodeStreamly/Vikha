// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-assertionless-test`: every test reaches at least one assertion.
 *
 * @remarks
 * A test that asserts nothing can only pass, so a green run would prove nothing. A test asserts when its function
 * calls `assert(...)`, `assert.*(...)`, `t.assert.*(...)` or a helper named `assert*` or `expect*`, at any depth but
 * not inside a subtest, which answers for itself. A test whose only work is to run subtests is a group and passes;
 * `test.skip` and its placeholder sibling are not run and pass too.
 */
import type { Rule } from 'eslint';
import { isAssertion, testBody, testKind, type Call } from '../syntax.ts';

/** A test whose function is being walked, and what was found in it so far. */
interface OpenTest {
  readonly call: Call;
  asserts: boolean;
  groups: boolean;
}

/** The rule module. */
export const noAssertionlessTest: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: { description: 'Every test reaches at least one assertion.' },
    schema: [],
    messages: {
      none:
        'This test asserts nothing, so it can only pass: call assert, t.assert or an assert*/expect* helper, or ' +
        'mark it test.todo if it is not written yet.',
    },
  },
  create(context) {
    const open: OpenTest[] = [];
    return {
      CallExpression(call): void {
        const inner = open.at(-1);
        if (inner !== undefined && isAssertion(call)) inner.asserts = true;
        if (testKind(call) !== 'test' || testBody(call) === null) return;
        if (inner !== undefined) inner.groups = true;
        open.push({ call, asserts: false, groups: false });
      },
      'CallExpression:exit'(call: Call): void {
        const inner = open.at(-1);
        if (inner?.call !== call) return;
        open.pop();
        if (!inner.asserts && !inner.groups) context.report({ node: call.callee, messageId: 'none' });
      },
    };
  },
};
