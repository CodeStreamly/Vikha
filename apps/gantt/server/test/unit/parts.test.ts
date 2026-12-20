// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a workspace's parts are built from: the calendar's consent file, the calendar chosen, a task's address, the
 * tracker's name.
 */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { IcsCalendar } from '../../src/infrastructure/calendar/ics.ts';
import { USUAL_SHAPE } from '../../src/infrastructure/atlassian/shape.ts';
import { DemoTracker } from '../../src/infrastructure/demo/tracker.ts';
import { atlassian, browseBase, timeOffCalendar, tokenFile, trackerOf } from '../../src/parts.ts';
import { folder } from '../serving.ts';
import { makeWorkspaceEnv } from '../workspaces.ts';

test("the calendar's consent is kept in the secrets folder unless the environment names another file", () => {
  assert.deepEqual(
    [tokenFile({}), tokenFile({ GOOGLE_CALENDAR_TOKEN_FILE: '/kept/token.json' })],
    ['/secrets/google-calendar-token.json', '/kept/token.json'],
  );
});

test('consent saved with no calendar named reads the iCal address, and a calendar named without consent reads none', () => {
  const token = join(folder(), 'token.json');
  writeFileSync(token, '{}');
  const ics = timeOffCalendar(
    { GOOGLE_CALENDAR_TOKEN_FILE: token, TIME_OFF_ICS_URL: 'https://calendar.acme.example/off.ics' },
    'Europe/Kyiv',
  );
  const none = timeOffCalendar(
    { GOOGLE_CALENDAR_TOKEN_FILE: join(folder(), 'none.json'), TIME_OFF_CALENDAR_ID: 'team' },
    'Europe/Kyiv',
  );
  assert.deepEqual([ics instanceof IcsCalendar, none], [true, null]);
});

test("a task opens at the site's browse address, and nowhere without a site", () => {
  assert.deepEqual([browseBase('https://acme.example'), browseBase('')], ['https://acme.example/browse/', '']);
});

test('a tracker is named when its account is set or the demo stands in for it, and none is named without either', () => {
  const clock = { today: () => '2026-12-18', minute: () => '2026-12-18T09:30' };
  const [cacheOnly] = atlassian({}, 'UTC', { folder: folder(), shape: USUAL_SHAPE });
  const [mirrored] = atlassian(makeWorkspaceEnv(), 'UTC', { folder: folder(), shape: USUAL_SHAPE });
  assert.deepEqual(
    [
      trackerOf(makeWorkspaceEnv(), mirrored),
      trackerOf({}, new DemoTracker(clock)),
      trackerOf({}, cacheOnly),
      trackerOf(makeWorkspaceEnv({ JIRA_PROJECT: '' }), cacheOnly),
    ],
    ['Jira', 'Jira', null, null],
  );
});
