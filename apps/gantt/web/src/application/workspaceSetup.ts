// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The workspace's settings window: opened with the copy's real values, and a save that keeps every part it can.
 *
 * @remarks
 * GanttApp shows the window from the workspace's menu and `setup=workspace:<part>` once it has the setup, and hides
 * saving from one who may not edit the settings; the server refuses that save anyway (`PUT /api/workspace` and
 * `PUT /api/settings` take the settings' edit right). The server's parts go to it, logged with who and why; the
 * page's own to the shared settings. The rules of what is kept: `setupParts.ts`, `setupChange.ts`.
 */
import {
  canonical,
  type OfferedCalendars,
  type TrackerAsked,
  type TrackerSeen,
  type WorkspaceView,
  type WorkspaceWhy,
} from '@vikha/domain';
import type { WorkspaceSetup } from '../../../design-system/index.d.ts';
import { LastRead } from './again.ts';
import { changeOf } from './setupChange.ts';
import { fixedTouched, keptOf, setupOf, unkeptParts } from './setupParts.ts';
import { orReported } from './fallback.ts';
import { ConflictError, RequestRefusedError, type ErrorReporter, type WorkspaceViews } from './ports.ts';
import { reportedUnless } from './reporting.ts';
import type { SettingsKeeper } from './settings.ts';

/** A save that changes a part of the settings Vikha does not keep here: said to the person, not a fault. */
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
  readonly #ports: SetupPorts;
  readonly #views: WorkspaceViews;
  readonly #view: LastRead<WorkspaceView | null>;
  #shown: { readonly key: string; readonly setup: WorkspaceSetup } | null = null;
  /** The account let in to its calendars since the last save; null when none was. */
  #letIn: string | null = null;

  /** A keeper over the server's workspace and the shared settings. */
  constructor(views: WorkspaceViews, ports: SetupPorts) {
    this.#views = views;
    this.#view = new LastRead<WorkspaceView | null>(() => views.read(), null);
    this.#ports = ports;
  }

  /** Read the workspace's settings; rejects when the server cannot give them. */
  async read(): Promise<void> {
    (await this.again())();
  }

  /** Read the workspace's settings again; what is returned takes them up. */
  again(): Promise<() => void> {
    return this.#view.again();
  }

  /**
   * The setup to draw the window with; null when there is no workspace or the person may not see its settings.
   *
   * @remarks
   * The same object until the setup changes: GanttApp takes a new one as the window's start.
   */
  shown(): WorkspaceSetup | null {
    const view = this.#view.value();
    return view === null ? null : this.#setupOver(view);
  }

  /** The setup over the copy's values, the same object while nothing in it changes. */
  #setupOver(view: WorkspaceView): WorkspaceSetup {
    const setup = setupOf(view, this.#ports.settings.workspace());
    const key = canonical(setup);
    if (this.#shown?.key !== key) this.#shown = { key, setup };
    return this.#shown.setup;
  }

  /**
   * Keep the saved setup: the server's parts on the server, logged with why, the page's own in the shared settings;
   * resolves with the setup as shown after it.
   *
   * @remarks
   * Rejects with a {@link NotKeptError} naming the parts, before anything is sent, when the save changes one Vikha does
   * not keep here or one the copy's environment sets. The server's parts are sent only when one changed. A refusal of
   * the server's, or a stale save of the shared settings, is the person's to read; any other failure is reported.
   */
  async save(next: WorkspaceSetup, why: WorkspaceWhy): Promise<WorkspaceSetup> {
    const view = this.#view.value();
    if (view === null) throw new NotKeptError('The workspace’s settings were not read; reload the page');
    const change = changeOf(next, view, this.#letIn);
    refuseUnkept(unkeptParts(next, view), 'Vikha does not keep a change to these settings here');
    refuseUnkept(fixedTouched(change, view), 'The copy’s environment sets these settings; change them there');
    const { settings, reporter } = this.#ports;
    let after = view;
    if (canonical(change) !== canonical(changeOf(setupOf(view, null), view))) {
      const refusal = { kind: RequestRefusedError, action: 'save the workspace’s settings' };
      await reportedUnless(reporter, refusal, async () => {
        after = await this.#views.save(change, why);
        this.#view.keep(after);
        this.#letIn = null;
      });
    }
    const conflict = { kind: ConflictError, action: 'save the workspace’s settings' };
    await reportedUnless(reporter, conflict, () => settings.keepWorkspace(keptOf(next)));
    return this.#setupOver(after);
  }

  /** Whether an account can be let in to connect the team's calendar here, as last read. */
  connectsCalendar(): boolean {
    return this.#view.value()?.connectsCalendar ?? false;
  }

  /**
   * Let an account in to its calendars; the next save then takes what it gave now, also for the one held already.
   *
   * @remarks
   * Rejects when nothing was given; a refusal is the person's to read, any other failure is reported.
   */
  async connectCalendar(connect: () => Promise<OfferedCalendars>): Promise<OfferedCalendars> {
    const refusal = { kind: RequestRefusedError, action: 'connect the team’s calendar' };
    const offered = await reportedUnless(this.#ports.reporter, refusal, connect);
    this.#letIn = offered.account;
    return offered;
  }

  /**
   * Whose tracker account this is, and the projects it may see; nothing is kept.
   *
   * @remarks
   * Rejects when the tracker does not say; a refusal is the person's to read, any other failure is reported.
   */
  checkTracker(asked: TrackerAsked): Promise<TrackerSeen> {
    const refusal = { kind: RequestRefusedError, action: 'test the tracker’s connection' };
    return reportedUnless(this.#ports.reporter, refusal, () => this.#views.seenBy(asked));
  }

  /** Whether the workspace still holds the example it started from, as last read. */
  holdsExample(): boolean {
    return this.#view.value()?.example ?? false;
  }

  /**
   * Delete the example the workspace started from; what people added stays.
   *
   * @remarks
   * Rejects when it was not deleted; the server's refusal is the person's to read, any other failure is reported.
   */
  async clearExample(): Promise<void> {
    const refusal = { kind: RequestRefusedError, action: 'delete the example' };
    this.#view.keep(await reportedUnless(this.#ports.reporter, refusal, () => this.#views.clearExample()));
  }
}

/** Refuse the save with the parts named, when there is any. */
function refuseUnkept(parts: readonly string[], why: string): void {
  if (parts.length > 0) throw new NotKeptError(`${why}: ${parts.join(', ')}`);
}

/** Read the workspace's settings for the window; a failure is reported and leaves no window. */
export async function openWorkspaceSetup(keeper: WorkspaceSetupKeeper, reporter: ErrorReporter): Promise<void> {
  await orReported(() => keeper.read(), reporter, { action: 'read the workspace’s settings' });
}
