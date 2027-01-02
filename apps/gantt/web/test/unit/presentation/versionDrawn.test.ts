// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The line «Version» of «System», as the vendored page draws it from what the server answers: a copy that runs
 * a build made after the last release names that release together with the commit.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { versionProps } from '../../../src/presentation/versionProps.ts';
import { openDesignSystem } from '../../designSystem.ts';
import { serverUpdates } from '../../fixtures.ts';

const { VersionPart } = await openDesignSystem();

/** What a person reads of the version of a copy that runs this build, on a page made of the same one, in any language. */
function read(version: string, build: string): string {
  const builtAt = '2027-01-02T10:20:00Z';
  const props = versionProps(serverUpdates({ current: version, build, builtAt }), { version, build, builtAt }, null);
  assert.ok(props.version);
  return renderToString(createElement(VersionPart, { version: props.version })).replaceAll(/<[^>]*>/gu, '');
}

void test('AC1: «System» names the last release with the commit of the build that runs, and when it was built', () => {
  assert.match(read('0.27.0', 'abc1234'), /0\.27\.0 · \S+ abc1234 · 2 \S+ 2027/u);
});

void test('AC1: two builds made after one release are told apart by their commits', () => {
  assert.notEqual(read('0.27.0', 'abc1234'), read('0.27.0', 'def5678'));
});
