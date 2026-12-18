// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings window: opened with the copy's real values, and a save of the parts the page keeps.
 *
 * @remarks
 * GanttApp shows the window from the workspace's menu and `setup=workspace:<part>` once it has the setup, and hides
 * saving from one who may not edit the settings; the server refuses that save anyway (`PUT /api/settings` takes the
 * settings' edit right). The rules of what is kept: `setupParts.ts`.
 */
import type { WorkspaceView } from '@vikha/domain';
import type { WorkspaceSetup } from '../../../design-system/index.d.ts';
import { canonical } from '../domain/canonical.ts';
import { keptOf, setupOf, unkeptParts } from './setupParts.ts';
import { orReported } from './fallback.ts';
import { ConflictError, type ErrorReporter, type WorkspaceViews } from './ports.ts';
import { reportedUnless } from './reporting.ts';
import type { SettingsKeeper } from './settings.ts';

/** A save that changes a part of the settings the page does not keep yet: said to the person, not a fault. */
class NotKeptError extends Error {
  /** The error's name, as reports show it. */
  override readonly name = 'NotKeptError';
}

/** What the window's save goes through: the shared settings' keeper, and the reporter of what fails. */
interface SetupPorts {
  readonly settings: SettingsKeeper;
  readonly reporter: ErrorReporter;
}

/** The workspace's setup the window shows, read once and saved through the shared settings. */
export class WorkspaceSetupKeeper {
  readonly #views: WorkspaceViews;
  readonly #ports: SetupPorts;
  #view: WorkspaceView | null = null;
  #shown: { readonly key: string; readonly setup: WorkspaceSetup } | null = null;

  /** A keeper over the server's workspace and the shared settings. */
  constructor(views: WorkspaceViews, ports: SetupPorts) {
    this.#views = views;
    this.#ports = ports;
  }

  /** Read the workspace's settings; rejects when the server cannot give them. */
  async read(): Promise<void> {
    this.#view = await this.#views.read();
  }

  /**
   * The setup to draw the window with; null when there is no workspace or the person may not see its settings.
   *
   * @remarks
   * The same object until the setup changes: GanttApp takes a new one as the window's start.
   */
  shown(): WorkspaceSetup | null {
    return this.#view === null ? null : this.#setupOver(this.#view);
  }

  /** The setup over the copy's values, the same object while the kept part stays as it is. */
  #setupOver(view: WorkspaceView): WorkspaceSetup {
    const kept = this.#ports.settings.workspace();
    const key = canonical(kept);
    if (this.#shown?.key !== key) this.#shown = { key, setup: setupOf(view, kept) };
    return this.#shown.setup;
  }

  /**
   * Keep the parts of the saved setup the page keeps; resolves with the setup as shown after it.
   *
   * @remarks
   * Rejects with a {@link NotKeptError} naming the parts when the save changes one the page does not keep, before
   * anything is sent; else as the shared settings' save does, a failure other than a stale save reported.
   */
  async save(next: WorkspaceSetup): Promise<WorkspaceSetup> {
    const view = this.#view;
    if (view === null) throw new NotKeptError('The workspace’s settings were not read; reload the page');
    const unkept = unkeptParts(next, view);
    if (unkept.length > 0) {
      throw new NotKeptError(`Vikha does not keep a change to these settings here yet: ${unkept.join(', ')}`);
    }
    const { settings, reporter } = this.#ports;
    const failure = { kind: ConflictError, action: 'save the workspace’s settings' };
    await reportedUnless(reporter, failure, () => settings.keepWorkspace(keptOf(next)));
    return this.#setupOver(view);
  }
}

/** Read the workspace's settings for the window; a failure is reported and leaves no window. */
export async function openWorkspaceSetup(keeper: WorkspaceSetupKeeper, reporter: ErrorReporter): Promise<void> {
  await orReported(() => keeper.read(), reporter, { action: 'read the workspace’s settings' });
}
