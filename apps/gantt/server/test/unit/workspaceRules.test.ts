// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's rules: where it came from, who owns it and their role, whether a draft connects to anything, and
 * who may delete it by naming it, and the empty workspace a person makes.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  deletable,
  givesAnything,
  madeDraft,
  NotOwnerError,
  originOf,
  roleIn,
  type Deleter,
} from '../../src/domain/workspace.ts';
import { makeNewcomer } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeTeamToml, makeWorkspaceDraft, makeWorkspaceSecrets, makeWorkspaceSettings } from '../workspaces.ts';

/** Acme's workspace, owned by Pat. */
function makeOwned(): ReturnType<typeof makeWorkspaceDraft> {
  return makeWorkspaceDraft({ settings: makeWorkspaceSettings({ owner: 'pat@acme.example' }) });
}

/** What deleting Acme's owned workspace answers: 'deleted', or the error's kind and message. */
function deleting(by: Deleter, name: string): string {
  try {
    deletable(makeOwned(), { by, name });
    return 'deleted';
  } catch (error: unknown) {
    return error instanceof Error ? `${error.name}: ${error.message}` : 'not an error';
  }
}

test('a workspace that does not say where it came from was drafted from the environment', () => {
  assert.deepEqual(
    [originOf(makeWorkspaceSettings()), originOf(makeWorkspaceSettings({ origin: 'demo' }))],
    ['environment', 'demo'],
  );
});

test('the owner is found by email whatever its case; anyone else, and everyone where nobody owns it, is a member', () => {
  const owned = makeOwned().settings;
  assert.deepEqual(
    [roleIn(owned, makeEmail('Pat')), roleIn(owned, makeEmail()), roleIn(makeWorkspaceSettings(), makeEmail('pat'))],
    ['owner', 'member', 'member'],
  );
});

test('a draft gives something by any one tracker value, calendar, token or team, and nothing when all are empty', () => {
  const tracker = { site: '', projects: [], email: '', prioritiesPage: '' };
  const empty = makeWorkspaceSettings({ tracker, timeOff: { calendarId: '' } });
  const none = makeWorkspaceSecrets({ trackerToken: '' });
  const drafts = [
    makeWorkspaceDraft({ settings: empty, secrets: none }),
    makeWorkspaceDraft({
      settings: { ...empty, tracker: { ...tracker, site: 'https://acme.example' } },
      secrets: none,
    }),
    makeWorkspaceDraft({ settings: { ...empty, tracker: { ...tracker, projects: ['ACME'] } }, secrets: none }),
    makeWorkspaceDraft({ settings: { ...empty, tracker: { ...tracker, email: makeEmail('pm') } }, secrets: none }),
    makeWorkspaceDraft({ settings: { ...empty, tracker: { ...tracker, prioritiesPage: '42' } }, secrets: none }),
    makeWorkspaceDraft({ settings: { ...empty, timeOff: { calendarId: 'off' } }, secrets: none }),
    makeWorkspaceDraft({ settings: empty, secrets: makeWorkspaceSecrets() }),
    makeWorkspaceDraft({ settings: empty, secrets: makeWorkspaceSecrets({ trackerToken: '', timeOffAddress: 'x' }) }),
    makeWorkspaceDraft({ settings: { ...empty, team: makeTeamToml() }, secrets: none }),
  ];
  assert.deepEqual(drafts.map(givesAnything), [false, true, true, true, true, true, true, true, true]);
});

test('its owner deletes the workspace by its name, spaces around it allowed; so does the copy key', () => {
  assert.deepEqual(
    [deleting({ email: makeEmail('Pat') }, ' Acme '), deleting('copy key', 'Acme')],
    ['deleted', 'deleted'],
  );
});

test('someone else may not delete it, even naming it; its owner naming another workspace is refused', () => {
  assert.deepEqual(
    [deleting({ email: makeEmail() }, 'Acme'), deleting({ email: makeEmail('pat') }, 'acme')],
    [
      "NotOwnerError: Only the workspace's owner may delete it",
      "RefusedError: Type the workspace's name, Acme, to delete it",
    ],
  );
});

test('a workspace nobody owns yet may be deleted by no person', () => {
  assert.throws(() => {
    deletable(makeWorkspaceDraft(), { by: { email: makeEmail('pat') }, name: 'Acme' });
  }, NotOwnerError);
});

/** What making a workspace with this name answers: its name kept, or the refusal's message. */
function madeAs(name: string): string {
  try {
    return madeDraft({ maker: makeNewcomer(), name }).name;
  } catch (error: unknown) {
    return error instanceof Error ? error.message : 'not an error';
  }
}

test('AC4: a workspace a person makes is connected to nothing, owned by them, with them alone on its team', () => {
  const maker = makeNewcomer({ email: makeEmail('Pat').toUpperCase() });
  const { settings, ...rest } = madeDraft({ maker, name: '  Studio ' });
  assert.deepEqual(rest, { name: 'Studio', secrets: { trackerToken: '', timeOffAddress: '' } });
  assert.deepEqual(settings, {
    origin: 'made',
    owner: 'pat@acme.example',
    team: { person: [{ name: 'Pat Lee', account: 'person-7', email: 'pat@acme.example' }] },
    tracker: { site: '', projects: [], email: '', prioritiesPage: '' },
    timeOff: { calendarId: '' },
  });
});

test("AC4: a made workspace's name is 1 to 200 characters once trimmed", () => {
  const refusal = "A workspace's name is 1 to 200 characters";
  const longest = 'x'.repeat(200);
  assert.deepEqual(
    ['', '   ', ' x ', longest, `${longest}x`].map((name) => madeAs(name)),
    [refusal, refusal, 'x', longest, refusal],
  );
});
