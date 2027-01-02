// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The strip a person reads once the server was updated under their open page: the vendored GanttApp itself, drawn with
 * the props the page gives it.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ServerUpdates } from '@vikha/domain';
import { mountPage } from '../../../src/presentation/ganttPage.ts';
import { versionProps } from '../../../src/presentation/versionProps.ts';
import { makeDrawnWindow, openDesignSystem } from '../../designSystem.ts';
import { makePageDeps } from '../../drawing.ts';
import { plan, serverUpdates } from '../../fixtures.ts';

const design = await openDesignSystem();

/** The page as it was opened: version 1.4.0, built from `1a2b3c4`. */
const PAGE = { version: '1.4.0', build: '1a2b3c4', builtAt: '2026-12-16T09:10:00Z' };

/** The strips a person reads over that page once the server says this of itself. */
function strips(over: Partial<ServerUpdates>): string[] {
  const { window, strips: read } = makeDrawnWindow(design);
  const given = versionProps(serverUpdates(over), PAGE, null);
  const draw = mountPage({ ...makePageDeps(window), versionProps: () => given });
  draw({ plan: plan(), strip: '', state: 'ready' }, {});
  return read();
}

void test('AC4: a page is offered the reload onto another build of its own version, named by its commit', () => {
  assert.deepEqual(strips({ build: '1a2b3c4' }), []);
  const [said = '', ...others] = strips({ build: 'abc1234' });
  assert.match(said, /^Vikha Edge \(abc1234\) is ready — reload the page to switch to it\..*Reload/u);
  assert.deepEqual(others, []);
});
