// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A workspace's address changed from its settings (#387): by its owner alone, to one that may be an address. */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { settingsSaved } from '../../src/domain/workspaceChange.ts';
import { makeKeptWorkspace } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeWorkspaceChange, makeWorkspaceSettings, makeSaver } from '../workspaces.ts';

/** The address Acme, owned by Nadia, has after this person's save that asks for this one. */
function addressAfter(asked: string | null, by = makeEmail('nadia')): string {
  const held = makeKeptWorkspace({ settings: { ...makeWorkspaceSettings(), owner: makeEmail('nadia') } });
  const calendar = held.settings.timeOff.calendarId;
  const change = makeWorkspaceChange({ address: asked, token: 'token-2', calendar });
  return settingsSaved(change, by, makeSaver())(held, {}).address;
}

/** What the change was refused with, as a text; empty when it was not. */
function refusalOf(change: () => unknown): string {
  try {
    change();
    return '';
  } catch (error: unknown) {
    return String(error);
  }
}

test('AC1: the owner gives the workspace another address, and a save that gives none, or the same, keeps it', () => {
  assert.deepEqual([addressAfter('lumen'), addressAfter(null), addressAfter('acme')], ['lumen', 'acme', 'acme']);
});

test('AC2: an address that may not be one is refused, naming the rule', () => {
  const refusals = ['Lumen', 'lumen-', '2026', '', 'lumen.works'].map((address) =>
    refusalOf(() => addressAfter(address)),
  );
  const rule =
    'An address is 1 to 63 lowercase Latin letters, digits and dashes, with a letter in it and no dash at an end';
  assert.deepEqual(refusals, Array<string>(5).fill(`RefusedError: ${rule}`));
});

test('AC3: an address kept for Vikha itself is not available, and no more is said', () => {
  assert.throws(() => addressAfter('admin'), {
    name: 'AddressTakenError',
    message: 'This address is not available: choose another',
  });
});

test('AC7: someone who is not the owner gives no other address, and still saves the rest', () => {
  assert.throws(() => addressAfter('lumen', makeEmail()), {
    name: 'NotOwnerError',
    message: "Only the workspace's owner changes its address",
  });
  assert.equal(addressAfter('acme', makeEmail()), 'acme');
});
