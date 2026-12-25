// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The public holidays in the workspace's settings (#425): the vendored settings page itself, drawn with the setup the
 * page gives it and the lists the server sends with the plan.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HOLIDAY_COUNTRIES, NO_HOLIDAYS, type PublicHolidays } from '@vikha/domain';
import { setupOf } from '../../../src/application/setupParts.ts';
import { mountPage } from '../../../src/presentation/ganttPage.ts';
import { workspaceSetupProps } from '../../../src/presentation/workspaceSetup.ts';
import { makeDrawnWindow, openDesignSystem } from '../../designSystem.ts';
import { makePageDeps } from '../../drawing.ts';
import { plan } from '../../fixtures.ts';
import { makeWorkspaceView } from '../../settingUp.ts';

const design = await openDesignSystem();

/** Poland's Epiphany of 2027 and May Day, with what the workspace changed. */
function makeHolidays(): PublicHolidays {
  const lists = {
    PL: [
      { date: '2027-01-06', name: 'Epiphany' },
      { date: '2027-05-01', name: 'May Day' },
    ],
  };
  return { ...makeWorkspaceView().holidays, lists };
}

/** The buttons of the settings of a workspace in Poland, with these lists sent or none. */
function buttonsOf(holidays: Pick<ReturnType<typeof plan>, 'holidays'>): string[] {
  const { window, buttons } = makeDrawnWindow(design, 'portfolio?setup=workspace');
  const workspace = workspaceSetupProps(setupOf(makeWorkspaceView(), null), () => Promise.reject(new Error('unused')));
  const shown = { ...plan(), today: '2026-12-03', ...holidays };
  mountPage({ ...makePageDeps(window), workspace: () => workspace })({ plan: shown, strip: '', state: 'ready' }, {});
  return buttons();
}

void test('AC3: with the lists sent, the settings offer to remove the day the workspace added and to add another', () => {
  const [sent, none] = [buttonsOf({ holidays: makeHolidays() }), buttonsOf({})];
  assert.deepEqual(
    sent.filter((button) => !none.includes(button)),
    ['Remove', 'Add a day'],
  );
});

void test('the countries the settings offer are those Vikha has a list for, and none', () => {
  assert.deepEqual(design.GanttSetup.COUNTRIES, [...HOLIDAY_COUNTRIES, NO_HOLIDAYS]);
});
