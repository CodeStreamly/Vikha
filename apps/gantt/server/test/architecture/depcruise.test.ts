// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The server's dependency rules each refuse a violation planted in a small server built for the test.
 *
 * @remarks
 * The planted server lives in a temporary folder with the server's `tsconfig.json` and a configuration that extends the
 * server's own `.dependency-cruiser.cjs` (and so dependency-cruiser's recommended-strict preset); its `node_modules`
 * points at the server's, so npm packages resolve as they do here, and its `package.json` names each kind of
 * dependency. The command is the one the stage runs, with a JSON report: a whole process of its own, so the test waits
 * for it as long as the tests that run every migration do.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'vitest';
import { z } from 'zod';

/** The server's folder, where its configuration and its `node_modules` are. */
const SERVER = new URL('../..', import.meta.url).pathname;

/** The planted server: each file, and what it imports. */
function makePlantedServer(): Record<string, string> {
  return {
    'src/main.ts': "import { run } from './wiring.ts';\nrun();\n",
    'src/wiring.ts':
      "import { Store } from './infrastructure/store.ts';\nexport const run = (): Store => new Store();\n",
    'src/application/ports.ts': 'export interface Port {\n  read(): string;\n}\n',
    'src/infrastructure/store.ts':
      "import type { Port } from '../application/ports.ts';\nexport class Store implements Port {\n  read(): string {\n    return '';\n  }\n}\n",
    'src/application/unreached.ts': 'export const useCase = (): number => 1;\n',
    'src/domain/unreached.ts': 'export const rule = (): number => 1;\n',
    'src/infrastructure/unwired.ts': 'export class Loose {}\n',
    'src/interface/answers.ts':
      "import { helper } from '../../test/shared.test.ts';\nimport { describe } from 'vitest';\nimport { z } from 'zod';\nimport { Hono } from 'hono';\nimport punycode from 'punycode';\nexport const parts = [helper, describe, z, Hono, punycode];\n",
    'test/shared.test.ts': 'export const helper = 1;\n',
    'package.json': JSON.stringify({
      name: 'planted',
      type: 'module',
      devDependencies: { vitest: '*' },
      optionalDependencies: { zod: '*' },
      peerDependencies: { hono: '*' },
    }),
  };
}

/** The part of the JSON report this test reads: each violation's rule and module. */
const REPORT = z.object({
  summary: z.object({ violations: z.array(z.object({ rule: z.object({ name: z.string() }), from: z.string() })) }),
});

/** Each rule the server's configuration finds broken in the planted server, with the module that breaks it. */
function brokenRules(): string[] {
  const root = mkdtempSync(join(tmpdir(), 'vikha-cruise-'));
  for (const [file, text] of Object.entries(makePlantedServer())) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  symlinkSync(join(SERVER, 'node_modules'), join(root, 'node_modules'));
  copyFileSync(join(SERVER, 'tsconfig.json'), join(root, 'tsconfig.json'));
  writeFileSync(
    join(root, '.dependency-cruiser.cjs'),
    `module.exports = { extends: '${SERVER}.dependency-cruiser.cjs' };`,
  );
  const bin = join(SERVER, 'node_modules/dependency-cruiser/bin/dependency-cruiser.mjs');
  const run = spawnSync(process.execPath, [bin, '-T', 'json', '--config', '.dependency-cruiser.cjs', 'src', 'test'], {
    cwd: root,
    encoding: 'utf8',
  });
  rmSync(root, { recursive: true });
  const report = REPORT.parse(JSON.parse(run.stdout));
  return [...new Set(report.summary.violations.map(({ rule, from }) => `${rule.name} ${from}`))].sort();
}

test('each dependency rule refuses the violation planted for it, and an unreached module is an orphan too', () => {
  assert.deepEqual(brokenRules(), [
    'adapter-implements-a-port src/infrastructure/unwired.ts',
    'no-deprecated-core src/interface/answers.ts',
    'no-orphans src/application/unreached.ts',
    'no-orphans src/domain/unreached.ts',
    'no-orphans src/infrastructure/unwired.ts',
    'no-unreached-adapter src/infrastructure/unwired.ts',
    'no-unreached-domain src/domain/unreached.ts',
    'no-unreached-use-case src/application/unreached.ts',
    'not-to-dev-dep src/interface/answers.ts',
    'not-to-spec src/interface/answers.ts',
    'not-to-test src/interface/answers.ts',
    'optional-deps-used src/interface/answers.ts',
    'peer-deps-used src/interface/answers.ts',
    'test-runs-product-code test/shared.test.ts',
  ]);
}, 120_000);
