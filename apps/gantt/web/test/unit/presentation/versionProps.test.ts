// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * GanttApp's version props: nothing before the server answered, the update button only for a copy with an updater
 * and a newer release, and the reload strip only when the server runs a newer version than the page.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { versionProps } from '../../../src/presentation/versionProps.ts';
import { serverUpdates } from '../../fixtures.ts';

const onUpdate = (): void => undefined;

void test('before the server answered, GanttApp is given no version, no button and no strip', () => {
  assert.deepEqual(versionProps(null, '1.4.0', onUpdate), { version: null, onUpdate: null, available: null });
});

void test('a copy with an updater and a newer release gets the button; the page on the same version, no strip', () => {
  const props = versionProps(serverUpdates(), '1.4.0', onUpdate);
  assert.equal(props.onUpdate, onUpdate);
  assert.equal(props.version?.latest?.version, '1.5.0');
  assert.equal(props.available, null);
});

void test('a server upgraded under an open page: Settings names the page version, the strip the newer server one', () => {
  const props = versionProps(serverUpdates({ current: '0.10.0', notesUrl: null }), '0.9.0', onUpdate);
  assert.equal(props.version?.current, '0.9.0');
  assert.deepEqual(props.available, { version: '0.10.0', notesUrl: null });
});

void test('no button for a copy updated by command or with nothing newer', () => {
  assert.equal(versionProps(serverUpdates({ by: 'command' }), '1.4.0', onUpdate).onUpdate, null);
  assert.equal(versionProps(serverUpdates({ latest: null }), '1.4.0', onUpdate).onUpdate, null);
  const { latest: _latest, ...silent } = serverUpdates();
  assert.equal(versionProps(silent, '1.4.0', onUpdate).onUpdate, null);
});

void test('a server running a newer version than the page offers the reload; an unknown page version does not', () => {
  const newer = serverUpdates({ current: '1.5.0', notesUrl: 'https://example.test/notes/1.5.0' });
  assert.deepEqual(versionProps(newer, '1.4.0', onUpdate).available, {
    version: '1.5.0',
    notesUrl: 'https://example.test/notes/1.5.0',
  });
  assert.equal(versionProps(newer, '', onUpdate).available, null);
});
