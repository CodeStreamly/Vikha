// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Letting an account in to connect the team's calendar (#427): the window opened on the person's click, the service's
 * page in it, what the account offers read once it ended, and every way it comes to nothing.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { OfferedCalendars } from '@vikha/domain';
import { RequestRefusedError } from '../../../src/application/ports.ts';
import { SettingsKeeper } from '../../../src/application/settings.ts';
import { connectCalendar } from '../../../src/application/teamCalendar.ts';
import { WorkspaceSetupKeeper } from '../../../src/application/workspaceSetup.ts';
import { reporter } from '../../fixtures.ts';
import { makeSettingsServer } from '../../settingsServer.ts';
import { makeOffered, makeWorkspaceView } from '../../settingUp.ts';

/** Where the service asks the person. */
const PAGE = 'https://calendar.example/ask';

/** How the server answers, and whether the browser opens the window. */
interface Answers {
  readonly begun?: Error;
  readonly offered?: Error;
  readonly isBlocked?: boolean;
}

/** An account let in through these answers, and every step taken in order. */
function lettingIn({ begun, offered, isBlocked = false }: Answers = {}): {
  readonly steps: string[];
  readonly connect: () => Promise<OfferedCalendars>;
} {
  const steps: string[] = [];
  const said = <T>(step: string, answer: T, failure?: Error): Promise<T> => {
    steps.push(step);
    return failure === undefined ? Promise.resolve(answer) : Promise.reject(failure);
  };
  const accounts = {
    begin: () => said('begin', PAGE, begun),
    offered: () => said('offered', makeOffered(), offered),
  };
  const window = {
    go: (url: string) => void steps.push(`go ${url}`),
    ended: () => said('ended', undefined),
    close: () => void steps.push('close'),
  };
  const open = (): typeof window | null => {
    steps.push('open');
    return isBlocked ? null : window;
  };
  return { steps, connect: () => connectCalendar(accounts, open) };
}

void test('AC1: the window opens before anything is asked, goes to the service, and what the account offers is read', async () => {
  const { steps, connect } = lettingIn();
  assert.deepEqual(await connect(), makeOffered());
  assert.deepEqual(steps, ['open', 'begin', 'ended', `go ${PAGE}`, 'offered', 'close']);
});

void test('AC1: a browser that holds the window back is said so, and nothing is asked', async () => {
  const { steps, connect } = lettingIn({ isBlocked: true });
  await assert.rejects(
    connect(),
    new RequestRefusedError('The browser did not open the window; allow pop-ups for this address and connect again'),
  );
  assert.deepEqual(steps, ['open']);
});

void test('AC1: a copy that cannot begin, or an account that gave nothing, rejects with the reason, the window closed', async () => {
  const cannot = lettingIn({ begun: new Error('This copy connects no calendar') });
  const nothing = lettingIn({ offered: new Error('You cancelled') });
  await assert.rejects(cannot.connect(), /This copy connects no calendar/u);
  await assert.rejects(nothing.connect(), /You cancelled/u);
  assert.deepEqual([cannot.steps, nothing.steps.at(-1)], [['open', 'begin', 'close'], 'close']);
});

/** The settings of Acme, read, where an account can be let in or not. */
async function openedSettings(connectsCalendar: boolean) {
  const [settings, reported] = [new SettingsKeeper(makeSettingsServer().store), reporter()];
  await settings.read();
  const sent: unknown[] = [];
  const views = {
    read: () => Promise.resolve(makeWorkspaceView({ connectsCalendar })),
    save: (change: { readonly teamCalendar: unknown }) => {
      sent.push(change.teamCalendar);
      return Promise.resolve(makeWorkspaceView());
    },
    seenBy: () => Promise.reject(new Error('unused')),
    clearExample: () => Promise.reject(new Error('unused')),
  };
  const keeper = new WorkspaceSetupKeeper(views, { settings, reporter: reported });
  const canBeforeRead = keeper.connectsCalendar();
  await keeper.read();
  return { keeper, reports: reported.reports, sent, canBeforeRead };
}

void test('AC1: a calendar is connected only where the copy can, known once the settings are read', async () => {
  const [can, cannot] = [await openedSettings(true), await openedSettings(false)];
  assert.deepEqual(
    [can.canBeforeRead, can.keeper.connectsCalendar(), cannot.keeper.connectsCalendar()],
    [false, true, false],
  );
});

void test('AC1: the save after an account was let in asks for what it gave, and the one after that does not', async () => {
  const { keeper, sent } = await openedSettings(true);
  const { account, calendars } = await keeper.connectCalendar(lettingIn().connect);
  const shown = keeper.shown();
  assert.ok(shown);
  const state = { on: true, syncedAt: null, why: null, unwritten: 0 };
  const next = { ...shown, teamCalendar: { ...state, account, calendars: [...calendars], id: 'team-calendar' } };
  const why = { comment: '', summary: 'Calendar' };
  await keeper.save(next, why);
  await keeper.save(next, why);
  assert.deepEqual(sent, [
    { account, id: 'team-calendar', again: true },
    { account, id: 'team-calendar', again: false },
  ]);
});

void test('AC1: a refusal to connect is the person’s to read; any other failure is reported too', async () => {
  const [refused, failing] = [await openedSettings(true), await openedSettings(true)];
  const cancelled = lettingIn({ offered: new RequestRefusedError('You cancelled') });
  await assert.rejects(refused.keeper.connectCalendar(cancelled.connect), /You cancelled/u);
  await assert.rejects(
    failing.keeper.connectCalendar(lettingIn({ begun: new Error('HTTP 502') }).connect),
    /HTTP 502/u,
  );
  assert.deepEqual([refused.reports, failing.reports], [[], [['HTTP 502', { action: 'connect the team’s calendar' }]]]);
});
