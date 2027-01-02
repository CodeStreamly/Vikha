// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * A temporary folder for each run of the tests, taken away with all that they made in it.
 *
 * @remarks
 * Vitest calls it once, before it makes the workers, which get the environment as it is then (`globalSetup`): what a test
 * makes under `tmpdir()` lies in the run's own folder, so no test removes it by itself.
 */
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** How long the folder of a run that was stopped before its end is left, in milliseconds: no run lasts a day. */
const LEFT_MS = 24 * 60 * 60 * 1000;

/** Make the run's folder the temporary one, clear what stopped runs left, and give back how the run ends. */
export default function ownFolder(): () => void {
  const machine = process.env['TMPDIR'];
  const runs = join(tmpdir(), 'vikha-tests');
  mkdirSync(runs, { recursive: true });
  for (const name of readdirSync(runs)) {
    const run = join(runs, name);
    const made = statSync(run, { throwIfNoEntry: false })?.mtimeMs ?? Date.now();
    if (Date.now() - made > LEFT_MS) rmSync(run, { recursive: true, force: true });
  }
  const own = mkdtempSync(join(runs, 'run-'));
  process.env['TMPDIR'] = own;
  return () => {
    if (machine === undefined) delete process.env['TMPDIR'];
    else process.env['TMPDIR'] = machine;
    rmSync(own, { recursive: true, force: true });
  };
}
