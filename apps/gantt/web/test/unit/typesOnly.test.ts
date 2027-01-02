// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The modules that hold only types, each loaded and held to having nothing to run.
 *
 * @remarks
 * Every import of such a module is erased with its types, so nobody loads it, and the coverage report counts a file
 * nobody loaded at zero. The day code is added to one of them its test here fails: that file then leaves this list and
 * takes tests of its own.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as changePorts from '../../src/application/changePorts.ts';
import * as personCards from '../../src/application/personCards.ts';
import * as savingStores from '../../src/application/savingStores.ts';
import * as teamPorts from '../../src/application/teamPorts.ts';
import * as trackerPorts from '../../src/application/trackerPorts.ts';
import * as host from '../../src/presentation/host.ts';

/** Each module by its path in the page's source. */
const MODULES: readonly [string, object][] = [
  ['application/changePorts.ts', changePorts],
  ['application/personCards.ts', personCards],
  ['application/savingStores.ts', savingStores],
  ['application/teamPorts.ts', teamPorts],
  ['application/trackerPorts.ts', trackerPorts],
  ['presentation/host.ts', host],
];

for (const [path, module] of MODULES) {
  void test(`${path} holds only types: loaded, it gives nothing to run`, () => {
    assert.deepEqual(Object.keys(module), []);
  });
}
