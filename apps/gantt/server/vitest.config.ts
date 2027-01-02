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
 *
 * The files of one worker share the modules they load (`isolate: false`), so the program is read once in a worker and
 * not once in a file. A file that puts something else in a module's place is found by that and run apart, and a file that
 * leaves the process changed for the next one fails (`test/leftBehind.ts`).
 */
import { execFileSync } from 'node:child_process';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type ViteUserConfig } from 'vitest/config';
import { z } from 'zod';
import { replacesModule } from './test/replacing.ts';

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

/** Every test file. */
const EVERY = ['test/**/*.test.ts'];

/** The test files that put something else in a module's place: each gets modules of its own. */
const apart = globSync(EVERY, { cwd: import.meta.dirname }).filter((file) =>
  replacesModule(readFileSync(join(import.meta.dirname, file), 'utf8')),
);

/**
 * How the files are grouped: those that share their modules, and those run apart.
 *
 * @remarks
 * A mutation run (Stryker names its workers in `STRYKER_MUTATOR_WORKER`) has one group, every file with modules of its
 * own: it learns which test reaches a line, and a module read once is seen by the first file alone.
 */
const grouped: ViteUserConfig['test'] =
  process.env['STRYKER_MUTATOR_WORKER'] === undefined
    ? {
        projects: [
          {
            test: {
              ...{ name: 'shared', include: EVERY, exclude: apart, isolate: false },
              setupFiles: [new URL('./test/leftBehind.ts', import.meta.url).pathname],
            },
          },
          { test: { name: 'apart', include: apart, isolate: true } },
        ],
      }
    : { include: EVERY };

export default defineConfig({
  test: {
    ...grouped,
    sequence: { shuffle: true },
    globalSetup: [join(import.meta.dirname, 'test/ownFolder.ts')],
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
