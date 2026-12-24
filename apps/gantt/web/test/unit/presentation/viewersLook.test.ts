// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** The page's `#root` for one screen after another (#388): one React root is made for it, and drawn into again. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pageRoot } from '../../../src/presentation/viewersLook.ts';
import { makeSeen, mountedWith } from '../../mounting.ts';

void test('a second screen draws into the root the first was given, and makes no other for the same element', () => {
  const [host, element, made] = [mountedWith(makeSeen<object>(), {}), { id: 'root' }, [] as object[]];
  const window = {
    ...host,
    document: { ...host.document, getElementById: () => element },
    ReactDOM: {
      createRoot: (container: object) => {
        made.push(container);
        return { render: () => undefined };
      },
    },
  };
  const [first, second] = [pageRoot(window), pageRoot(window)];
  assert.deepEqual([made, first === second], [[element], true]);
});
