// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The naming rules every TypeScript package shares, held by typescript-eslint's `naming-convention`.
 *
 * @remarks
 * What `.claude/rules/naming.md` says about identifiers: types in PascalCase and an interface never `I…`; values in
 * camelCase, a true constant in UPPER_CASE; a boolean read as a statement (`is`, `has`, `can`, `should`, `did`, `will`);
 * and a word that is no name (`data`, `helper`, `manager`...) refused as a whole name, allowed as a part (`tempDir`).
 * Property names are left as they come: a wire format, a database column or a header is not ours to rename. Our own
 * rules add the file names (`vikha/file-name`) and the names each layer may use (`vikha/layer-names`).
 */
import type { Linter } from 'eslint';
import { defineConfig } from 'eslint/config';
import { vikha } from './plugin.ts';

/** The words that are no name on their own, in camelCase or PascalCase. */
const NOT_A_NAME = {
  regex: '^(?:[Hh]elper|[Uu]til|[Mm]anager|[Dd]ata|[Ii]nfo|[Nn]ew|[Oo]ld|[Ll]egacy|[Tt]emp|[Ff]inal|[Vv]2)$',
  match: false,
};

/** The verbs a boolean starts with, so that it reads as a statement. */
const BOOLEAN_PREFIXES = ['is', 'has', 'can', 'should', 'did', 'will'];

/** The rule's options, the most specific selector winning for each name. */
const NAMES = [
  { selector: 'default', format: ['camelCase'], custom: NOT_A_NAME },
  { selector: 'import', format: ['camelCase', 'PascalCase'] },
  { selector: 'variable', format: ['camelCase', 'UPPER_CASE'], leadingUnderscore: 'allow', custom: NOT_A_NAME },
  { selector: 'variable', types: ['boolean'], format: ['PascalCase'], prefix: BOOLEAN_PREFIXES },
  { selector: 'variable', modifiers: ['destructured'], format: null },
  { selector: 'parameter', format: ['camelCase'], leadingUnderscore: 'allow', custom: NOT_A_NAME },
  { selector: 'typeLike', format: ['PascalCase'], custom: NOT_A_NAME },
  { selector: 'interface', format: ['PascalCase'], custom: { regex: '^I[A-Z]', match: false } },
  { selector: 'enumMember', format: ['PascalCase', 'UPPER_CASE'] },
  { selector: 'typeMethod', format: ['camelCase', 'PascalCase'] },
  { selector: ['objectLiteralProperty', 'typeProperty', 'objectLiteralMethod'], format: null },
];

/** The naming rules over `files`. */
export function naming(files: string[]): Linter.Config[] {
  return defineConfig({
    files,
    plugins: { vikha },
    rules: {
      '@typescript-eslint/naming-convention': ['error', ...NAMES],
      'vikha/file-name': 'error',
      'vikha/layer-names': 'error',
    },
  });
}
