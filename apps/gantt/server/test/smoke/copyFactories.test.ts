// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The copy factories of `test/copying.ts`: their defaults written out, a fresh object on every call, an override that
 * changes only its field, and the seed team read as the team file's parser reads it.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { teamFrom } from '../../src/domain/team.ts';
import { makeKeptWorkspace, makeNewcomer, makeSeedTeam } from '../copying.ts';
import { makeWorkspaceDraft, makeWorkspaceSettings } from '../workspaces.ts';

test("the seed's team is the fixtures': Dana with her email and Pat without one, in Kyiv's time", () => {
  const team = teamFrom(makeSeedTeam());
  assert.deepEqual(
    [team.timezone, team.members.map((member) => [member.id, member.email])],
    [
      'Europe/Kyiv',
      [
        ['dev-1', 'dana@acme.example'],
        ['pm-1', ''],
      ],
    ],
  );
});

test('the newcomer is Pat Lee, fresh on every call, and an override changes only its field', () => {
  assert.deepEqual(
    [makeNewcomer(), makeNewcomer() === makeNewcomer(), makeNewcomer({ name: 'Omar' })],
    [
      { id: 'person-7', email: 'pat@acme.example', name: 'Pat Lee' },
      false,
      { id: 'person-7', email: 'pat@acme.example', name: 'Omar' },
    ],
  );
});

test("the kept workspace is Acme's draft with the seed's team, fresh on every call, overridden field by field", () => {
  const kept = makeKeptWorkspace();
  assert.deepEqual(
    [kept, kept.settings === makeKeptWorkspace().settings, makeKeptWorkspace({ name: 'Lumen Works' })],
    [
      {
        id: 'workspace-1',
        address: 'acme',
        ...makeWorkspaceDraft({ settings: makeWorkspaceSettings({ team: makeSeedTeam() }) }),
      },
      false,
      { ...kept, name: 'Lumen Works' },
    ],
  );
});
