// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page a calendar's account comes back to (#427): it says so to the page that opened its window and closes itself.
 *
 * @remarks
 * Nothing on the page opens that window; the server still sends this page to whoever comes back from the service. What
 * came back is told over a channel of the copy's own address, as the service's page cuts the window from the one that
 * opened it (its `Cross-Origin-Opener-Policy`).
 */
import type { ReactElement } from 'react';
import { mountInLook, type PageHost } from './viewersLook.ts';

/** The channel the two pages of the copy speak over. */
const CHANNEL = 'vikha-calendar';

/** A channel between the copy's pages. */
interface Channel {
  postMessage(said: string): void;
  close(): void;
}

/** What makes a channel by its name. */
interface ChannelHost {
  readonly BroadcastChannel: new (name: string) => Channel;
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
