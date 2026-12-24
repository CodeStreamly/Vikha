// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** A workspace's settings kept in memory for the HTTP tests. */
import type { SettingsStore } from '../src/application/ports.ts';
import { settingsUnchanged, type KeptSettings } from '../src/domain/conflict.ts';
import { settingsText } from '../src/infrastructure/settings.ts';

/** The settings in memory; the database's are tested in the database tests. */
export class MemorySettings implements SettingsStore {
  kept: KeptSettings | null = null;

  /** What was kept with its version, or null. */
  read(): Promise<KeptSettings | null> {
    return Promise.resolve(this.kept);
  }

  /** Keep the document when the kept settings are still at the version it read. */
  async keep(document: string, seen: number | null): Promise<KeptSettings> {
    const settings = settingsText(document);
    settingsUnchanged(this.kept, seen, settings);
    this.kept = { settings, version: (this.kept?.version ?? 0) + 1 };
    return this.kept;
  }
}
