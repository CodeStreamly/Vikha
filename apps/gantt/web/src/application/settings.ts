// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The page's settings use cases: open with the settings kept on the server, and keep every change there.
 *
 * @remarks
 * Settings follow the PM to any browser. The server keeps the shared part (GanttSettings.shared); the language and the
 * theme are each viewer's own and stay in their browser. The server's copy wins when the page opens; a server that
 * cannot be reached leaves the browser's copy in charge, and then nothing goes to the server.
 *
 * @invariant GanttApp mounts only once the server's copy is in: it reports its settings as soon as it mounts and the
 * host keeps what it reports, so mounted with none it would report its defaults over everyone's settings.
 */
import { orReported } from './fallback.ts';
import type { ErrorReporter, SettingsStore, SharedSettings } from './ports.ts';

/** The settings to open with: the server's (`{}` before anyone saved any), or null when it cannot be reached. */
export function openSettings(store: SettingsStore, reporter: ErrorReporter): Promise<Partial<SharedSettings> | null> {
  return orReported(async () => (await store.read()) ?? {}, reporter, { action: 'read the settings' });
}

/** The settings and the reporter their failures go to. */
interface SettingsPorts {
  readonly store: SettingsStore;
  readonly reporter: ErrorReporter;
}

/**
 * Open the page: the plan starts loading at once, the page is drawn once the settings are in, then again with the plan.
 *
 * @remarks
 * `saved` is null when the server could not be reached: GanttApp then keeps the settings in this browser.
 */
export async function startPage<P>(
  ports: SettingsPorts,
  loadPlan: () => Promise<P>,
  draw: (opened: P | 'loading', saved: Partial<SharedSettings> | null) => void,
): Promise<void> {
  const plan = loadPlan();
  const saved = await openSettings(ports.store, ports.reporter);
  draw('loading', saved);
  draw(await plan, saved);
}

/** Keep the shared settings for everyone. */
export function keepSettings(store: SettingsStore, shared: SharedSettings): Promise<void> {
  return store.save(shared);
}
