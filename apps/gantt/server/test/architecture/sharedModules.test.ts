// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The test files of one worker share the modules they load; the files that put something else in a module's place are
 * run apart, and so is every file of a mutation run.
 *
 * @remarks
 * A shared module is read once in a worker, so what a helper does as it is read reaches only the first file that
 * imports it: a spy is taken back when that file ends, a hook belongs to that file alone.
 */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { afterEach, test, vi } from 'vitest';
import { z } from 'zod';
import { replacesModule } from '../replacing.ts';

/** Every test file, from the package's folder. */
const EVERY = 'test/**/*.test.ts';

/** The files a config of Vitest names, with all else it says of them. */
const GROUP = z.looseObject({ include: z.array(z.string()).optional() });

/** The server's config, as far as it groups the files. */
const CONFIG = z.object({
  default: z.object({ test: GROUP.extend({ projects: z.array(z.object({ test: GROUP })).optional() }) }),
});

/** What the server's config says when Stryker's worker of this number reads it, or nobody's. */
async function groupsFor(worker: string | undefined): Promise<z.infer<typeof CONFIG>['default']['test']> {
  vi.stubEnv('STRYKER_MUTATOR_WORKER', worker);
  const config = new URL(`../../vitest.config.ts?worker=${String(worker)}`, import.meta.url);
  return CONFIG.parse(await import(config.href)).default.test;
}

/** The lines of these files that match, each with its file. */
function linesLike(files: readonly string[], like: (line: string) => boolean): string[] {
  return files.flatMap((file) =>
    readFileSync(file, 'utf8')
      .split('\n')
      .filter(like)
      .map((line) => `${file}: ${line}`),
  );
}

afterEach(() => {
  vi.unstubAllEnvs();
});

/** What the files that share their modules are each followed by: the check that they leave nothing. */
const LEFT_BEHIND = new URL('../leftBehind.ts', import.meta.url).pathname;

test('AC1: the files that replace a module are run apart, all the others share what their worker has loaded', async () => {
  const replacing = globSync(EVERY).filter((file) => replacesModule(readFileSync(file, 'utf8')));
  const { include, projects } = await groupsFor(undefined);
  assert.deepEqual(
    { include, groups: projects?.map(({ test: group }) => group) },
    {
      include: undefined,
      groups: [
        { name: 'shared', include: [EVERY], exclude: replacing, isolate: false, setupFiles: [LEFT_BEHIND] },
        { name: 'apart', include: replacing, isolate: true },
      ],
    },
  );
});

test('a file that replaces what it loads is found by that, whatever its name', async () => {
  const { projects } = await groupsFor(undefined);
  assert.equal(projects?.[1]?.test.include?.includes('test/unit/trackerReached.test.ts'), true);
});

/** Every way to write the call that Vitest's own docs or types give, by each name of its helper. */
const SPELLINGS = ['vi', 'vitest'].flatMap((by) =>
  ['mock', 'doMock'].flatMap((how) => [
    `${by}.${how}('./http.ts')`,
    `${by}.${how}(import('./http.ts'))`,
    `${by}.${how}<typeof import('./http.ts')>('./http.ts')`,
    `${by}\n  .${how}('./http.ts')`,
  ]),
);

test('a file is found by every spelling of the call, and by no other call of Vitest', () => {
  const others = ['vi.mocked(sent)', "vi.spyOn(console, 'log')", 'vi.mockObject(sent)', 'vi.restoreAllMocks()'];
  assert.deepEqual([SPELLINGS.filter((text) => !replacesModule(text)), others.filter(replacesModule)], [[], []]);
});

/** Vitest's helper by a name the search does not know. */
const renamed = vi;

test('a call the search does not find is refused as it is made, but in a mutation run, where no file shares', async () => {
  const replaced = await Promise.allSettled([
    Promise.resolve().then(() => {
      renamed.mock('./nowhere.ts');
    }),
    Promise.resolve().then(() => renamed.doMock('./nowhere.ts')),
  ]);
  const expected = process.env['STRYKER_MUTATOR_WORKER'] === undefined ? 'rejected' : 'fulfilled';
  assert.deepEqual(
    replaced.map(({ status }) => status),
    [expected, expected],
  );
});

test('a mutation run has one group, every file of it with modules of its own', async () => {
  const whole = await groupsFor('0');
  assert.deepEqual([whole.include, whole['isolate'], whole.projects], [[EVERY], undefined, undefined]);
});

/** A line of a helper that spies, stubs or hooks as the helper is read. */
const AT_ONCE = /^(?:(?:export )?const .+ = )?(?:(?:vi|vitest)\.\w+|beforeAll|beforeEach|afterAll|afterEach)\(/u;

test('no helper but the one read before each file replaces, spies on or hooks anything as it is read: only the first file would have it', () => {
  const helpers = globSync('test/**/*.ts', { exclude: [EVERY, 'test/leftBehind.ts'] });
  assert.deepEqual(
    linesLike(helpers, (line) => replacesModule(line) || AT_ONCE.test(line)),
    [],
  );
});
