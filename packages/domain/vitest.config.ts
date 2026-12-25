// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Vitest for the shared domain: every test, in random order, with every file of `src/` at the domain's floor (`apps/gantt/web/lint/coverage.json`).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

/** The repository's root, as git names it: the same for this package and for a copy of it inside the repository. */
const ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'], {
  cwd: import.meta.dirname,
  encoding: 'utf8',
}).trim();

/**
 * What `apps/gantt/web/lint/coverage.json` holds, under the repository's root.
 *
 * @remarks
 * Found from the root, not by a relative import, so a copy of this package (Stryker's sandbox) reads the same file.
 */
const read: unknown = JSON.parse(readFileSync(join(ROOT, 'apps/gantt/web/lint/coverage.json'), 'utf8'));
if (typeof read !== 'object' || read === null || !('domain' in read) || typeof read.domain !== 'number') {
  throw new Error('apps/gantt/web/lint/coverage.json holds no domain floor');
}

/** The floor every file of the shared domain is held to. */
const floor = read.domain;

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    sequence: { shuffle: true },
    setupFiles: ['test/properties.ts', 'test/inventedSeed.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      reporter: ['text-summary'],
      thresholds: {
        lines: floor,
        branches: floor,
        functions: floor,
        statements: floor,
        perFile: true,
      },
    },
  },
});
