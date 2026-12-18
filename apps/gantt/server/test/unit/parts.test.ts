// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What a workspace's parts are built from: the calendar's consent file, the calendar chosen, a task's address. */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import { IcsCalendar } from '../../src/infrastructure/calendar/ics.ts';
import { browseBase, timeOffCalendar, tokenFile } from '../../src/parts.ts';
import { folder } from '../serving.ts';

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
