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
import { ConflictError } from './ports.ts';
import type { ErrorReporter, SettingsStore, SharedSettings } from './ports.ts';

/**
 * The shared settings this page keeps for everyone: the version it last read or saved, and its saves one after another.
 *
 * @remarks
 * A save goes over the version the last one gave, so the page's own quick changes never refuse each other. A save the
 * server refuses as stale (someone else saved since) stops every later one: each is shown the refusal instead, until
 * the page is reloaded with the settings as they are now.
 */
export class SettingsKeeper {
  readonly #store: SettingsStore;
  readonly #onStale: (refused: ConflictError) => void;
  #version: number | null = null;
  #stale: ConflictError | null = null;
  #saving: Promise<unknown> = Promise.resolve();

  /** A keeper over the store, showing a refusal as stale through `onStale`. */
  constructor(store: SettingsStore, onStale: (refused: ConflictError) => void) {
    this.#store = store;
    this.#onStale = onStale;
  }

  /** The settings the server keeps (`{}` before anyone saved any), their version remembered for the next save. */
  async read(): Promise<Partial<SharedSettings>> {
    const kept = await this.#store.read();
    this.#version = kept?.version ?? null;
    return kept?.settings ?? {};
  }

  /** Keep the shared settings for everyone once the saves before it are done; rejects when the server refused it. */
  keep(shared: SharedSettings): Promise<void> {
    const saved = this.#saving.then(() => this.#save(shared));
    this.#saving = Promise.allSettled([saved]);
    return saved;
  }

  async #save(shared: SharedSettings): Promise<void> {
    if (this.#stale !== null) {
      this.#onStale(this.#stale);
      return;
    }
    try {
      this.#version = await this.#store.save(shared, this.#version);
    } catch (error: unknown) {
      if (!(error instanceof ConflictError)) throw error;
      this.#stale = error;
      this.#onStale(error);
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
