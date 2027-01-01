// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whose the consent to read the calendars is: the workspace's the environment speaks for, the copy's owner's where the
 * environment names one, else the first's the copy ever held, each while it is the copy's first; no other's.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import { calendarConsent, tokenFile } from '../../src/copySignIn.ts';
import type { WorkspaceSettings } from '../../src/domain/workspace.ts';
import { makeKeptWorkspace } from '../copying.ts';
import { makeEmail } from '../factories.ts';
import { makeWorkspaceSettings } from '../workspaces.ts';

/** The copy a consent is asked of: whether the workspace is its first, whether it ever was the only one, whose it is. */
interface Asked {
  readonly isFirst?: boolean;
  readonly isFirstEver?: boolean;
  readonly copyOwner?: string;
}

/** The consent of the workspace with these settings, which the store knows by its id, and how often the store was asked. */
async function consentOf(
  settings: Partial<WorkspaceSettings>,
  { isFirst = true, isFirstEver = false, copyOwner = '' }: Asked = {},
): Promise<[consent: string | null, asked: readonly string[]]> {
  const asked: string[] = [];
  const store = {
    isFirstEver: (id: string) => {
      asked.push(id);
      return Promise.resolve(isFirstEver);
    },
  };
  const env = { GOOGLE_CALENDAR_TOKEN_FILE: '/kept/token.json', VIKHA_COPY_OWNER: copyOwner };
  const workspace = makeKeptWorkspace({ settings: makeWorkspaceSettings(settings) });
  return [await calendarConsent({ env, store, isFirst }, workspace), asked];
}

test("the calendar's consent is kept in the secrets folder unless the environment names another file", () => {
  assert.deepEqual(
    [tokenFile({}), tokenFile({ GOOGLE_CALENDAR_TOKEN_FILE: '/kept/token.json' })],
    ['/secrets/google-calendar-token.json', '/kept/token.json'],
  );
});

test('the workspace the environment speaks for reads by the consent, and the store is not asked', async () => {
  assert.deepEqual(await consentOf({}), ['/kept/token.json', []]);
});

test('a workspace somebody made reads by the consent when it is the first the copy ever held', async () => {
  assert.deepEqual(await consentOf({ origin: 'made' }, { isFirstEver: true }), ['/kept/token.json', ['workspace-1']]);
});

test.each(['made', 'demo'] as const)(
  'a %s workspace kept first after another was deleted reads by no consent',
  async (origin) => {
    assert.deepEqual(await consentOf({ origin, owner: makeEmail('omar') }), [null, ['workspace-1']]);
  },
);

test("a workspace made first after another was deleted reads by the consent when it is the copy's named owner's", async () => {
  const made = { origin: 'made', owner: makeEmail('nadia') } as const;
  assert.deepEqual(
    [
      (await consentOf(made, { copyOwner: makeEmail('nadia') }))[0],
      (await consentOf(made, { copyOwner: makeEmail('omar') }))[0],
    ],
    ['/kept/token.json', null],
  );
});

test('a workspace somebody made before the named owner of the copy made theirs reads by no consent', async () => {
  const made = { origin: 'made', owner: makeEmail('omar') } as const;
  assert.deepEqual(await consentOf(made, { isFirstEver: true, copyOwner: makeEmail('nadia') }), [null, []]);
});

test("one beside the copy's first reads by no consent, whoever's it is", async () => {
  const beside = { isFirst: false, isFirstEver: true, copyOwner: makeEmail('nadia') };
  assert.deepEqual(await consentOf({ owner: makeEmail('nadia') }, beside), [null, []]);
});
