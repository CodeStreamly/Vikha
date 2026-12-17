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
import { problemRule } from '../problemRule.ts';
import { isAssertion, testBody, testKind } from '../syntax.ts';
import { walkTests } from '../testWalk.ts';

/** What a test was found to hold so far: an assertion of its own, or a subtest. */
interface Found {
  asserts: boolean;
  groups: boolean;
}

/** The rule module. */
export const noAssertionlessTest: Rule.RuleModule = problemRule(
  'Every test reaches at least one assertion.',
  {
    none:
      'This test asserts nothing, so it can only pass: call assert, t.assert or an assert*/expect* helper, or ' +
      'mark it test.todo if it is not written yet.',
  },
  (context) => {
    return walkTests<Found>({
      opens: (call) => testKind(call) === 'test' && testBody(call) !== null,
      fresh: () => ({ asserts: false, groups: false }),
      meets: (found, call, isSubtest) => {
        found.asserts ||= isAssertion(call);
        found.groups ||= isSubtest;
      },
      closes: (found, call) => {
        if (!found.asserts && !found.groups) context.report({ node: call.callee, messageId: 'none' });
      },
    });
  },
);
