// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Vitest for the server: unit, interface, integration (against PostgreSQL), architecture and smoke tests, in random
 * order.
 *
 * @remarks
 * Coverage of `src/` is checked on every run, per file and in total (`.claude/rules/tests/coverage.md`): every file
 * at the floors of `web/lint/coverage.json` (90 % of its lines, statements, functions and branches; every file of
 * `src/domain/` at 100 %, since the domain is pure and a rule there has no excuse to go unrun; every file about sign-in
 * and rights at 100 %, `.claude/rules/security/sign-in-and-rights-are-proved.md`). V8 counts every `??`, `?.` and
 * default value as a branch.
 * The entry point (`src/main.ts`, a few lines that hand the process to `commands.ts`) is proven by the stage `image`
 * (the image starts and answers /health), not counted here.
 */
import { execFileSync } from 'node:child_process';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';
import { z } from 'zod';

/** The repository's root, as git names it: the same for this package and for a copy of it inside the repository. */
const ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'], {
  cwd: import.meta.dirname,
  encoding: 'utf8',
}).trim();

/**
 * The floors every package is held to, read from `apps/gantt/web/lint/coverage.json` under the repository's root.
 *
 * @remarks
 * Found from the root, not by a relative import, so a copy of the server (Stryker's sandbox) reads the same file.
 */
const floors = z
  .object({ file: z.number(), domain: z.number(), strict: z.number() })
  .parse(JSON.parse(readFileSync(join(ROOT, 'apps/gantt/web/lint/coverage.json'), 'utf8')));

/** The names of the files about sign-in and rights, as globs from the package's folder. */
const { patterns } = z
  .object({ patterns: z.array(z.string()) })
  .parse(JSON.parse(readFileSync(join(ROOT, 'apps/gantt/web/lint/mutation.json'), 'utf8')));

/** Each file that carries the tag of a guard: held as those are, whatever its name. */
const tagged = globSync('src/**/*.ts', { cwd: import.meta.dirname }).filter((file) =>
  readFileSync(join(import.meta.dirname, file), 'utf8').includes('@security '),
);

/** The four metrics Vitest measures, each at a floor. */
interface Floors {
  lines: number;
  statements: number;
  functions: number;
  branches: number;
}

/** Every metric at one floor. */
const at = (floor: number): Floors => ({ lines: floor, statements: floor, functions: floor, branches: floor });

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    sequence: { shuffle: true },
    setupFiles: [join(ROOT, 'packages/domain/test/properties.ts'), join(ROOT, 'packages/domain/test/inventedSeed.ts')],
    testTimeout: 20_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/main.ts'],
      reporter: ['text-summary'],
      thresholds: {
        ...at(floors.file),
        perFile: at(floors.file),
        'src/domain/**': { ...at(floors.domain), perFile: true },
        ...Object.fromEntries([...patterns, ...tagged].map((file) => [file, { ...at(floors.strict), perFile: true }])),
      },
    },
  },
});
