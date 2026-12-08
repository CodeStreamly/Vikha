/**
 * The page's settings use cases: open with the settings kept on the server, and keep every change there.
 *
 * @remarks
 * The PM, 3 Dec 2026: settings follow them to any browser. The server keeps the shared part (GanttSettings.shared);
 * the language and the theme are each viewer's own and stay in their browser (the design system, 4 Dec). The
 * server's copy wins when the page opens; a server that cannot be reached leaves the browser's copy in charge, and
 * then nothing goes to the server.
 *
 * GanttApp reports its settings once as soon as it mounts, and the host keeps what it reports. So it mounts only
 * when the server's copy is in: mounted with none, it reported its defaults and they overwrote everyone's settings
 * (the PM, 4 Dec 2026: nothing was being saved).
 * @module
 */
import type { SettingsStore, SharedSettings } from './ports.ts';

/** The settings to open with: the server's ({} before anyone saved any), or null when it cannot be reached. */
export async function openSettings(store: SettingsStore): Promise<Partial<SharedSettings> | null> {
  try {
    return (await store.read()) ?? {};
  } catch {
    return null;
  }
}

/** Open the page: the plan starts loading at once, the page is drawn only once the settings are in, then again with
 * the plan. `saved` null: the server could not be reached (GanttApp keeps the settings in this browser). */
export async function startPage<P>(
  store: SettingsStore,
  loadPlan: () => Promise<P>,
  draw: (opened: P | 'loading', saved: Partial<SharedSettings> | null) => void,
): Promise<void> {
  const plan = loadPlan();
  const saved = await openSettings(store);
  draw('loading', saved);
  draw(await plan, saved);
}

/** Keep the shared settings for everyone. */
export function keepSettings(store: SettingsStore, shared: SharedSettings): Promise<void> {
  return store.save(shared);
}
