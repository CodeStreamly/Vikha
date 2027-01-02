// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the database keeps of a team's calendar after the update that took it away: settings and tokens kept before are
 * read without it, a save writes none of it, and the copy's start takes its key and address out of the sealed tokens,
 * which no migration can open.
 *
 * @remarks
 * What PostgreSQL makes of the statements: `test/integration/calendarGone.test.ts`.
 */
import assert from 'node:assert/strict';
import { afterEach, test, vi } from 'vitest';
import { z } from 'zod';
import { forgetCalendars } from '../../src/infrastructure/database/forgottenCalendars.ts';
import { SECRETS, SETTINGS, settingsText } from '../../src/infrastructure/database/keptWorkspace.ts';
import { sealedIn } from '../../src/infrastructure/database/sealedRow.ts';
import { Sealer } from '../../src/infrastructure/sealing.ts';
import { makeEmail } from '../factories.ts';
import { scriptedDatabase } from '../scriptedDatabase.ts';
import { KeptReports } from '../serving.ts';
import { makeKey, makeWorkspaceSecrets, makeWorkspaceSettings } from '../workspaces.ts';

/** Where time off was read from before: the calendar Dana's account connected, as the settings kept it. */
const BEFORE = { calendarId: 'team-calendar', connected: { account: makeEmail(), id: 'team-calendar', by: 'dana' } };

const SEALER = new Sealer(makeKey());

afterEach(() => {
  vi.useRealTimers();
});

/** These tokens as the version before sealed them. */
function sealedBefore(tokens: Readonly<Record<string, string>>): string {
  return SEALER.seal(JSON.stringify(tokens));
}

/**
 * What the start makes of workspaces that keep these sealed tokens, by their ids, and hold `meanwhile` once their rows are
 * held: how many it changed, what it asked, what it told.
 */
async function forgotten(
  kept: Readonly<Record<string, string>>,
  meanwhile: Readonly<Record<string, string>> = kept,
): Promise<{
  readonly changed: number;
  readonly written: unknown[];
  readonly asked: readonly string[];
  readonly reports: KeptReports['reports'];
}> {
  const { db, asked } = scriptedDatabase((text, ids) => {
    const isHeld = text.endsWith('for no key update');
    const rows = Object.entries(isHeld ? meanwhile : kept).map(([id, secrets]) => ({ id, secrets }));
    return text.startsWith('select') ? rows.filter(({ id }) => !isHeld || ids.includes(id)) : [];
  });
  const reporter = new KeptReports();
  const changed = await forgetCalendars(db, SEALER, reporter);
  const written = asked.find(({ text }) => text.startsWith('UPDATE workspaces SET secrets'));
  const { reports } = reporter;
  return { changed, written: [...(written?.values ?? [])], asked: asked.map(({ text }) => text), reports };
}

/** The tokens a start wrote, opened. */
function opened(written: unknown): unknown[] {
  const sealed = z.array(z.string()).parse(written);
  return sealed.map((one): unknown => JSON.parse(SEALER.open(one)));
}

test('AC2: settings kept with a calendar connected are read without it, the rest of them as they were', () => {
  const settings = makeWorkspaceSettings({ owner: makeEmail() });
  const kept: unknown = JSON.parse(settingsText(settings));
  assert.deepEqual(SETTINGS.parse({ ...Object(kept), timeOff: BEFORE }), settings);
});

test('AC3: tokens kept with a calendar’s key and address are read without either', () => {
  const kept = { trackerToken: 'token-1', timeOffAddress: 'https://calendar.example/private', calendarKey: 'key-1' };
  assert.deepEqual(SECRETS.parse(kept), { trackerToken: 'token-1' });
});

test('AC3: a save writes that there is no calendar, in the words the version before reads', () => {
  const settings: unknown = JSON.parse(settingsText(makeWorkspaceSettings()));
  const sealed = sealedIn(SEALER, makeWorkspaceSecrets());
  assert.deepEqual(Reflect.get(Object(settings), 'timeOff'), { calendarId: '' });
  assert.deepEqual(opened([sealed]), [{ trackerToken: 'token-1', timeOffAddress: '' }]);
  assert.equal(sealedIn(SEALER, makeWorkspaceSecrets({ trackerToken: '' })), null);
});

test('AC3: the start takes a calendar’s key and its secret address out of the tokens, and leaves the tracker’s', async () => {
  const { changed, written, asked } = await forgotten({
    'workspace-1': sealedBefore({ trackerToken: 'token-1', timeOffAddress: '', calendarKey: 'key-1' }),
    'workspace-2': sealedBefore({ trackerToken: 'token-2', timeOffAddress: 'https://calendar.example/private' }),
    'workspace-3': sealedBefore({ trackerToken: 'token-3', timeOffAddress: '' }),
  });
  const [ids, secrets] = written;
  assert.deepEqual([changed, ids, asked.length], [2, ['workspace-1', 'workspace-2'], 4]);
  assert.deepEqual(opened(secrets), [
    { trackerToken: 'token-1', timeOffAddress: '' },
    { trackerToken: 'token-2', timeOffAddress: '' },
  ]);
});

test('AC3: a workspace whose calendar’s key was its only token keeps none', async () => {
  const before = sealedBefore({ trackerToken: '', timeOffAddress: '', calendarKey: 'key-1' });
  const { written } = await forgotten({ 'workspace-1': before });
  assert.deepEqual(written, [['workspace-1'], [null]]);
});

test('AC3: a start that finds no calendar’s key holds no row of a workspace and writes no tokens', async () => {
  const { changed, asked } = await forgotten({
    'workspace-3': sealedBefore({ trackerToken: 't', timeOffAddress: '' }),
  });
  assert.deepEqual(
    [changed, asked.slice(1)],
    [0, ['select "id", "secrets" from "workspaces" where "secrets" is not null order by "id"']],
  );
});

test('AC3: a start takes the calendar out of the settings too, where the version before wrote it back after the migration', async () => {
  const { asked } = await forgotten({});
  assert.match(
    asked[0] ?? '',
    /^UPDATE workspaces SET settings = .+ updated_at = now\(\) WHERE settings -> 'timeOff' IS DISTINCT FROM/u,
  );
});

test('AC3: a token saved between the two readings is the one kept', async () => {
  const before = { 'workspace-1': sealedBefore({ trackerToken: 'token-1', timeOffAddress: '', calendarKey: 'key-1' }) };
  const meanwhile = {
    'workspace-1': sealedBefore({ trackerToken: 'token-2', timeOffAddress: '', calendarKey: 'key-1' }),
  };
  const { written } = await forgotten(before, meanwhile);
  assert.deepEqual(opened(written[1]), [{ trackerToken: 'token-2', timeOffAddress: '' }]);
});

test('AC3: a start refused a row another server holds asks again, and the key is gone', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  const held = Object.assign(new Error('canceling statement due to lock timeout'), { code: '55P03' });
  const rows = [{ id: 'workspace-1', secrets: sealedBefore({ trackerToken: 't', calendarKey: 'key-1' }) }];
  let refusals = 1;
  const { db } = scriptedDatabase((text) => {
    if (text.endsWith('for no key update') && refusals-- > 0) throw held;
    return text.startsWith('select') ? rows : [];
  });
  const changed = forgetCalendars(db, SEALER, new KeptReports());
  await vi.runAllTimersAsync();
  assert.equal(await changed, 1);
});

test('AC3: tokens sealed with another key are told of and left, and the others are cleaned all the same', async () => {
  const foreign = new Sealer(makeKey(9)).seal('{}');
  const before = sealedBefore({ trackerToken: '', timeOffAddress: '', calendarKey: 'key-1' });
  const { changed, written, reports } = await forgotten({ 'workspace-1': foreign, 'workspace-2': before });
  assert.deepEqual([changed, written[0], reports.length], [1, ['workspace-2'], 1]);
  assert.deepEqual(reports[0]?.[1], { action: "forget a calendar's key", workspace: 'workspace-1' });
});

test('AC3: the rows are held from the reading to the write, and marked so that every server takes them up anew', async () => {
  const { asked } = await forgotten({ 'workspace-1': sealedBefore({ trackerToken: 't', calendarKey: 'key-1' }) });
  assert.match(asked[2] ?? '', / where "secrets" is not null and "id" in \(\$1\) order by "id" for no key update$/u);
  assert.match(asked[3] ?? '', / SET secrets = kept\.secrets, updated_at = now\(\)/u);
});
