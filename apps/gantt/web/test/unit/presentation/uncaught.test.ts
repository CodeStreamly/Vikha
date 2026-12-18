// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Errors nothing caught: a thrown error and a rejection no one handled each reach the reporter.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listenUncaught, uncaughtListeners } from '../../../src/presentation/uncaught.ts';
import { reporter } from '../../fixtures.ts';

void test('a thrown error is reported with where it was thrown', () => {
  const reported = reporter();
  uncaughtListeners(reported).error({
    error: new Error('boom'),
    message: 'Uncaught Error: boom',
    filename: 'host.js',
    lineno: 7,
  });
  assert.deepEqual(reported.reports, [['boom', { source: 'window error', where: 'host.js:7' }]]);
});

void test('an error event with no error object is reported by its message', () => {
  const reported = reporter();
  uncaughtListeners(reported).error({ error: null, message: 'Script error.', filename: '', lineno: 0 });
  assert.deepEqual(reported.reports, [['Script error.', { source: 'window error', where: ':0' }]]);
});

void test('a rejection no one handled is reported with its reason', () => {
  const reported = reporter();
  uncaughtListeners(reported).unhandledrejection({ reason: new Error('HTTP 400') });
  assert.deepEqual(reported.reports, [['HTTP 400', { source: 'unhandled rejection' }]]);
});

void test('a window listened to reports both its thrown errors and its unhandled rejections', () => {
  const reported = reporter();
  const heard: string[] = [];
  const target = {
    addEventListener: (type: 'error' | 'unhandledrejection', listener: (event: never) => void) => {
      heard.push(type);
      Reflect.apply(listener, undefined, [
        type === 'error'
          ? { error: new Error('boom'), message: '', filename: 'consent.js', lineno: 3 }
          : { reason: new Error('HTTP 500') },
      ]);
    },
  };
  listenUncaught(target, reported);
  assert.deepEqual(
    [heard, reported.reports],
    [
      ['error', 'unhandledrejection'],
      [
        ['boom', { source: 'window error', where: 'consent.js:3' }],
        ['HTTP 500', { source: 'unhandled rejection' }],
      ],
    ],
  );
});
