// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a person in no place of the team is offered on the page GanttApp draws: what their own role in the workspace
 * gives, no more and no less, with no list of the others beside it.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AccessRole } from '../../../../design-system/index.d.ts';
import { mountPage } from '../../../src/presentation/ganttPage.ts';
import { makeDrawnWindow, openDesignSystem } from '../../designSystem.ts';
import { makePageDeps } from '../../drawing.ts';
import { plan } from '../../fixtures.ts';
import { makeRights, makeSignedInHere } from '../../signingIn.ts';

const design = await openDesignSystem();

/** The invented plan with one project, «Site», which nobody is on. */
const makeSite = (): ReturnType<typeof plan> => ({
  ...plan(),
  projects: [{ id: 'site', name: 'Site', priority: 1, team: [] }],
});

/** Which of these buttons a person off the team, in this role, is offered on this screen. */
function offered(role: AccessRole, screen: string, buttons: readonly string[]): string[] {
  const { window, buttons: drawn } = makeDrawnWindow(design, screen);
  const signedIn = makeSignedInHere({ member: null, rights: makeRights({ role }) });
  const draw = mountPage({ ...makePageDeps(window), signedIn });
  draw({ plan: makeSite(), strip: '', state: 'ready' }, {});
  return drawn().filter((button) => buttons.includes(button));
}

void test('#457: the menu offers one off the team the screens of their own role: money to finance, none of it to a member', () => {
  const roles = ['owner', 'finance', 'member'] as const;
  assert.deepEqual(
    roles.map((role) => offered(role, 'portfolio', ['Portfolio', 'Payments'])),
    [['Portfolio', 'Payments'], ['Portfolio', 'Payments'], ['Portfolio']],
  );
});

void test('#459 AC1, AC2: a project’s window offers changing it to who may edit the chart, and to nobody else', () => {
  const roles = ['owner', 'manager', 'member', 'finance'] as const;
  assert.deepEqual(
    roles.map((role) => offered(role, 'portfolio?item=prj:site', ['Status report', 'Change'])),
    [['Change', 'Status report'], ['Change', 'Status report'], ['Status report'], ['Status report']],
  );
});

void test('#777: the menu has no activity log while the page is given none, and its address opens the portfolio', () => {
  const { window, menu } = makeDrawnWindow(design, 'log?fp=site');
  const draw = mountPage({ ...makePageDeps(window), signedIn: makeSignedInHere() });
  draw({ plan: makeSite(), strip: '', state: 'ready' }, {});
  const rows = menu();
  assert.deepEqual(
    [rows.filter((row) => /log$/iu.test(row)), rows.filter((row) => row.endsWith('*'))],
    [['Issue log'], ['Portfolio*']],
  );
});

void test('#136 AC6: an empty workspace offers a new project to who may make one, and to nobody else', () => {
  const pages = [{ newProjects: true } as const, {}].map((makes) => {
    const { window, buttons } = makeDrawnWindow(design, 'portfolio');
    const draw = mountPage({ ...makePageDeps(window), signedIn: makeSignedInHere(makes) });
    draw({ plan: { ...plan(), items: [], projects: [] }, strip: '', state: 'empty', connected: false }, {});
    return buttons().filter((words) => ['New project', 'Connect a tracker'].includes(words));
  });
  assert.deepEqual(pages, [['New project'], []]);
});
