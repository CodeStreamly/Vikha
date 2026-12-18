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
import { reportedUnless } from './reporting.ts';
import { ConflictError } from './ports.ts';
import type { ErrorReporter, SettingsStore, SharedSettings } from './ports.ts';
import { Serial } from '@vikha/domain';

/** A save refused as stale is someone else's save, told to the person; any other failure is reported. */
const STALE = { kind: ConflictError, action: 'save the settings' };

/** The settings as text with every object's keys in order, so two copies that differ only in key order read alike. */
function canonical(settings: Partial<SharedSettings>): string {
  return JSON.stringify(settings, (_key, value: unknown) =>
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
      : value,
  );
}

/**
 * The shared settings this page keeps for everyone: the version it last read or saved, and its saves one after another.
 *
 * @remarks
 * A save goes over the version the last one gave, so the page's own quick changes never refuse each other. A save the
 * server refuses as stale (someone else saved since) stops every later one: each rejects with that refusal instead,
 * until the page is reloaded with the settings as they are now. GanttApp reports the shared part again when only the
 * viewer's own settings moved: settings equal to the ones the server last kept, or to the ones it refused as stale,
 * send nothing and resolve, so a theme change neither saves nor raises the conflict again.
 */
export class SettingsKeeper {
  readonly #store: SettingsStore;
  #version: number | null = null;
  #settled = canonical({});
  #stale: ConflictError | null = null;
  readonly #saving = new Serial();

  /** A keeper over the store. */
  constructor(store: SettingsStore) {
    this.#store = store;
  }

  /** The settings the server keeps (`{}` before anyone saved any), their version remembered for the next save. */
  async read(): Promise<Partial<SharedSettings>> {
    const kept = await this.#store.read();
    this.#version = kept?.version ?? null;
    this.#settled = canonical(kept?.settings ?? {});
    return kept?.settings ?? {};
  }

  /**
   * Keep the shared settings for everyone once the saves before it are done.
   *
   * @remarks
   * Rejects when the server refused it, with a {@link ConflictError} once a save was refused as stale.
   */
  keep(shared: SharedSettings): Promise<void> {
    return this.#saving.run(() => this.#save(shared));
  }

  async #save(shared: SharedSettings): Promise<void> {
    const asked = canonical(shared);
    if (asked === this.#settled) return;
    if (this.#stale !== null) throw this.#stale;
    try {
      this.#version = await this.#store.save(shared, this.#version);
      this.#settled = asked;
    } catch (error: unknown) {
      if (error instanceof ConflictError) {
        this.#stale = error;
        this.#settled = asked;
      }
      throw error;
    }
  }
}

/** The settings to open with: the server's (`{}` before anyone saved any), or null when it cannot be reached. */
export function openSettings(keeper: SettingsKeeper, reporter: ErrorReporter): Promise<Partial<SharedSettings> | null> {
  return orReported(() => keeper.read(), reporter, { action: 'read the settings' });
}

/** The settings and the reporter their failures go to. */
interface SettingsPorts {
  readonly keeper: SettingsKeeper;
  readonly reporter: ErrorReporter;
}

/**
 * Keep a change GanttApp reported; the promise goes back to GanttApp, which says a refusal in the viewer's language.
 *
 * @remarks
 * A failure is reported, unless it is a save refused as stale: that is someone else's save, not a fault of the page.
 * It rejects either way, so GanttApp offers «Reload» for a conflict and «Try again» for anything else.
 */
export async function keepSettings(ports: SettingsPorts, shared: SharedSettings): Promise<void> {
  await reportedUnless(ports.reporter, STALE, () => ports.keeper.keep(shared));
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
  const saved = await openSettings(ports.keeper, ports.reporter);
  draw('loading', saved);
  draw(await plan, saved);
}
