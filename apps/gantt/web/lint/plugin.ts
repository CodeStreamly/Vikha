// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The ESLint plugin `vikha`: the repository's own rules on comments, tests, errors, sizes and names.
 *
 * @remarks
 * What each rule holds is in its module; which files each applies to is in `docs.ts`, and why, in
 * `.claude/rules/code-documentation.md`.
 */
import type { ESLint } from 'eslint';
import { fileName } from './rules/fileName.ts';
import { layerNames } from './rules/layerNames.ts';
import { maxTestLines } from './rules/maxTestLines.ts';
import { noAssertionlessTest } from './rules/noAssertionlessTest.ts';
import { noCommentInTest } from './rules/noCommentInTest.ts';
import { noComputedExpectation } from './rules/noComputedExpectation.ts';
import { noConditionalAssertion } from './rules/noConditionalAssertion.ts';
import { noDuplicateTitle } from './rules/noDuplicateTitle.ts';
import { noFixedDelay } from './rules/noFixedDelay.ts';
import { noInlineTestData } from './rules/noInlineTestData.ts';
import { noSkippedTest } from './rules/noSkippedTest.ts';
import { noSwallowedError } from './rules/noSwallowedError.ts';
import { noTicketKey } from './rules/noTicketKey.ts';
import { noWeakAssertion } from './rules/noWeakAssertion.ts';
import { onlyTsdocComments } from './rules/onlyTsdocComments.ts';
import { testFileHeader } from './rules/testFileHeader.ts';

/** The plugin, registered as `vikha` (its rules are `vikha/<name>`). */
export const vikha: ESLint.Plugin = {
  meta: { name: 'vikha' },
  rules: {
    'only-tsdoc-comments': onlyTsdocComments,
    'no-ticket-key': noTicketKey,
    'test-file-header': testFileHeader,
    'no-comment-in-test': noCommentInTest,
    'no-assertionless-test': noAssertionlessTest,
    'no-computed-expectation': noComputedExpectation,
    'no-inline-test-data': noInlineTestData,
    'no-skipped-test': noSkippedTest,
    'no-conditional-assertion': noConditionalAssertion,
    'no-duplicate-title': noDuplicateTitle,
    'no-weak-assertion': noWeakAssertion,
    'no-fixed-delay': noFixedDelay,
    'no-swallowed-error': noSwallowedError,
    'max-test-lines': maxTestLines,
    'file-name': fileName,
    'layer-names': layerNames,
  },
};
