// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The rule `vikha/no-weak-assertion`: a test does not rest on a truthiness check or a snapshot alone.
 *
 * @remarks
 * `assert(x)`, `assert.ok(x)`, `expect(x).toBeTruthy()` or `toBeDefined()` pass for almost any value, a snapshot
 * passes for whatever the code gave the first time, and an `expect` with no matcher checks nothing: none of them
 * states the value the rule gives. They may guard the comparison that matters, so a test is reported only when every assertion of its own is one of them;
 * a subtest answers for itself, and a test with no assertion is `no-assertionless-test`'s.
 */
import type { Rule } from 'eslint';
import { problemRule } from '../problemRule.ts';
import { isAssertion, memberName, testBody, testKind, type Call } from '../syntax.ts';
import { walkTests } from '../testWalk.ts';

/** The members of `assert` that check only truthiness, or take a snapshot. */
const WEAK_MEMBERS = new Set(['ok', 'snapshot', 'fileSnapshot']);

/** The matchers of `expect` that check only truthiness or presence, or take a snapshot. */
const WEAK_MATCHERS = new Set([
  'toBeTruthy',
  'toBeFalsy',
  'toBeDefined',
  'toMatchSnapshot',
  'toMatchInlineSnapshot',
  'toMatchFileSnapshot',
]);

/** The assertions of a test's own found so far, weak and strong. */
interface Counted {
  weak: number;
  strong: number;
}

/** Whether an assertion only checks truthiness or takes a snapshot. */
function isWeak(call: Rule.Node & Call): boolean {
  const { callee, parent } = call;
  if (callee.type !== 'Identifier') return WEAK_MEMBERS.has(memberName(callee) ?? '');
  const matcher = parent.type === 'MemberExpression' ? memberName(parent) : null;
  return callee.name === 'assert' || (callee.name === 'expect' && (matcher === null || WEAK_MATCHERS.has(matcher)));
}

/** The rule module. */
export const noWeakAssertion: Rule.RuleModule = problemRule(
  'A test does not rest on a truthiness check or a snapshot alone.',
  {
    weak:
      'This test only checks that a value is truthy or matches a snapshot: assert the exact value with ' +
      'assert.equal, assert.deepEqual or assert.match.',
  },
  (context) => {
    return walkTests<Counted>({
      opens: (call) => testKind(call) !== 'none' && testBody(call) !== null,
      fresh: () => ({ weak: 0, strong: 0 }),
      meets: (counted, call) => {
        if (!isAssertion(call)) return;
        if (isWeak(call)) counted.weak += 1;
        else counted.strong += 1;
      },
      closes: (counted, call) => {
        if (counted.weak > 0 && counted.strong === 0) context.report({ node: call.callee, messageId: 'weak' });
      },
    });
  },
);
