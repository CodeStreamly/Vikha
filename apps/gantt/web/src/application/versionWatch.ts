// SPDX-FileCopyrightText: 2026 Ievgen Chugunov, doing business as CodeStreamly
// SPDX-License-Identifier: AGPL-3.0-only
/** What the server runs, kept up while the page is open: its last answer, and what a person does from «Updates» over it. */
import type { ServerUpdates } from '@vikha/domain';
import { NightSwitch } from './nightSwitch.ts';
import { readUpdates, updateActions, type Following, type UpdateActions } from './updates.ts';

/** What the page keeps up its versions with; `redraw` draws it with the last answer. */
interface Watching extends Omit<Following, 'draw'> {
  readonly redraw: () => void;
}

/** The server's versions as last answered. */
export class VersionWatch {
  readonly #watching: Watching;
  #last: ServerUpdates | null = null;
  readonly actions: UpdateActions;
  /** The copy's switch of night updates, over the last answer. */
  readonly night: NightSwitch;

  /** Over this server; nothing is asked before `read`. */
  constructor(watching: Watching) {
    this.#watching = watching;
    const draw = (updates: ServerUpdates): void => {
      this.#last = updates;
      watching.redraw();
    };
    this.actions = updateActions({ ...watching, draw }, () => this.#last);
    this.night = new NightSwitch({
      turn: (isOn) => watching.source.turnNight(isOn),
      shown: () => this.#last,
      read: () => this.read(),
      reporter: watching.reporter,
    });
  }

  /** The last answer; null before the first. */
  shown(): ServerUpdates | null {
    return this.#last;
  }

  /** Ask the server again and draw the page; one that did not answer leaves the last answer. */
  async read(): Promise<void> {
    this.#last = (await readUpdates(this.#watching.source, this.#watching.reporter)) ?? this.#last;
    this.#watching.redraw();
  }
}
