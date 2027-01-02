// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The ESLint blocks the page and the plugin share: type-checked TypeScript, and the comment rules.
 *
 * @remarks
 * Each block is a function of the files it covers, so the page (`config.ts`) and the plugin
 * (`plugins/vikha-time/eslint.config.mjs`) apply the same rules to their own folders. What the comment rules hold and
 * why is `.claude/rules/code-documentation/`; the two change together.
 */
import comments from '@eslint-community/eslint-plugin-eslint-comments';
import js from '@eslint/js';
import type { Linter } from 'eslint';
import { defineConfig } from 'eslint/config';
import jsdoc from 'eslint-plugin-jsdoc';
import tsdoc from 'eslint-plugin-tsdoc';
import tseslint from 'typescript-eslint';
import { vikha } from './plugin.ts';

/** Our own block tags, declared in the root `tsdoc.json` as well. */
const CUSTOM_TAGS = ['knownIssue', 'invariant', 'security', 'perf'];

/** The words of an unfinished-work marker, refused in any comment. */
const MARKERS = ['todo', 'fixme', 'xxx', 'hack', 'tbd', 'wip'];

/**
 * A summary of one sentence: everything before the first tag.
 *
 * @remarks
 * A `.`, `!` or `?` followed by whitespace and then a capital, a backtick, a digit, a double quote or `**` ends a
 * sentence, and so does a blank line. Not after `e.g`, `i.e`, `vs`, `etc`, `cf` or `incl`, not right after another dot
 * (a range, an ellipsis), and not inside a code span or a double-quoted phrase.
 */
const ONE_SENTENCE =
  '^(?:`[^`]*`|"[^"]*"|(?!(?<!\\b(?:e\\.g|i\\.e|vs|etc|cf|incl))(?<!\\.)[.!?]\\s+(?:[A-Z`\\d"]|\\*\\*)|\\n\\s*\\n)[^`])*$';

/** The plugins the comment rules come from. */
const PLUGINS = { vikha, jsdoc, tsdoc, '@eslint-community/eslint-comments': comments };

/** The tags refused with a reason: the signature already carries what they would say. */
const SETTINGS = {
  jsdoc: {
    mode: 'typescript',
    tagNamePreference: {
      param: { message: 'No @param: the signature says it; describe the intent in the summary or under @remarks.' },
      returns: { message: 'No @returns: the signature says it; describe the intent in the summary or under @remarks.' },
    },
  },
};

/** What every comment in our code holds, source, test or config alike. */
const COMMENT_RULES: Linter.RulesRecord = {
  'vikha/only-tsdoc-comments': 'error',
  'vikha/no-ticket-key': 'error',
  'no-warning-comments': ['error', { terms: MARKERS, location: 'anywhere' }],
  '@eslint-community/eslint-comments/no-use': ['error', { allow: [] }],
  'tsdoc/syntax': 'error',
  'jsdoc/check-tag-names': ['error', { definedTags: [...CUSTOM_TAGS, 'remarks'] }],
  'jsdoc/require-description': ['error', { contexts: ['any'] }],
  'jsdoc/no-blank-blocks': 'error',
  'jsdoc/tag-lines': ['error', 'any', { startLines: 1 }],
  'jsdoc/no-undefined-types': ['error', { disableReporting: true }],
  'jsdoc/match-description': [
    'error',
    {
      mainDescription: {
        match: ONE_SENTENCE,
        message: 'The summary is one sentence: move the rest under @remarks (.claude/rules/code-documentation/).',
      },
      contexts: ['any'],
    },
  ],
};

/** Every export is documented: functions, classes, interfaces, types, enums and consts, arrow functions included. */
const DOCUMENTED_EXPORTS: Linter.RulesRecord = {
  'jsdoc/require-jsdoc': [
    'error',
    {
      publicOnly: true,
      require: {
        FunctionDeclaration: true,
        ClassDeclaration: true,
        MethodDefinition: false,
        ArrowFunctionExpression: false,
        FunctionExpression: false,
      },
      contexts: [
        'TSInterfaceDeclaration',
        'TSTypeAliasDeclaration',
        'TSEnumDeclaration',
        'ExportNamedDeclaration > VariableDeclaration',
      ],
      checkConstructors: false,
      enableFixer: false,
    },
  ],
};

/** TypeScript checked with its types, as strict as typescript-eslint gets, no error swallowed, for one tsconfig's files. */
export function typeChecked(tsconfigRootDir: string): Linter.Config[] {
  return defineConfig(
    js.configs.recommended,
    tseslint.configs.strictTypeChecked,
    tseslint.configs.stylisticTypeChecked,
    {
      languageOptions: { parserOptions: { projectService: true, tsconfigRootDir } },
      rules: {
        '@typescript-eslint/explicit-function-return-type': ['error', { allowExpressions: true }],
        '@typescript-eslint/explicit-module-boundary-types': 'error',
        '@typescript-eslint/consistent-type-imports': 'error',
        '@typescript-eslint/no-import-type-side-effects': 'error',
        '@typescript-eslint/switch-exhaustiveness-check': 'error',
        '@typescript-eslint/no-floating-promises': 'error',
        '@typescript-eslint/no-misused-promises': 'error',
        '@typescript-eslint/only-throw-error': 'error',
        '@typescript-eslint/prefer-promise-reject-errors': 'error',
        '@typescript-eslint/use-unknown-in-catch-callback-variable': 'error',
        eqeqeq: 'error',
        'no-console': 'error',
      },
    },
    { plugins: { vikha }, rules: { 'vikha/no-swallowed-error': 'error' } },
  );
}

/**
 * The rules of tests on top of the source rules: one header per file, nothing inside a test, real assertions.
 *
 * @remarks
 * The mark of a known bug stands above its test alone: the test's name is its summary.
 */
const TEST_RULES: Linter.RulesRecord = {
  'jsdoc/require-description': ['error', { contexts: ['any'], exemptedBy: ['inheritdoc', 'knownIssue'] }],
  'vikha/test-file-header': 'error',
  'vikha/no-comment-in-test': 'error',
  'vikha/no-assertionless-test': 'error',
  'vikha/no-computed-expectation': 'error',
  'vikha/no-inline-test-data': 'error',
  'vikha/no-skipped-test': 'error',
  'vikha/no-conditional-assertion': 'error',
  'vikha/no-duplicate-title': 'error',
  'vikha/no-weak-assertion': 'error',
  'vikha/no-fixed-delay': 'error',
};

/** One block of comment rules over some files. */
function commentBlock(files: string[], rules: Linter.RulesRecord): Linter.Config {
  return { files, plugins: PLUGINS, settings: SETTINGS, rules };
}

/** Source code: only TSDoc blocks, and every export documented. */
export function sourceDocs(files: string[]): Linter.Config[] {
  return [commentBlock(files, { ...COMMENT_RULES, ...DOCUMENTED_EXPORTS })];
}

/** Tests: the source rules, one header block per file, nothing inside a test, and every test asserts a stated value. */
export function testDocs(files: string[]): Linter.Config[] {
  return [commentBlock(files, { ...COMMENT_RULES, ...DOCUMENTED_EXPORTS, ...TEST_RULES })];
}

/** JavaScript config files (no types to check): only TSDoc blocks. */
export function configDocs(files: string[]): Linter.Config[] {
  return defineConfig({ ...commentBlock(files, COMMENT_RULES), extends: [tseslint.configs.disableTypeChecked] });
}
