// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The shared settings one person reads and saves: only the entries of what they see, the rest left as it was kept.
 *
 * @remarks
 * The switch of the copy's night updates is one of them, in the settings of the copy's first workspace: there it is
 * turned only by one the copy's updates are managed by (`copyOwner.ts`).
 */
import type { Settings } from '@vikha/domain';
import { settingsUnchanged, type KeptSettings } from '../domain/conflict.ts';
import { copyOwnersOnly } from '../domain/copyOwner.ts';
import { planSeen } from '../domain/seen.ts';
import { settingsAsked, settingsSeen, sightOf } from '../domain/settingsSeen.ts';
import { turnsNight } from '../domain/updates.ts';
import { NotOwnerError } from '../domain/workspace.ts';
import { viewerOf, type Asker, type AuthoredCopy } from './author.ts';
import type { SettingsStore } from './ports.ts';
import type { PlanService } from './refresh.ts';

/** What a person's settings are read from: the store, the plan as last built, and the copy that says who they are. */
export interface SettingsSources {
  readonly settings: SettingsStore;
  readonly plans: Pick<PlanService, 'last'>;
  readonly copy: AuthoredCopy;
}

/** What the asker sees of the settings, by the plan as last built. */
async function sightFor({ plans, copy }: SettingsSources, asker: Asker): Promise<ReturnType<typeof sightOf>> {
  const viewer = await viewerOf(copy, asker);
  return sightOf(viewer, planSeen((await plans.last()).plan, viewer));
}

/** The settings kept as the asker sees them; null before anyone saved any. */
export async function readSettings(sources: SettingsSources, asker: Asker): Promise<KeptSettings | null> {
  const kept = await sources.settings.read();
  return kept === null ? null : { ...kept, settings: settingsSeen(kept.settings, await sightFor(sources, asker)) };
}

/** One who saves the settings: whom they are asked for, and whether the copy's night updates are theirs to set. */
interface Saver extends Asker {
  readonly canSetNight: boolean;
}

/**
 * Refuse settings that turn the night updates on or off, judged against the very version they are kept over.
 *
 * @throws ConflictError when they were sent over another version than the one kept; NotOwnerError when they turn them.
 */
function nightLeft(kept: KeptSettings | null, asked: Settings, seen: number | null): void {
  settingsUnchanged(kept, seen, asked);
  if (turnsNight(kept?.settings ?? {}, asked)) {
    throw new NotOwnerError(copyOwnersOnly('turns the night updates on or off'));
  }
}

/**
 * Keep the settings the asker sends over the version they read (`seen`), what they do not see staying as it was; them
 * as the asker sees them, with their new version.
 *
 * @remarks
 * What stays is read before the save, which the store refuses when it was changed since.
 *
 * @throws what the store's own save throws; NotOwnerError when they turn the copy's night updates on or off and these
 * are not the asker's to set.
 */
export async function keepSettings(
  sources: SettingsSources,
  asker: Saver,
  sent: { readonly settings: Settings; readonly seen: number | null },
): Promise<KeptSettings> {
  const [kept, sight] = [await sources.settings.read(), await sightFor(sources, asker)];
  const asked = settingsAsked(sent.settings, kept?.settings ?? {}, sight);
  if (!asker.canSetNight) nightLeft(kept, asked, sent.seen);
  const saved = await sources.settings.keep(JSON.stringify(asked), sent.seen);
  return { ...saved, settings: settingsSeen(saved.settings, sight) };
}
