// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The seed of every property test in the shared domain's and the server's runs, set before the tests load (Vitest's
 * `setupFiles` in both configs).
 *
 * @remarks
 * A mutation run (Stryker names its workers in `STRYKER_MUTATOR_WORKER`) uses one fixed seed, so a mutant is killed or
 * survives the same way on every run; any other run takes `VIKHA_PROPERTY_SEED` when set, else a fresh one. The seed
 * is printed by each test file's worker (and fast-check names it in a failure), so a failure found by chance is repeated
 * with `VIKHA_PROPERTY_SEED=<seed>`.
 */
import { fc } from '@fast-check/vitest';

/** The seed a mutation run always uses. */
const MUTATION_SEED = 20_261_217;

const given = process.env['VIKHA_PROPERTY_SEED'];
const seed =
  process.env['STRYKER_MUTATOR_WORKER'] === undefined
    ? given === undefined
      ? Date.now() % 2 ** 31
      : Number(given)
    : MUTATION_SEED;
fc.configureGlobal({ seed });
process.stdout.write(`property tests: seed ${String(seed)}\n`);
