// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Connecting the team's calendar (#427): a window of the calendar service's own, where the person chooses an account and
 * lets Vikha in, then the calendars that account offers.
 */
import type { OfferedCalendars } from '@vikha/domain';
import { RequestRefusedError } from './ports.ts';

/** The server's side of connecting a calendar. */
export interface CalendarAccounts {
  /** Begin; resolves with the address the service asks the person at, or rejects with the server's reason. */
  begin(): Promise<string>;
  /** What the account the person let in offers; rejects with the reason there is nothing. */
  offered(): Promise<OfferedCalendars>;
}

/** A window opened for the service's page. */
export interface AccountWindow {
  /** Show this page in it. */
  go(url: string): void;
  /** Resolves once the account answered, or the person closed the window. */
  ended(): Promise<void>;
  close(): void;
}

/** Told to a person whose browser holds back windows. */
const BLOCKED = 'The browser did not open the window; allow pop-ups for this address and connect again';

/**
 * Let an account in: the window opened first, while the browser still counts the person's click, then the service's
 * page in it, then what the account offers.
 *
 * @remarks
 * However the window ended, the server is asked: it alone knows whether the account answered, and why it did not.
 * Rejects with the reason, the window closed, when nothing was given.
 */
export async function connectCalendar(
  accounts: CalendarAccounts,
  open: () => AccountWindow | null,
): Promise<OfferedCalendars> {
  const opened = open();
  if (opened === null) throw new RequestRefusedError(BLOCKED);
  try {
    const url = await accounts.begin();
    const ended = opened.ended();
    opened.go(url);
    await ended;
    return await accounts.offered();
  } finally {
    opened.close();
  }
}
