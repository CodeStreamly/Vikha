// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The bodies the check of a copy brought back sends (`scripts/checks/copy_state.py`, `copy-back.yml`) are ones this
 * server takes: both read one file, so a change of a body's shape is red here and not first on GitHub.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'vitest';
import { z } from 'zod';
import { foundUp } from '../../src/infrastructure/files.ts';
import { whoEnters } from '../../src/interface/bodies.ts';
import { costSave } from '../../src/interface/costBodies.ts';
import { workspaceAdd, workspaceSave } from '../../src/interface/workspaceBodies.ts';

/** The bodies by what they send; the script puts its own names, title, id and token in place of the texts there. */
const SENT = z
  .strictObject({ entry: z.json(), making: z.json(), procurement: z.json(), settings: z.json() })
  .parse(JSON.parse(readFileSync(foundUp('scripts/checks/copy_state_bodies.json', import.meta.dirname), 'utf8')));

test('the entry by name the copy-back check sends is taken', () => {
  assert.deepEqual({ name: whoEnters(JSON.stringify(SENT.entry)) }, SENT.entry);
});

test('a workspace as the check makes it, by its name and what it starts from, is taken as sent', () => {
  const { name, start } = workspaceAdd(JSON.stringify(SENT.making));
  assert.deepEqual({ name, start }, SENT.making);
});

test('the procurement and the settings the check sends are taken as sent: no part missing, dropped or filled in', () => {
  const [cost, change] = costSave(JSON.stringify(SENT.procurement));
  const [workspace, why] = workspaceSave(JSON.stringify(SENT.settings));
  const sent = { procurement: SENT.procurement, settings: SENT.settings };
  assert.deepEqual({ procurement: { cost, change }, settings: { workspace, why } }, sent);
});
