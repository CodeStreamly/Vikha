// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's ESLint configuration, loaded through `eslint.config.mjs`.
 *
 * @remarks
 * As strict as typescript-eslint gets (strictTypeChecked and stylisticTypeChecked), the comment rules of `docs.ts`,
 * the size limits of `size.ts`, and the page's own rules: it draws nothing of its own (only `presentation/` creates
 * elements, and only the design system's components, with no style or markup of its own: `drawing.ts`), reaches the
 * DOM only in `presentation/` and the network only in `infrastructure/`.
 */
import path from 'node:path';
import type { Linter } from 'eslint';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';
import { configDocs, sourceDocs, testDocs, typeChecked } from './docs.ts';
import { DESIGN_SYSTEM_ONLY } from './drawing.ts';
import { naming } from './naming.ts';
import { codeSize, shorterFiles, testSize } from './size.ts';

/** Elements come from the design system, never from the page. */
const DRAWS_NOTHING = {
  selector: "CallExpression[callee.property.name='createElement']",
  message: 'The page draws nothing of its own: every element comes from the design system (presentation/ganttPage.ts).',
};

/** The DOM is reached only in `presentation/`. */
const NO_DOM = {
  selector: "MemberExpression[object.name='document']",
  message: 'The DOM is reached only in presentation/.',
};

/** The page's folder, where its tsconfig is. */
const PAGE = path.dirname(import.meta.dirname);

/** The configuration, every block in the order ESLint applies it. */
export const pageConfig: Linter.Config[] = defineConfig(
  { ignores: ['dist/', 'builder/', '.dependency-cruiser.cjs', '.stryker-tmp/', 'reports/'] },
  typeChecked(PAGE),
  {
    rules: {
      'no-restricted-syntax': ['error', DRAWS_NOTHING, NO_DOM],
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: 'The network is reached only in infrastructure/ (main.ts passes fetch in).' },
      ],
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
      'no-alert': 'error',
    },
  },
  {
    files: ['src/presentation/**/*.ts', 'src/presentation/**/*.tsx'],
    rules: { 'no-restricted-syntax': ['error', ...DESIGN_SYSTEM_ONLY] },
  },
  { files: ['vendor/**/*.mjs', '*.mjs'], extends: [tseslint.configs.disableTypeChecked] },
  {
    files: ['test/**/*.ts'],
    rules: { '@typescript-eslint/explicit-function-return-type': 'off', '@typescript-eslint/require-await': 'off' },
  },
  {
    files: ['src/infrastructure/telemetry/**/*.ts'],
    rules: { 'no-console': ['error', { allow: ['error'] }] },
  },
  sourceDocs(['src/**/*.ts', 'lint/**/*.ts']),
  naming(['**/*.ts']),
  testDocs(['test/**/*.ts']),
  configDocs(['*.mjs']),
  codeSize(['**/*.ts', '**/*.tsx', '**/*.mjs']),
  shorterFiles(['src/presentation/**/*.ts', '**/*.tsx'], 'presentation'),
  testSize(['test/**/*.ts']),
  shorterFiles(['test/fixtures.ts', 'test/**/fixtures*.ts'], 'fixture'),
);

/**
 * The configuration of a TypeScript package beside the page (the server, the shared domain), rooted at its folder.
 *
 * @remarks
 * The page's type-checked rules, comment rules and size limits over the package's `src/`, `test/` and config files;
 * a package adds its own blocks after these.
 */
export function packageConfig(root: string): Linter.Config[] {
  return defineConfig(
    { ignores: ['.stryker-tmp/', 'reports/', 'coverage/', '.dependency-cruiser.cjs'] },
    typeChecked(root),
    sourceDocs(['src/**/*.ts', '*.ts']),
    naming(['src/**/*.ts', 'test/**/*.ts', '*.ts']),
    testDocs(['test/**/*.ts']),
    configDocs(['*.mjs']),
    codeSize(['src/**/*.ts', '*.ts', '*.mjs']),
    testSize(['test/**/*.ts']),
  );
}
