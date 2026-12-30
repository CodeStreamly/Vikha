// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The page's factories of connected AI clients: each one's defaults written out, a fresh object on every call. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { makeAway, makeConnection, makeConsentAsk, makeWorkspaces } from '../connecting.ts';

void test('a connection is the Acme Agent connected at 09:00 on 3 Dec 2026, read only, never used, allowed by nobody', () => {
  assert.deepEqual(makeConnection(), {
    id: 'grant-1',
    name: 'Acme Agent',
    connectedAt: '2026-12-03T09:00:00.000Z',
    lastUsedAt: null,
    rights: 'read',
    allowedBy: null,
  });
  assert.deepEqual(
    [makeConnection({ rights: 'propose' }).rights, makeConnection({ rights: 'propose' }).id],
    ['propose', 'grant-1'],
  );
  assert.notEqual(makeConnection(), makeConnection());
});

void test('a consent ask is the Acme Agent asking a person of Acme and Lumen Works, the last open, fresh on every call', () => {
  const both = makeWorkspaces();
  assert.deepEqual(
    both.map(({ id, name, person, role, rights }) => [id, name, person, role, rights]),
    [
      ['acme-1', 'Acme', 'Dana', 'owner', null],
      ['lumen-1', 'Lumen Works', 'Dana', 'owner', null],
    ],
  );
  assert.deepEqual(makeConsentAsk(), {
    client: 'Acme Agent',
    host: 'agent.acme.example',
    person: { name: 'Dana', email: 'dana@acme.example' },
    workspaces: both,
    workspace: 'lumen-1',
  });
  assert.deepEqual(makeConsentAsk({ client: 'Lumen Bot' }).workspaces, both);
  assert.notEqual(makeConsentAsk().workspaces, makeConsentAsk().workspaces);
});

void test('a choice left behind is Acme, to read, left in Settings to sign in to Lumen Works, fresh on every call', () => {
  assert.deepEqual(makeAway(), {
    page: '/#/gantt?settings=connections',
    workspace: 'acme-1',
    asked: 'lumen-1',
    client: 'grant-1',
    live: ['acme-1'],
    chosen: [{ id: 'acme-1', rights: 'read' }],
    came: null,
  });
  assert.notEqual(makeAway({ client: null }).chosen, makeAway().chosen);
});
