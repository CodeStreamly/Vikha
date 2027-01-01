// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The window a calendar's account is chosen in (#427): the calendar service's own page, which comes back to a page of
 * this copy's; that one says so to the page that opened it and closes itself.
 *
 * @remarks
 * The service's page cuts the window from the one that opened it (its `Cross-Origin-Opener-Policy`), so the window then
 * reads as closed while the person is still in it. What came back is therefore told over a channel of the copy's own
 * address, and a window reads as left only when the person is back at this page too.
 */
import type { ReactElement } from 'react';
import { connectCalendar, type AccountWindow, type CalendarAccounts } from '../application/teamCalendar.ts';
import { mountInLook, type PageHost } from './viewersLook.ts';

/** The channel the two pages of the copy speak over. */
const CHANNEL = 'vikha-calendar';

/** The window's shape: as wide as the service draws its page. */
const SHAPE = 'popup,width=520,height=680';

/** How often a window left is looked for, in milliseconds, and how many looks in a row must find it left. */
const [LOOK_MS, LOOKS] = [1000, 2];

/** A channel between the copy's pages. */
interface Channel {
  addEventListener(type: 'message', heard: () => void): void;
  postMessage(said: string): void;
  close(): void;
}

/** What makes a channel by its name. */
interface ChannelHost {
  readonly BroadcastChannel: new (name: string) => Channel;
}

/** The window as it was opened. */
interface Opened {
  readonly closed: boolean;
  readonly location: { href: string };
  close(): void;
}

/** The part of the page's window that opens another. */
interface OpeningHost extends ChannelHost {
  readonly document: { hasFocus(): boolean };
  open(url: string, target: string, features: string): Opened | null;
  setInterval(work: () => void, ms: number): number;
  clearInterval(timer: number): void;
}

/** Once the copy's page in the window said it came back, or the person left the window. */
function endOf(at: OpeningHost, opened: Opened): Promise<void> {
  return new Promise((resolve) => {
    const channel = new at.BroadcastChannel(CHANNEL);
    let left = 0;
    const end = (): void => {
      at.clearInterval(timer);
      channel.close();
      resolve();
    };
    const timer = at.setInterval(() => {
      left = opened.closed && at.document.hasFocus() ? left + 1 : 0;
      if (left >= LOOKS) end();
    }, LOOK_MS);
    channel.addEventListener('message', end);
  });
}

/** Open the window, empty; null when the browser holds it back. */
function openIn(at: OpeningHost): AccountWindow | null {
  const opened = at.open('', '_blank', SHAPE);
  if (opened === null) return null;
  return {
    go: (url) => {
      opened.location.href = url;
    },
    ended: () => endOf(at, opened),
    close: () => {
      opened.close();
    },
  };
}

/** Letting an account in to its calendars, in a window of this page's. */
export function lettingIn(at: OpeningHost, accounts: CalendarAccounts): () => ReturnType<typeof connectCalendar> {
  return () => connectCalendar(accounts, () => openIn(at));
}

/** The page in the window: the design system's words, the channel, and the window's own end. */
type BackHost = PageHost<{
  readonly ToneText: Window['Vikha']['ToneText'];
  readonly useI18n: () => { t(key: string, given: Readonly<Record<string, string>>): string };
}> &
  ChannelHost & { close(): void };

/**
 * Tell the page that opened the window that the account answered, and close it; a window that stays says where to go.
 *
 * @knownIssue design - it says «Done» in the consent page's words, also when the person cancelled (VH-930)
 */
export function sayCameBack(window: BackHost): void {
  const channel = new window.BroadcastChannel(CHANNEL);
  channel.postMessage('back');
  channel.close();
  const words = (): ReactElement =>
    window.React.createElement(window.Vikha.ToneText, {
      tone: 'good',
      children: window.Vikha.useI18n().t('consent.allowed', { client: 'Vikha' }),
    });
  mountInLook(window, () => window.React.createElement(words, {}));
  window.close();
}
