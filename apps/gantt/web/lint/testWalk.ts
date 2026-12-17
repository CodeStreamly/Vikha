// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The walk the assertion rules share: each test's own calls, met while its function is walked, with subtests apart.
 *
 * @remarks
 * A rule says which calls open a test and keeps a state per test; every call met inside the innermost open test is
 * handed to it, the call that opens a subtest included, and the state is judged once the test's call is left.
 */
import type { Rule } from 'eslint';
import type { Call } from './syntax.ts';

/** What a rule does on the walk: which calls open a test, what it keeps of each, and how it judges it. */
interface TestWalk<T> {
  /** Whether this call opens a test whose calls are its own. */
  readonly opens: (call: Call) => boolean;
  /** The state a test starts with. */
  readonly fresh: () => T;
  /** A call met inside the innermost open test, and whether it opens a subtest. */
  readonly meets: (state: T, call: Rule.Node & Call, isSubtest: boolean) => void;
  /** The test's call is left: judge what was kept. */
  readonly closes: (state: T, call: Call) => void;
}

/** The listeners that walk every test of a file for a rule. */
export function walkTests<T>(walk: TestWalk<T>): Rule.RuleListener {
  const open: { readonly call: Call; readonly state: T }[] = [];
  return {
    CallExpression(call): void {
      const inner = open.at(-1);
      const isOpening = walk.opens(call);
      if (inner !== undefined) walk.meets(inner.state, call, isOpening);
      if (isOpening) open.push({ call, state: walk.fresh() });
    },
    'CallExpression:exit'(call: Call): void {
      const inner = open.at(-1);
      if (inner?.call !== call) return;
      open.pop();
      walk.closes(inner.state, call);
    },
  };
}
