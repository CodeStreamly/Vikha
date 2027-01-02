// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The moments the server and the build tell in UTC, as GanttApp is handed them: on the workspace's clock, whose day it
 * writes, whoever's zone the plan or the settings name.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BackupResult, GanttAppProps } from '../../../../design-system/index.d.ts';
import { mountPage } from '../../../src/presentation/ganttPage.ts';
import { momentsIn } from '../../../src/presentation/moments.ts';
import { TOLD } from '../../backingUp.ts';
import { makeInUse } from '../../copySignIn.ts';
import { makeDrawn, makeHost, makePageDeps, PAGE_VERSION } from '../../drawing.ts';
import { makeMoments, makePlaced } from '../../moments.ts';
import { handed, opened } from '../../signInOpened.ts';

/** Twenty to midnight in UTC on Christmas, which is the day after in Kyiv. */
const LATE = '2026-12-25T23:40:09Z';

/** The same on the clock of Kyiv, of New York and of UTC. */
const [KYIV, NEW_YORK, UTC] = ['2026-12-26T01:40:09', '2026-12-25T18:40:09', '2026-12-25T23:40:09'];

void test('each moment is told on the clock of the zone the settings name, the day too, seconds kept', () => {
  const told = momentsIn({
    ...makeMoments(LATE),
    ...makePlaced({ settings: 'America/New_York', plan: 'Europe/Kyiv' }),
  });
  assert.deepEqual(told, makeMoments(NEW_YORK));
});

void test('who may not read the settings is told them on the clock the plan names, else on the one GanttApp takes', () => {
  const zones = [{ plan: 'UTC' }, { plan: null }, {}];
  const built = zones.map((zone) => momentsIn({ ...makeMoments(LATE), ...makePlaced(zone) }).version?.builtAt);
  assert.deepEqual(built, [UTC, KYIV, KYIV]);
  const unread = { ...makeMoments(LATE), ...makePlaced({ plan: 'UTC' }), workspaceSetup: 'unread' } as const;
  assert.equal(momentsIn(unread).version?.builtAt, UTC);
});

void test('what is not there stays so, and a build with no moment has none', () => {
  const nothing: Partial<GanttAppProps> = { version: null, googleSignIn: null, mcp: null, agentKey: null };
  const version = { current: '1.4.0', build: '', builtAt: '' };
  assert.deepEqual([momentsIn(nothing), momentsIn({}), momentsIn({ version })], [{}, {}, { version }]);
});

void test('#260: when the data was last saved, and when it is saved now, are told on the workspace’s clock', async () => {
  const [saved, zone] = [{ ...TOLD, file: 'my copy.dump', at: LATE }, makePlaced({ settings: 'America/New_York' })];
  const { backupAt, onBackup } = momentsIn({ ...zone, backupAt: LATE, onBackup: () => Promise.resolve(saved) });
  assert.deepEqual([backupAt, await onBackup?.()], [NEW_YORK, { ...saved, at: NEW_YORK }]);
});

void test('#260: data never saved has no moment, and why it is not saved now stays as it was said', async () => {
  const onBackup = (): Promise<BackupResult> => Promise.reject(new Error('Cancelled'));
  const told = momentsIn({ backupAt: null, onBackup });
  await assert.rejects(told.onBackup?.() ?? Promise.resolve(), /^Error: Cancelled$/u);
  assert.equal(told.backupAt, null);
});

void test('#260: a saving called off is told as it is, with no moment', async () => {
  assert.equal(await momentsIn({ backupAt: LATE, onBackup: () => Promise.resolve(null) }).onBackup?.(), null);
});

void test('two failures of one minute stay two', async () => {
  const [first, second] = ['2026-12-25T23:40:09Z', '2026-12-25T23:40:51Z'].map(
    (at) => momentsIn(makeMoments(at)).googleSignIn?.failed?.at,
  );
  assert.deepEqual([first, second], ['2026-12-26T01:40:09', '2026-12-26T01:40:51']);
});

void test('a sign-in nobody set or tried has no moment, and its acts stay the page’s own', async () => {
  const googleSignIn = handed(await opened(makeInUse({ setBy: null, tested: null })));
  assert.deepEqual(momentsIn({ googleSignIn }).googleSignIn, googleSignIn);
});

void test('the page is drawn with them on the workspace’s clock', () => {
  const [drawn, late] = [makeDrawn(), makeMoments(LATE)];
  const { version, mcp, googleSignIn, agentKey } = late;
  const draw = mountPage({
    ...makePageDeps(makeHost(['root'], drawn)),
    versionProps: () => ({ ...PAGE_VERSION, version }),
    connections: () => ({ mcp, agentKey }),
    copySignIn: () => ({ googleSignIn }),
  });
  draw('loading', {});
  assert.deepEqual(drawn.props.map(momentsIn), [makeMoments(KYIV)]);
});
