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
import { withoutNight } from './nightSwitch.ts';
import { reportedUnless } from './reporting.ts';
import { ConflictError } from './ports.ts';
import { NoAccessError } from './noAccess.ts';
import type { ErrorReporter, KeptSettings, SettingsDocument, SettingsStore, SharedSettings } from './ports.ts';
import { canonical, Serial } from '@vikha/domain';
import { keptSetupOf, type KeptSetup } from './setupParts.ts';

/** A save refused as stale is someone else's save, told to the person; any other failure is reported. */
const STALE = { kind: ConflictError, action: 'save the settings' };

/**
 * The shared settings this page keeps for everyone: the version it last read or saved, and its saves one after another.
 *
 * @remarks
 * A save goes over the version the last one gave, so the page's own quick changes never refuse each other. A save the
 * server refuses as stale (someone else saved since) stops every later one: each rejects with that refusal instead,
 * until the page has the settings as they are now. GanttApp reports the shared part again when only the
 * viewer's own settings moved: settings equal to the ones the server last kept, or to the ones it refused as stale,
 * send nothing and resolve, so a theme change neither saves nor raises the conflict again.
 *
 * The same document carries the part of the workspace's setup the page keeps (`workspace`): GanttApp never sees it,
 * and every save of either part sends the other as it was last read or saved. A switch of the night updates left in it
 * is not read: the copy keeps it ({@link withoutNight}).
 */
export class SettingsKeeper {
  readonly #store: SettingsStore;
  #version: number | null = null;
  #settled = canonical({});
  #stale: ConflictError | null = null;
  readonly #saving = new Serial();
  /** The shared settings as last read or kept; null until they are read. */
  #shared: Partial<SharedSettings> | null = null;
  #workspace: KeptSetup | null = null;
  /** The last change sent, another object for each, and how many wait to be: what is read around one may be older. */
  #sent = {};
  #waiting = 0;
  /** Whether the person's last change is on the page only: the server did not keep it. */
  #isUnsaved = false;

  /** A keeper over the store. */
  constructor(store: SettingsStore) {
    this.#store = store;
  }

  /** The settings the server keeps (`{}` before anyone saved any), their version remembered for the next save. */
  async read(): Promise<Partial<SharedSettings>> {
    return this.#hold(await this.#store.read());
  }

  /**
   * Read the settings again once the saves before are done; what is returned takes them up.
   *
   * @remarks
   * Their version is taken only as they are shown: over a version the page never showed, its next save would undo
   * someone's change unseen. It answers the settings to show; `unchanged` when the page has them, was opened without
   * the server's, or holds a change the server did not keep, which stays; `overtaken` when the person changed them
   * since the read.
   */
  again(): Promise<() => Partial<SharedSettings> | 'unchanged' | 'overtaken'> {
    return this.#saving.run(async () => {
      const sent = this.#sent;
      const kept = await this.#store.read();
      return () => {
        if (this.#waiting > 0 || this.#sent !== sent) return 'overtaken';
        if (this.#shared === null || this.#isUnsaved) return 'unchanged';
        const before = this.#settled;
        const shared = this.#hold(kept);
        return this.#settled === before ? 'unchanged' : shared;
      };
    });
  }

  /** Remember what the server keeps, and hand on the shared part. */
  #hold(kept: KeptSettings | null): Partial<SharedSettings> {
    const settings: SettingsDocument = withoutNight(kept?.settings ?? {});
    const { workspace, ...shared } = settings;
    this.#version = kept?.version ?? null;
    this.#settled = canonical(settings);
    this.#shared = shared;
    this.#workspace = keptSetupOf(workspace);
    this.#stale = null;
    return shared;
  }

  /** The part of the workspace's setup the page keeps, as last read or kept; null when none is. */
  workspace(): KeptSetup | null {
    return this.#workspace;
  }

  /**
   * Keep the part of the workspace's setup the page keeps, beside the shared settings as last read or kept.
   *
   * @remarks
   * Rejects as {@link SettingsKeeper.keep} does, and before the settings were read: sent then, it would put the
   * defaults over everyone's settings.
   */
  keepWorkspace(part: KeptSetup): Promise<void> {
    return this.#saving.run(async () => {
      const shared = this.#shared;
      if (shared === null) throw new Error('The settings were not read; reload the page');
      await this.#save({ ...shared, workspace: part });
      this.#workspace = part;
    });
  }

  /**
   * Keep the shared settings for everyone once the saves before it are done.
   *
   * @remarks
   * Rejects when the server refused it, with a {@link ConflictError} once a save was refused as stale.
   */
  keep(shared: SharedSettings): Promise<void> {
    this.#waiting += 1;
    return this.#saving.run(async () => {
      this.#waiting -= 1;
      try {
        await this.#save(this.#workspace === null ? shared : { ...shared, workspace: this.#workspace });
        this.#shared = shared;
        this.#isUnsaved = this.#stale !== null;
      } catch (error: unknown) {
        this.#isUnsaved = !(error instanceof NoAccessError);
        throw error;
      }
    });
  }

  async #save(document: SettingsDocument): Promise<void> {
    const asked = canonical(document);
    if (asked === this.#settled) return;
    if (this.#stale !== null) throw this.#stale;
    this.#sent = {};
    try {
      this.#version = await this.#store.save(document, this.#version);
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
 * `saved` is null when the server could not be reached: GanttApp then keeps the settings in this browser. Resolves to
 * the state drawn last.
 */
export async function startPage<P>(
  ports: SettingsPorts,
  loadPlan: () => Promise<P>,
  draw: (opened: P | 'loading', saved: Partial<SharedSettings> | null) => void,
): Promise<readonly [P, Partial<SharedSettings> | null]> {
  const plan = loadPlan();
  const saved = await openSettings(ports.keeper, ports.reporter);
  draw('loading', saved);
  const opened = await plan;
  draw(opened, saved);
  return [opened, saved];
}
