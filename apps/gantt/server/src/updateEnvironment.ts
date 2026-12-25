// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * What a running copy says of its build and of its updates (#374): the version, the commit and the moment it was made
 * from, the channel it holds and the switch of the night updates.
 *
 * @remarks
 * An image is what was built into it. The development copy runs the checkout's code over an image of any age, so it
 * says the checkout's: the version after the last release, the commit the checkout is at and the moment that code was
 * loaded, never a release it is not. A word the environment gives and Vikha does not know stops the start, so a typo is
 * never taken for "unset".
 */
import { developmentOf, LAST_RELEASE } from '@vikha/domain';
import { channelIn, type Build, type Channel } from './domain/channels.ts';
import { value, type Env } from './environment.ts';
import { checkedOut, productVersion } from './infrastructure/files.ts';

/** Where an image holds its version, and when the copy started. */
interface Running {
  readonly versionFile: string;
  readonly started: Date;
}

/** The build an image is, as it says it; its commit and its moment (ISO 8601) are empty outside an image. */
export function imageBuild(env: Env, versionFile: string): Build {
  const [build, builtAt] = [value(env, 'VIKHA_BUILD'), value(env, 'VIKHA_BUILT_AT')];
  return { version: productVersion(versionFile), build, builtAt };
}

/** The build the copy runs: its image's, or the checkout's when `VIKHA_CHECKOUT_LOG` names git's log of one. */
export function runningBuild(env: Env, { versionFile, started }: Running): Build {
  const log = value(env, 'VIKHA_CHECKOUT_LOG');
  if (log === '') return imageBuild(env, versionFile);
  return { version: developmentOf(LAST_RELEASE), build: checkedOut(log), builtAt: started.toISOString() };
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
