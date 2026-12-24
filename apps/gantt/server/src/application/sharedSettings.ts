// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The shared settings one person reads and saves: only the entries of what they see, the rest left as it was kept.
 */
import type { Settings } from '@vikha/domain';
import type { KeptSettings } from '../domain/conflict.ts';
import { planSeen } from '../domain/seen.ts';
import { settingsAsked, settingsSeen, sightOf } from '../domain/settingsSeen.ts';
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

/**
 * Keep the settings the asker sends over the version they read (`seen`), what they do not see staying as it was; them
 * as the asker sees them, with their new version.
 *
 * @remarks
 * What stays is read before the save, which the store refuses when it was changed since.
 *
 * @throws what the store's own save throws.
 */
export async function keepSettings(
  sources: SettingsSources,
  asker: Asker,
  sent: { readonly settings: Settings; readonly seen: number | null },
): Promise<KeptSettings> {
  const [kept, sight] = [await sources.settings.read(), await sightFor(sources, asker)];
  const asked = settingsAsked(sent.settings, kept?.settings ?? {}, sight);
  const saved = await sources.settings.keep(JSON.stringify(asked), sent.seen);
  return { ...saved, settings: settingsSeen(saved.settings, sight) };
}
