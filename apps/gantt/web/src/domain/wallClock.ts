// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A moment as the clock on the wall of a time zone shows it, whatever zone the browser is in. */

/** The moment to the minute on the zone's clock, `2026-12-03T14:05`, as the plan writes its times. */
export function minuteIn(moment: Date, timeZone: string): string {
  const format = new Intl.DateTimeFormat('en-US', {
    ...{ timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit' },
    ...{ hour: '2-digit', minute: '2-digit' },
  });
  const shown = new Map(format.formatToParts(moment).map(({ type, value }) => [type, value]));
  const [year, month, day, hour, minute] = (['year', 'month', 'day', 'hour', 'minute'] as const).map((part) =>
    String(shown.get(part)),
  );
  return `${[year, month, day].join('-')}T${[hour, minute].join(':')}`;
}
