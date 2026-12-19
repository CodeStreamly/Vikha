// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The development server names the command that rebuilds its image when the code imports a package the image lacks.
 *
 * @remarks
 * A package Node cannot find fails with that command, Node's own error kept as its cause (#325); any other failure,
 * and any import that resolves, is left as Node gives it. The last test runs Node itself with the hook loaded first,
 * as compose.yaml does.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import type { ResolveFnOutput, ResolveHookContext } from 'node:module';
import { test } from 'vitest';
import { hintRebuild, REBUILD } from '../../src/staleImage.ts';

const CONTEXT: ResolveHookContext = { conditions: ['node', 'import'], importAttributes: {}, parentURL: undefined };

/** A Node resolver that fails as Node does when nothing is found under that name. */
function notFound(): ResolveFnOutput {
  throw Object.assign(new Error("Cannot find package 'undici'"), { code: 'ERR_MODULE_NOT_FOUND' });
}

/** The message the hook fails with for this specifier, under this resolver; empty when it does not fail. */
function failure(specifier: string, next: () => ResolveFnOutput = notFound): string {
  try {
    hintRebuild(specifier, CONTEXT, next);
    return '';
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

test('a package the image lacks fails with the command that rebuilds the image', () => {
  assert.equal(
    failure('undici'),
    `The package undici is not installed in the development image, which is older than pnpm-lock.yaml: run \`${REBUILD}\``,
  );
  assert.equal(failure('@vikha/missing/sub').startsWith('The package @vikha/missing/sub is not installed'), true);
});

test("node's own error stays the cause of the one that names the rebuild", () => {
  const thrown = ((): unknown => {
    try {
      return hintRebuild('undici', CONTEXT, notFound);
    } catch (error) {
      return error;
    }
  })();
  assert.ok(thrown instanceof Error && thrown.cause instanceof Error);
  assert.equal(thrown.cause.message, "Cannot find package 'undici'");
});

test('a missing file of our own, a built-in or an address keeps the error Node gives', () => {
  const plain = "Cannot find package 'undici'";
  assert.deepEqual(
    ['./gone.ts', '../gone.ts', '/abs/gone.ts', '#internal', 'node:gone', 'file:///gone.ts'].map((name) =>
      failure(name),
    ),
    [plain, plain, plain, plain, plain, plain],
  );
});

test('another failure of a package, and an import that resolves, are left as they are', () => {
  const refused = (): ResolveFnOutput => {
    throw Object.assign(new Error('not exported'), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
  };
  assert.equal(failure('undici', refused), 'not exported');
  assert.deepEqual(
    hintRebuild('undici', CONTEXT, () => ({ url: 'file:///undici/index.js' })),
    { url: 'file:///undici/index.js' },
  );
});

test('node with the hook loaded first stops on a missing package with the command that rebuilds the image', () => {
  const hook = new URL('../../src/staleImage.ts', import.meta.url).pathname;
  const run = spawnSync(
    process.execPath,
    ['--import', hook, '--input-type=module', '--eval', "await import('vikha-never-installed')"],
    { encoding: 'utf8' },
  );
  assert.deepEqual([run.status, run.stderr.includes(`run \`${REBUILD}\``)], [1, true]);
});
