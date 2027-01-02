// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * GanttApp's version props: nothing before the server answered, the update button only for a copy with an updater
 * and a newer release, and the reload strip only when the server runs a newer version than the page, or another build
 * of the same one.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { followVersions, versionProps, type PageBuild } from '../../../src/presentation/versionProps.ts';
import { serverUpdates } from '../../fixtures.ts';

const onUpdate = (): void => undefined;
const onCheck = (): Promise<void> => Promise.resolve();
const onChannel = (): Promise<void> => Promise.resolve();
/** The actions GanttApp is handed: the update, the check and the channel's choice. */
const actions = { onUpdate, onCheck, onChannel };

/** The page as a build without its own stamp (a development build) gives it: only the version. */
function built(version: string): PageBuild {
  return { version, build: '', builtAt: '' };
}

void test('before the server answered, GanttApp is given no version, no button and no strip', () => {
  assert.deepEqual(versionProps(null, built('1.4.0'), actions), {
    version: null,
    onUpdate: null,
    onUpdateCheck: null,
    onUpdateChannel: null,
    copy: null,
    available: null,
  });
});

void test('a copy with an updater and a newer release gets the button; the page on the same version, no strip', () => {
  const props = versionProps(serverUpdates(), built('1.4.0'), actions);
  assert.equal(props.onUpdate, onUpdate);
  assert.equal(props.version?.latest?.version, '1.5.0');
  assert.equal(props.available, null);
});

void test('a server upgraded under an open page: Settings names the page version, the strip the newer server one', () => {
  const props = versionProps(serverUpdates({ current: '0.10.0', notesUrl: null }), built('0.9.0'), actions);
  assert.equal(props.version?.current, '0.9.0');
  assert.deepEqual(props.available, { version: '0.10.0', notesUrl: null });
});

void test('no button for a copy updated by command or with nothing newer', () => {
  assert.equal(versionProps(serverUpdates({ by: 'command' }), built('1.4.0'), actions).onUpdate, null);
  assert.equal(versionProps(serverUpdates({ latest: null }), built('1.4.0'), actions).onUpdate, null);
  const { latest: _latest, ...silent } = serverUpdates();
  assert.equal(versionProps(silent, built('1.4.0'), actions).onUpdate, null);
});

void test('whoever the update is not for sees the version and what is newer, is given no action and is said not to run the copy', () => {
  const { version, available, ...given } = versionProps(serverUpdates({ current: '1.4.1' }), built('1.4.0'), null);
  assert.deepEqual([version?.latest?.version, available?.version], ['1.5.0', '1.4.1']);
  assert.deepEqual(given, { onUpdate: null, onUpdateCheck: null, onUpdateChannel: null, copy: { admin: false } });
  assert.deepEqual(versionProps(null, built('1.4.0'), null).copy, { admin: false });
});

void test('a server running a newer version than the page offers the reload; an unknown page version does not', () => {
  const newer = serverUpdates({ current: '1.5.0', notesUrl: 'https://example.test/notes/1.5.0' });
  assert.deepEqual(versionProps(newer, built('1.4.0'), actions).available, {
    version: '1.5.0',
    notesUrl: 'https://example.test/notes/1.5.0',
  });
  assert.equal(versionProps(newer, built(''), actions).available, null);
});

void test('«About Vikha» names the build and date of the page itself while the server runs a newer version', () => {
  const server = serverUpdates({ current: '0.9.0', build: 'b242f15', builtAt: '2026-12-17T14:22:06Z' });
  const page = { version: '0.7.0', build: '0047e95', builtAt: '2026-12-16T09:10:00Z' };
  const { current, build, builtAt } = versionProps(server, page, actions).version ?? {};
  assert.deepEqual([current, build, builtAt], ['0.7.0', '0047e95', '2026-12-16T09:10:00Z']);
});

void test('AC4: an update to another build of the same version offers the reload, and «System» names the page’s own build until then', () => {
  const server = serverUpdates({ current: '0.9.0', build: 'b242f15', builtAt: '2026-12-17T14:22:06Z' });
  const page = { version: '0.9.0', build: '0047e95', builtAt: '2026-12-16T09:10:00Z' };
  const { version, available } = versionProps(server, page, actions);
  assert.deepEqual([version?.current, version?.build, version?.builtAt], ['0.9.0', page.build, page.builtAt]);
  assert.deepEqual(available, { version: 'edge-b242f15', notesUrl: null });
  const loaded = versionProps(server, { version: '0.9.0', build: server.build, builtAt: '' }, actions);
  assert.equal(loaded.available, null);
});

void test('the build and date of the server stand when the page has no version or no stamp', () => {
  const server = serverUpdates({ current: '0.9.0', build: 'b242f15', builtAt: '2026-12-17T14:22:06Z' });
  const shown = (page: PageBuild): (string | null)[] => {
    const { current = '', build = '', builtAt = '' } = versionProps(server, page, actions).version ?? {};
    return [current, build, builtAt];
  };
  assert.deepEqual(
    [
      shown(built('')),
      shown(built('0.7.0')),
      shown({ version: '', build: '1a2b3c4', builtAt: '2026-12-16T09:10:00Z' }),
    ],
    [
      ['0.9.0', 'b242f15', '2026-12-17T14:22:06Z'],
      ['0.7.0', 'b242f15', '2026-12-17T14:22:06Z'],
      ['0.9.0', 'b242f15', '2026-12-17T14:22:06Z'],
    ],
  );
});

void test('«Check for updates» is offered once the server answered, to a copy updated by the button and by command', () => {
  assert.deepEqual(
    [
      versionProps(serverUpdates({ latest: null }), built('1.4.0'), actions).onUpdateCheck,
      versionProps(serverUpdates({ by: 'command', latest: null }), built('1.4.0'), actions).onUpdateCheck,
    ],
    [onCheck, onCheck],
  );
});

/** A page that is shown or hidden, its timer and what it asked, each in order. */
function followed(): {
  readonly steps: string[];
  readonly beat: () => void;
  readonly turn: (isShown: boolean) => void;
} {
  const [steps, heard, beats]: [string[], (() => void)[], (() => void)[]] = [[], [], []];
  let isSeen = true;
  const every = (ms: number, work: () => void): void => {
    steps.push(`every ${String(ms / 60_000)} min`);
    beats.push(work);
  };
  const presence = { isShown: () => isSeen, watch: (hear: () => void) => void heard.push(hear) };
  followVersions({ presence, pulse: { now: () => 0, every } }, { read: () => Promise.resolve(steps.push('read')) });
  const turn = (isShown: boolean): void => {
    isSeen = isShown;
    steps.push(isShown ? 'shown' : 'hidden');
    for (const hear of heard) hear();
  };
  const beat = (): void => {
    for (const work of beats) work();
  };
  return { steps, turn, beat };
}

void test('the versions are read as the page opens, and again every five minutes', () => {
  const { steps, beat } = followed();
  beat();
  assert.deepEqual(steps, ['read', 'every 5 min', 'read']);
});

void test('the versions are read again as the person comes back to the page, and not as they leave it', () => {
  const { steps, turn } = followed();
  turn(false);
  turn(true);
  assert.deepEqual(steps, ['read', 'every 5 min', 'hidden', 'shown', 'read']);
});
