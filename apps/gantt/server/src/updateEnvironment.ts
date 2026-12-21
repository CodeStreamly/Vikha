// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What the copy's environment says of its updates (#374): when the running build was made, the channel it holds and
 * the switch of the night updates.
 *
 * @remarks
 * A word it does not know stops the start, so a typo is never taken for "unset".
 */
import { channelIn, type Channel } from './domain/channels.ts';
import { value, type Env } from './environment.ts';

/** When the running build was made (ISO 8601), as its image says it; empty outside an image. */
export function builtAtOf(env: Env): string {
  return value(env, 'VIKHA_BUILT_AT');
}

/** The channel the environment names (`stable`, `edge`), or null when unset; a RangeError for anything else. */
export function channelBy(env: Env): Channel | null {
  const given = value(env, 'VIKHA_CHANNEL');
  const channel = channelIn(given);
  if (given !== '' && channel === null) throw new RangeError(`VIKHA_CHANNEL is stable or edge, not ${given}`);
  return channel;
}

/** The night updates' switch (`on`, `off`), or null when unset; a RangeError for anything else. */
export function nightSwitchBy(env: Env): boolean | null {
  const given = value(env, 'VIKHA_AUTO_UPDATE');
  if (given === '') return null;
  if (given !== 'on' && given !== 'off') throw new RangeError(`VIKHA_AUTO_UPDATE is on or off, not ${given}`);
  return given === 'on';
}
