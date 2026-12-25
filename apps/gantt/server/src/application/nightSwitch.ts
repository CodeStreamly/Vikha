// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether the copy updates itself at night, and a person's turn of the switch.
 *
 * @remarks
 * The switch is the copy's, never a workspace's: its environment (`VIKHA_AUTO_UPDATE`) decides it when set, and then
 * Settings shows it locked; otherwise as a person last turned it, from whichever workspace; on before anyone did.
 */
import { RefusedError } from '../domain/recording.ts';
import { isNightOn } from '../domain/updates.ts';
import type { NightSwitchStore } from './ports.ts';

/** The copy's night updates: its environment's word on them (null: none) and where a person's turn is kept. */
export interface NightChoice {
  readonly byCopy: boolean | null;
  readonly store: NightSwitchStore;
}

/** Whether night updates are on now. */
export async function nightNow({ byCopy, store }: NightChoice): Promise<boolean> {
  return isNightOn(byCopy, byCopy === null ? await store.read() : null);
}

/**
 * Keep a person's turn of the switch, with who turned it.
 *
 * @throws RefusedError when the copy's environment decides the night updates.
 */
export async function turnNight({ byCopy, store }: NightChoice, isOn: boolean, by: string): Promise<void> {
  if (byCopy !== null) {
    const kept = byCopy ? 'on' : 'off';
    throw new RefusedError(`this copy's .env sets VIKHA_AUTO_UPDATE=${kept}, which Settings cannot change`);
  }
  await store.keep(isOn, by);
}
