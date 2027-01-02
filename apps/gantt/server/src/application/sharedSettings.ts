// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The shared settings one person reads and saves: only the entries of what they see, the rest left as it was kept.
 *
 * @security everyone's settings - changed only by a person who sees every project, whatever their right to the
 *   settings; what another sends for one of them is never kept
 */
import type { Settings } from '@vikha/domain';
import { settingsUnchanged, type KeptSettings } from '../domain/conflict.ts';
import { OutOfReachError, peopleReached, type Built } from '../domain/seen.ts';
import { everyonesAsked, isEveryonesLeft, settingsAsked, settingsSeen, sightOf } from '../domain/settingsSeen.ts';
import { viewerOf, type Asker, type AuthoredCopy, type ReadingAsker, type SavingAsker } from './author.ts';
import { planToRead, planToSave } from './planAsked.ts';
import type { SettingsStore } from './ports.ts';
import type { PlanService } from './refresh.ts';

/** What a person's settings are read from: the store, the plan as last built, and the copy that says who they are. */
export interface SettingsSources {
  readonly settings: SettingsStore;
  readonly plans: Pick<PlanService, 'last'>;
  readonly copy: AuthoredCopy;
}

/** What the asker sees of the settings, by this plan. */
async function sightFor(copy: AuthoredCopy, { plan }: Built, asker: Asker): Promise<ReturnType<typeof sightOf>> {
  const viewer = await viewerOf(copy, asker);
  return sightOf(viewer.rights, peopleReached(plan, viewer));
}

/** The settings kept as the asker sees them; null before anyone saved any. */
export async function readSettings(
  { settings, plans, copy }: SettingsSources,
  reader: ReadingAsker,
): Promise<KeptSettings | null> {
  const kept = await settings.read();
  if (kept === null) return null;
  const { built, asker } = await planToRead(plans, reader);
  return { ...kept, settings: settingsSeen(kept.settings, await sightFor(copy, built, asker)) };
}

/**
 * Refuse settings that hold everyone's otherwise than kept, judged against the very version they are kept over.
 *
 * @throws ConflictError when they were sent over another version than the one kept; OutOfReachError when they do.
 */
function everyonesLeft(kept: KeptSettings | null, asked: Settings, seen: number | null): void {
  settingsUnchanged(kept, seen, asked);
  if (!isEveryonesLeft(kept?.settings ?? {}, asked)) throw new OutOfReachError("changes the workspace's settings");
}

/**
 * Keep the settings the asker sends over the version they read (`seen`), what they do not see staying as it was; them
 * as the asker sees them, with their new version.
 *
 * @remarks
 * What stays is read before the save, which the store refuses when it was changed since. Everyone's settings stay as
 * kept in a save by one who does not see every project, whatever it lacks or holds that is not kept.
 *
 * @throws what the store's own save throws; OutOfReachError when the asker does not see every project and sends one of
 * everyone's otherwise than it is kept.
 */
export async function keepSettings(
  { settings, plans, copy }: SettingsSources,
  asker: SavingAsker,
  sent: { readonly settings: Settings; readonly seen: number | null },
): Promise<KeptSettings> {
  const kept = await settings.read();
  const { built, saver } = await planToSave(plans, asker);
  const sight = await sightFor(copy, built, saver);
  const [isLimited, held] = [!saver.rights.sees(null), kept?.settings ?? {}];
  const own = settingsAsked(sent.settings, held, sight);
  const asked = isLimited ? everyonesAsked(own, held) : own;
  if (isLimited) everyonesLeft(kept, asked, sent.seen);
  const saved = await settings.keep(JSON.stringify(asked), sent.seen);
  return { ...saved, settings: settingsSeen(saved.settings, sight) };
}
